import dns from 'node:dns/promises';
import net from 'node:net';
import { parse } from 'node-html-parser';
import type {
  ReconCtSubdomainsInfo,
  ReconEcosystemInfo,
  ReconKrsRegistryEntry,
  ReconNetworkInfo,
  ReconPublicRegistriesInfo,
  ReconRdapDomainInfo,
  ReconThirdPartyDomain,
  ReconVatRegistryEntry,
  ReconViesRegistryEntry,
  ReconWaybackInfo,
} from '../types.ts';
import { isSameSiteHostname, safeFetchHtml } from './safeFetch.ts';

async function fetchJsonWithTimeout(
  url: string,
  options: {
    method?: 'GET' | 'POST';
    body?: string;
    headers?: Record<string, string>;
    timeoutMs?: number;
    maxBytes?: number;
    signal?: AbortSignal;
  } = {}
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const timeoutMs = options.timeoutMs ?? 7000;
  const maxBytes = options.maxBytes ?? 2 * 1024 * 1024;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternal = () => controller.abort();
  options.signal?.addEventListener('abort', onExternal, { once: true });

  try {
    const res = await fetch(url, {
      method: options.method ?? 'GET',
      body: options.body,
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: 'application/json, application/rdap+json',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        ...(options.headers || {}),
      },
    });

    const reader = res.body?.getReader();
    let text = '';
    if (reader) {
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        if (total + value.byteLength > maxBytes) {
          chunks.push(value.subarray(0, maxBytes - total));
          total = maxBytes;
          await reader.cancel();
          break;
        }
        chunks.push(value);
        total += value.byteLength;
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      text = new TextDecoder('utf-8', { fatal: false }).decode(merged);
    } else {
      text = (await res.text()).slice(0, maxBytes);
    }

    let data: unknown = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternal);
  }
}

export function deriveApexDomain(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/^www\./, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = parts.slice(-2).join('.');
  const multiPartTlds = new Set([
    'com.pl',
    'net.pl',
    'org.pl',
    'edu.pl',
    'gov.pl',
    'info.pl',
    'biz.pl',
    'waw.pl',
    'co.uk',
    'org.uk',
    'ac.uk',
    'gov.uk',
    'com.au',
    'co.jp',
    'com.br',
    'com.de',
  ]);
  if (multiPartTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return parts.slice(-2).join('.');
}

function extractVcardField(vcardArray: unknown, fieldName: string): string {
  if (!Array.isArray(vcardArray) || vcardArray.length < 2 || !Array.isArray(vcardArray[1])) {
    return '';
  }
  for (const item of vcardArray[1]) {
    if (Array.isArray(item) && item[0] === fieldName && typeof item[3] === 'string') {
      return item[3].trim();
    }
  }
  return '';
}

// ---------------------------------------------------------------------------
// 1. RDAP / WHOIS Domain Lookup (Direct Authoritative TLD via IANA Bootstrap)
// ---------------------------------------------------------------------------

const KNOWN_TLD_RDAP: Record<string, string> = {
  pl: 'https://rdap.dns.pl/',
  com: 'https://rdap.verisign.com/com/v1/',
  net: 'https://rdap.verisign.com/net/v1/',
  org: 'https://rdap.publicinterestregistry.org/rdap/',
  eu: 'https://rdap.eurid.eu/',
  info: 'https://rdap.identitydigital.services/rdap/',
  io: 'https://rdap.identitydigital.services/rdap/',
  me: 'https://rdap.identitydigital.services/rdap/',
  dev: 'https://pubapi.registry.google/rdap/',
  app: 'https://pubapi.registry.google/rdap/',
  ai: 'https://rdap.identitydigital.services/rdap/',
  biz: 'https://rdap.nic.biz/',
  uk: 'https://rdap.nominet.uk/uk/',
  nl: 'https://rdap.sidn.nl/',
  cz: 'https://rdap.nic.cz/',
  ch: 'https://rdap.nic.ch/',
  fr: 'https://rdap.nic.fr/',
  se: 'https://rdap.iis.se/',
  no: 'https://rdap.norid.no/',
};

let ianaBootstrapCache: { fetchedAt: number; map: Map<string, string> } | null = null;

async function resolveTldRdapBase(tld: string, signal?: AbortSignal): Promise<string | null> {
  const cleanTld = tld.toLowerCase();
  if (KNOWN_TLD_RDAP[cleanTld]) return KNOWN_TLD_RDAP[cleanTld];

  if (ianaBootstrapCache && Date.now() - ianaBootstrapCache.fetchedAt < 24 * 60 * 60 * 1000) {
    return ianaBootstrapCache.map.get(cleanTld) ?? null;
  }

  try {
    const res = await fetchJsonWithTimeout('https://data.iana.org/rdap/dns.json', {
      timeoutMs: 4500,
      signal,
    });
    if (res.ok && res.data && typeof res.data === 'object') {
      const services = (res.data as Record<string, unknown>).services;
      if (Array.isArray(services)) {
        const map = new Map<string, string>();
        for (const entry of services) {
          if (!Array.isArray(entry) || entry.length < 2) continue;
          const tlds = Array.isArray(entry[0]) ? entry[0] : [];
          const urls = Array.isArray(entry[1]) ? entry[1] : [];
          const httpsUrl = urls.find((u): u is string => typeof u === 'string' && u.startsWith('https://'));
          if (!httpsUrl) continue;
          const normalizedBase = httpsUrl.endsWith('/') ? httpsUrl : `${httpsUrl}/`;
          for (const t of tlds) {
            if (typeof t === 'string') map.set(t.toLowerCase(), normalizedBase);
          }
        }
        ianaBootstrapCache = { fetchedAt: Date.now(), map };
        return map.get(cleanTld) ?? null;
      }
    }
  } catch {
    // ignore bootstrap error
  }
  return null;
}

export async function inspectRdapDomain(
  apexDomain: string,
  signal?: AbortSignal
): Promise<ReconRdapDomainInfo> {
  const domain = apexDomain.toLowerCase();
  const tld = domain.split('.').pop() || '';
  const rdapBase = await resolveTldRdapBase(tld, signal);
  const endpoints = rdapBase
    ? [`${rdapBase}domain/${encodeURIComponent(domain)}`]
    : [`https://rdap.org/domain/${encodeURIComponent(domain)}`];

  let lastSource = endpoints[0];

  for (const endpoint of endpoints) {
    lastSource = endpoint;
    try {
      const res = await fetchJsonWithTimeout(endpoint, { timeoutMs: 6500, signal });
      if (!res.ok || !res.data || typeof res.data !== 'object') continue;
      const obj = res.data as Record<string, unknown>;

      let registrar = '';
      let organization = '';
      const entities = Array.isArray(obj.entities) ? obj.entities : [];
      for (const rawEnt of entities) {
        if (!rawEnt || typeof rawEnt !== 'object') continue;
        const ent = rawEnt as Record<string, unknown>;
        const roles = Array.isArray(ent.roles)
          ? ent.roles.filter((r): r is string => typeof r === 'string').map((r) => r.toLowerCase())
          : [];
        const fn = extractVcardField(ent.vcardArray, 'fn');
        const org = extractVcardField(ent.vcardArray, 'org');
        const label = fn || org;
        if (roles.includes('registrar') && label && !registrar) {
          registrar = label;
        }
        if (roles.includes('registrant') && label && !organization) {
          if (!/redacted|privacy|not disclosed|gdpr/i.test(label)) {
            organization = label;
          }
        }
      }

      let createdAt = '';
      let updatedAt = '';
      let expiresAt = '';
      const events = Array.isArray(obj.events) ? obj.events : [];
      for (const rawEv of events) {
        if (!rawEv || typeof rawEv !== 'object') continue;
        const ev = rawEv as Record<string, unknown>;
        const action = typeof ev.eventAction === 'string' ? ev.eventAction.toLowerCase() : '';
        const date = typeof ev.eventDate === 'string' ? ev.eventDate : '';
        if (!date) continue;
        if (action === 'registration' && !createdAt) createdAt = date;
        else if (action === 'last changed' && !updatedAt) updatedAt = date;
        else if (action === 'expiration' && !expiresAt) expiresAt = date;
      }

      const statuses = Array.isArray(obj.status)
        ? obj.status.filter((s): s is string => typeof s === 'string')
        : [];

      const nameservers = Array.isArray(obj.nameservers)
        ? obj.nameservers
            .map((n) => (n && typeof n === 'object' ? (n as Record<string, unknown>).ldhName : null))
            .filter((n): n is string => typeof n === 'string' && n.length > 0)
        : [];

      let dnssecSigned: boolean | null = null;
      if (obj.secureDNS && typeof obj.secureDNS === 'object') {
        const sd = obj.secureDNS as Record<string, unknown>;
        if (typeof sd.delegationSigned === 'boolean') {
          dnssecSigned = sd.delegationSigned;
        }
      }

      return {
        available: true,
        domainName: typeof obj.ldhName === 'string' ? obj.ldhName : domain,
        registrar,
        organization,
        createdAt,
        updatedAt,
        expiresAt,
        statuses,
        nameservers,
        dnssecSigned,
        sourceUrl: endpoint,
      };
    } catch {
      // Try next endpoint
    }
  }

  return {
    available: false,
    domainName: domain,
    registrar: '',
    organization: '',
    createdAt: '',
    updatedAt: '',
    expiresAt: '',
    statuses: [],
    nameservers: [],
    dnssecSigned: null,
    sourceUrl: lastSource,
    note: 'Rejestr RDAP nie udostępnia publicznych danych dla tej końcówki TLD lub przekroczono limit czasu.',
  };
}

// ---------------------------------------------------------------------------
// 2. IP Owner / ASN (Team Cymru DNS + RDAP IP) & Reverse DNS (PTR)
// ---------------------------------------------------------------------------

async function lookupCymruAsn(ip: string): Promise<{
  asn: string;
  asnOrg: string;
  bgpPrefix: string;
  country: string;
  registry: string;
}> {
  if (!net.isIPv4(ip)) {
    return { asn: '', asnOrg: '', bgpPrefix: '', country: '', registry: '' };
  }
  const reversed = ip.split('.').reverse().join('.');
  try {
    const originTxt = await dns.resolveTxt(`${reversed}.origin.asn.cymru.com`);
    const line = originTxt.map((c) => c.join('')).find(Boolean) || '';
    // Format: "13335 | 104.16.0.0/14 | US | arin | 2014-03-28"
    const parts = line.split('|').map((p) => p.trim());
    const rawAsn = (parts[0] || '').split(/\s+/)[0] || '';
    const bgpPrefix = parts[1] || '';
    const country = parts[2] || '';
    const registry = (parts[3] || '').toUpperCase();

    let asnOrg = '';
    if (/^\d+$/.test(rawAsn)) {
      try {
        const asTxt = await dns.resolveTxt(`AS${rawAsn}.asn.cymru.com`);
        const asLine = asTxt.map((c) => c.join('')).find(Boolean) || '';
        // Format: "13335 | US | arin | 2010-07-14 | CLOUDFLARENET, US"
        const asParts = asLine.split('|').map((p) => p.trim());
        asnOrg = asParts[4] || '';
      } catch {
        // ignore
      }
    }

    return {
      asn: rawAsn ? `AS${rawAsn}` : '',
      asnOrg,
      bgpPrefix,
      country,
      registry,
    };
  } catch {
    return { asn: '', asnOrg: '', bgpPrefix: '', country: '', registry: '' };
  }
}

function getRirRdapIpUrl(registry: string, ip: string): string {
  const r = registry.toLowerCase();
  const enc = encodeURIComponent(ip);
  if (r.includes('ripe')) return `https://rdap.db.ripe.net/ip/${enc}`;
  if (r.includes('arin')) return `https://rdap.arin.net/registry/ip/${enc}`;
  if (r.includes('apnic')) return `https://rdap.apnic.net/ip/${enc}`;
  if (r.includes('lacnic')) return `https://rdap.lacnic.net/rdap/ip/${enc}`;
  if (r.includes('afrinic')) return `https://rdap.afrinic.net/rdap/ip/${enc}`;
  return `https://rdap.db.ripe.net/ip/${enc}`;
}

export async function inspectNetworkInfo(
  primaryIp: string,
  signal?: AbortSignal
): Promise<ReconNetworkInfo> {
  const [ptrRecords, cymru] = await Promise.all([
    dns.reverse(primaryIp).catch(() => [] as string[]),
    lookupCymruAsn(primaryIp),
  ]);

  const rdapUrl = getRirRdapIpUrl(cymru.registry, primaryIp);
  const rdapRes = await fetchJsonWithTimeout(rdapUrl, {
    timeoutMs: 5500,
    signal,
  }).catch(() => null);

  let netName = '';
  let cidr = cymru.bgpPrefix;
  let country = cymru.country;
  let orgName = cymru.asnOrg;

  if (rdapRes?.ok && rdapRes.data && typeof rdapRes.data === 'object') {
    const obj = rdapRes.data as Record<string, unknown>;
    if (typeof obj.name === 'string') netName = obj.name;
    if (!country && typeof obj.country === 'string') country = obj.country;
    if (!cidr && typeof obj.startAddress === 'string' && typeof obj.endAddress === 'string') {
      cidr = `${obj.startAddress} - ${obj.endAddress}`;
    }
    if (!orgName && Array.isArray(obj.entities)) {
      for (const rawEnt of obj.entities) {
        if (!rawEnt || typeof rawEnt !== 'object') continue;
        const fn = extractVcardField((rawEnt as Record<string, unknown>).vcardArray, 'fn');
        if (fn) {
          orgName = fn;
          break;
        }
      }
    }
  }

  return {
    primaryIp,
    ptrRecords: ptrRecords.slice(0, 10),
    asn: cymru.asn,
    asnOrg: orgName,
    bgpPrefix: cymru.bgpPrefix,
    country,
    registry: cymru.registry,
    netName,
    cidr,
  };
}

// ---------------------------------------------------------------------------
// 3. Certificate Transparency (CertSpotter + crt.sh fallback)
// ---------------------------------------------------------------------------

export async function inspectCtSubdomains(
  apexDomain: string,
  signal?: AbortSignal
): Promise<ReconCtSubdomainsInfo> {
  const domain = apexDomain.toLowerCase();
  const crtSourceUrl = `https://crt.sh/?q=%25.${encodeURIComponent(domain)}`;

  // 1) Try SSLMate CertSpotter public CT API first (fast & reliable)
  try {
    const csUrl = `https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(domain)}&include_subdomains=true&expand=dns_names`;
    const csRes = await fetchJsonWithTimeout(csUrl, {
      timeoutMs: 6500,
      maxBytes: 2 * 1024 * 1024,
      signal,
    });

    if (csRes.ok && Array.isArray(csRes.data) && csRes.data.length > 0) {
      const uniqueSubdomains = new Set<string>();
      let earliest = '';
      let latest = '';

      for (const item of csRes.data) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const dnsNames = Array.isArray(rec.dns_names) ? rec.dns_names : [];
        for (const rawName of dnsNames) {
          if (typeof rawName !== 'string') continue;
          const cleaned = rawName.trim().toLowerCase().replace(/^\*\./, '');
          if (!cleaned || cleaned.includes('*') || cleaned.includes(' ')) continue;
          if (cleaned === domain || cleaned.endsWith(`.${domain}`)) {
            uniqueSubdomains.add(cleaned);
          }
        }
        const nb = typeof rec.not_before === 'string' ? rec.not_before : '';
        if (nb) {
          if (!earliest || nb < earliest) earliest = nb;
          if (!latest || nb > latest) latest = nb;
        }
      }

      const sorted = Array.from(uniqueSubdomains).sort((a, b) => a.localeCompare(b));
      return {
        available: true,
        queriedDomain: domain,
        totalCertificates: csRes.data.length,
        totalUniqueSubdomains: sorted.length,
        subdomains: sorted.slice(0, 150),
        earliestCertDate: earliest ? earliest.slice(0, 10) : '',
        latestCertDate: latest ? latest.slice(0, 10) : '',
        sourceUrl: crtSourceUrl,
      };
    }
  } catch {
    // Fall through to crt.sh
  }

  // 2) Fallback: crt.sh JSON API
  try {
    const res = await fetchJsonWithTimeout(`${crtSourceUrl}&output=json`, {
      timeoutMs: 4500,
      maxBytes: 3 * 1024 * 1024,
      signal,
    });

    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const uniqueSubdomains = new Set<string>();
      let earliest = '';
      let latest = '';

      for (const item of res.data) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const nameVal = typeof rec.name_value === 'string' ? rec.name_value : '';
        for (const rawLine of nameVal.split(/\r?\n/)) {
          const cleaned = rawLine.trim().toLowerCase().replace(/^\*\./, '');
          if (!cleaned || cleaned.includes('*') || cleaned.includes(' ')) continue;
          if (cleaned === domain || cleaned.endsWith(`.${domain}`)) {
            uniqueSubdomains.add(cleaned);
          }
        }
        const entryTs = typeof rec.entry_timestamp === 'string' ? rec.entry_timestamp : '';
        if (entryTs) {
          if (!earliest || entryTs < earliest) earliest = entryTs;
          if (!latest || entryTs > latest) latest = entryTs;
        }
      }

      const sorted = Array.from(uniqueSubdomains).sort((a, b) => a.localeCompare(b));

      return {
        available: true,
        queriedDomain: domain,
        totalCertificates: res.data.length,
        totalUniqueSubdomains: sorted.length,
        subdomains: sorted.slice(0, 150),
        earliestCertDate: earliest ? earliest.slice(0, 10) : '',
        latestCertDate: latest ? latest.slice(0, 10) : '',
        sourceUrl: crtSourceUrl,
      };
    }
  } catch {
    // Fall through to passive DNS / urlscan fallback
  }

  // 3) Fallback: passive subdomain indexes (HackerTarget hostsearch + urlscan.io)
  try {
    const uniqueSubdomains = new Set<string>();
    const sourcesUsed: string[] = [];

    const [htResult, usResult] = await Promise.allSettled([
      (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const onExternal = () => controller.abort();
        signal?.addEventListener('abort', onExternal, { once: true });
        try {
          const res = await fetch(
            `https://api.hackertarget.com/hostsearch/?q=${encodeURIComponent(domain)}`,
            {
              signal: controller.signal,
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              },
            }
          );
          if (!res.ok) return [] as string[];
          const text = (await res.text()).slice(0, 512 * 1024);
          if (!text || /^error\b|API count exceeded/i.test(text.trim())) return [] as string[];
          const found: string[] = [];
          for (const line of text.split(/\r?\n/)) {
            const host = line.split(',')[0]?.trim().toLowerCase();
            if (host && (host === domain || host.endsWith(`.${domain}`))) {
              found.push(host);
            }
          }
          return found;
        } finally {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onExternal);
        }
      })(),
      fetchJsonWithTimeout(
        `https://urlscan.io/api/v1/search/?q=domain:${encodeURIComponent(domain)}&size=100`,
        { timeoutMs: 5000, maxBytes: 1024 * 1024, signal }
      ),
    ]);

    if (htResult.status === 'fulfilled' && htResult.value.length > 0) {
      sourcesUsed.push('HackerTarget Passive DNS');
      for (const h of htResult.value) uniqueSubdomains.add(h);
    }

    if (
      usResult.status === 'fulfilled' &&
      usResult.value.ok &&
      usResult.value.data &&
      typeof usResult.value.data === 'object'
    ) {
      const results = (usResult.value.data as Record<string, unknown>).results;
      if (Array.isArray(results) && results.length > 0) {
        let added = 0;
        for (const row of results) {
          if (!row || typeof row !== 'object') continue;
          const page = (row as Record<string, unknown>).page as Record<string, unknown> | undefined;
          const task = (row as Record<string, unknown>).task as Record<string, unknown> | undefined;
          const candidates = [page?.domain, task?.domain];
          for (const c of candidates) {
            if (typeof c !== 'string') continue;
            const host = c.trim().toLowerCase();
            if (host && (host === domain || host.endsWith(`.${domain}`))) {
              uniqueSubdomains.add(host);
              added++;
            }
          }
        }
        if (added > 0) sourcesUsed.push('urlscan.io');
      }
    }

    if (uniqueSubdomains.size > 0) {
      const sorted = Array.from(uniqueSubdomains).sort((a, b) => a.localeCompare(b));
      return {
        available: true,
        queriedDomain: domain,
        totalCertificates: 0,
        totalUniqueSubdomains: sorted.length,
        subdomains: sorted.slice(0, 150),
        earliestCertDate: '',
        latestCertDate: '',
        sourceUrl: crtSourceUrl,
        note: `Logi CT (CertSpotter / crt.sh) były chwilowo przeciążone — subdomeny pobrano pasywnie z: ${sourcesUsed.join(' + ')}.`,
      };
    }
  } catch {
    // Fall through to unavailable response
  }

  return {
    available: false,
    queriedDomain: domain,
    totalCertificates: 0,
    totalUniqueSubdomains: 0,
    subdomains: [],
    earliestCertDate: '',
    latestCertDate: '',
    sourceUrl: crtSourceUrl,
    note: 'Rejestry Certificate Transparency chwilowo nie odpowiedziały. Możesz sprawdzić logi bezpośrednio w crt.sh.',
  };
}

// ---------------------------------------------------------------------------
// 4. Public Business Registries (Biała Lista VAT MF, KRS API MS, EU VIES)
// ---------------------------------------------------------------------------

function parseVatSubject(
  subject: Record<string, unknown>,
  fallbackNip: string,
  querySource: 'NIP' | 'REGON'
): ReconVatRegistryEntry | null {
  if (typeof subject.name !== 'string') return null;

  const accounts = Array.isArray(subject.accountNumbers) ? subject.accountNumbers : [];
  const address =
    (typeof subject.workingAddress === 'string' && subject.workingAddress) ||
    (typeof subject.residenceAddress === 'string' && subject.residenceAddress) ||
    '';

  const extractPeople = (rawArr: unknown, rolePrefix: string): string[] => {
    if (!Array.isArray(rawArr)) return [];
    const list: string[] = [];
    for (const item of rawArr) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const full = [p.firstName, p.lastName, p.companyName]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .join(' ')
        .trim();
      if (full) list.push(`${full} (${rolePrefix})`);
    }
    return list;
  };

  const representatives = [
    ...extractPeople(subject.representatives, 'reprezentant'),
    ...extractPeople(subject.authorizedClerks, 'prokurent'),
    ...extractPeople(subject.partners, 'wspólnik'),
  ].slice(0, 10);

  return {
    nip: typeof subject.nip === 'string' && subject.nip ? subject.nip : fallbackNip,
    name: subject.name,
    statusVat: typeof subject.statusVat === 'string' ? subject.statusVat : '',
    regon: typeof subject.regon === 'string' ? subject.regon : '',
    krs: typeof subject.krs === 'string' ? subject.krs : '',
    address,
    registrationDate:
      typeof subject.registrationLegalDate === 'string' ? subject.registrationLegalDate : '',
    accountNumbersCount: accounts.length,
    accountNumbers:
      accounts.length > 0
        ? accounts
            .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
            .slice(0, 20)
        : undefined,
    hasVirtualAccounts: Boolean(subject.hasVirtualAccounts),
    representatives: representatives.length > 0 ? representatives : undefined,
    querySource,
  };
}

async function queryPolishVatWhitelist(
  nipDigits: string,
  signal?: AbortSignal
): Promise<ReconVatRegistryEntry | null> {
  if (!/^\d{10}$/.test(nipDigits)) return null;
  const today = new Date().toISOString().slice(0, 10);
  const url = `https://wl-api.mf.gov.pl/api/search/nip/${nipDigits}?date=${today}`;
  try {
    const res = await fetchJsonWithTimeout(url, { timeoutMs: 6500, signal });
    if (!res.ok || !res.data || typeof res.data !== 'object') return null;
    const root = res.data as Record<string, unknown>;
    const result = root.result as Record<string, unknown> | undefined;
    const subject = result?.subject as Record<string, unknown> | undefined;
    if (!subject) return null;
    return parseVatSubject(subject, nipDigits, 'NIP');
  } catch {
    return null;
  }
}

async function queryPolishVatWhitelistByRegon(
  regonDigits: string,
  signal?: AbortSignal
): Promise<ReconVatRegistryEntry | null> {
  if (!/^\d{9}$|^\d{14}$/.test(regonDigits)) return null;
  const today = new Date().toISOString().slice(0, 10);
  const url = `https://wl-api.mf.gov.pl/api/search/regon/${regonDigits}?date=${today}`;
  try {
    const res = await fetchJsonWithTimeout(url, { timeoutMs: 6500, signal });
    if (!res.ok || !res.data || typeof res.data !== 'object') return null;
    const root = res.data as Record<string, unknown>;
    const result = root.result as Record<string, unknown> | undefined;
    const subject = result?.subject as Record<string, unknown> | undefined;
    if (!subject) return null;
    return parseVatSubject(subject, '', 'REGON');
  } catch {
    return null;
  }
}

async function queryPolishKrs(
  krsDigits: string,
  signal?: AbortSignal
): Promise<ReconKrsRegistryEntry | null> {
  const padded = krsDigits.replace(/\D/g, '').padStart(10, '0');
  if (!/^\d{10}$/.test(padded)) return null;

  for (const rejestr of ['P', 'S'] as const) {
    const url = `https://api-krs.ms.gov.pl/api/krs/OdpisAktualny/${padded}?rejestr=${rejestr}&format=json`;
    try {
      const res = await fetchJsonWithTimeout(url, { timeoutMs: 6500, signal });
      if (!res.ok || !res.data || typeof res.data !== 'object') continue;
      const root = res.data as Record<string, unknown>;
      const odpis = root.odpis as Record<string, unknown> | undefined;
      const naglowek = odpis?.naglowekA as Record<string, unknown> | undefined;
      const dane = odpis?.dane as Record<string, unknown> | undefined;
      const dzial1 = dane?.dzial1 as Record<string, unknown> | undefined;
      const dzial2 = dane?.dzial2 as Record<string, unknown> | undefined;
      const dzial3 = dane?.dzial3 as Record<string, unknown> | undefined;

      const danePodmiotu = dzial1?.danePodmiotu as Record<string, unknown> | undefined;
      if (!danePodmiotu) continue;

      const nazwa = typeof danePodmiotu.nazwa === 'string' ? danePodmiotu.nazwa : '';
      const formaPrawna = typeof danePodmiotu.formaPrawna === 'string' ? danePodmiotu.formaPrawna : '';
      const ids = danePodmiotu.identyfikatory as Record<string, unknown> | undefined;
      const nip = typeof ids?.nip === 'string' ? ids.nip : '';
      const regon = typeof ids?.regon === 'string' ? ids.regon : '';

      const siedzibaIAdres = dzial1?.siedzibaIAdres as Record<string, unknown> | undefined;
      const adr = siedzibaIAdres?.adres as Record<string, unknown> | undefined;
      const addressParts = [
        [adr?.ulica, adr?.nrDomu, adr?.nrLokalu ? `/${adr.nrLokalu}` : ''].filter(Boolean).join(' '),
        [adr?.kodPocztowy, adr?.miejscowosc].filter(Boolean).join(' '),
      ]
        .map((s) => s.trim())
        .filter(Boolean);

      const kapitalObj = dzial1?.kapital as Record<string, unknown> | undefined;
      const wysKap = kapitalObj?.wysokoscKapitaluZakladowego as Record<string, unknown> | undefined;
      const shareCapital =
        wysKap && wysKap.wartosc
          ? `${String(wysKap.wartosc)} ${String(wysKap.waluta || 'PLN')}`.trim()
          : '';

      const representatives: Array<{ name: string; role: string }> = [];
      const repObj = dzial2?.reprezentacja as Record<string, unknown> | undefined;
      const sklad = Array.isArray(repObj?.sklad) ? repObj.sklad : [];
      for (const rawPerson of sklad) {
        if (!rawPerson || typeof rawPerson !== 'object' || representatives.length >= 10) continue;
        const p = rawPerson as Record<string, unknown>;
        const imiona = p.imiona as Record<string, unknown> | undefined;
        const nazwisko = p.nazwisko as Record<string, unknown> | undefined;
        const fullName = [
          typeof imiona?.imie === 'string' ? imiona.imie : '',
          typeof imiona?.imieDrugie === 'string' ? imiona.imieDrugie : '',
          typeof nazwisko?.nazwiskoICzlon === 'string' ? nazwisko.nazwiskoICzlon : '',
          typeof nazwisko?.nazwiskoIICzlon === 'string' ? nazwisko.nazwiskoIICzlon : '',
        ]
          .filter(Boolean)
          .join(' ')
          .trim();
        const role = typeof p.funkcjaWOrganie === 'string' ? p.funkcjaWOrganie : 'Członek organu';
        if (fullName) {
          representatives.push({ name: fullName, role });
        }
      }

      let mainPkd = '';
      const pkdObj = dzial3?.przedmiotDzialalnosci as Record<string, unknown> | undefined;
      const przew = Array.isArray(pkdObj?.przedmiotPrzewazajacejDzialalnosci)
        ? pkdObj.przedmiotPrzewazajacejDzialalnosci[0]
        : null;
      if (przew && typeof przew === 'object') {
        const pr = przew as Record<string, unknown>;
        const code = [pr.kodDzial, pr.kodKlasa, pr.kodPodklasa].filter(Boolean).join('.');
        const desc = typeof pr.opis === 'string' ? pr.opis : '';
        mainPkd = [code, desc].filter(Boolean).join(' — ');
      }

      return {
        krs: typeof naglowek?.numerKRS === 'string' ? naglowek.numerKRS : padded,
        name: nazwa,
        legalForm: formaPrawna,
        nip,
        regon,
        address: addressParts.join(', '),
        registrationDate:
          typeof naglowek?.dataRejestracjiWKRS === 'string' ? naglowek.dataRejestracjiWKRS : '',
        shareCapital,
        representatives,
        mainPkd,
      };
    } catch {
      // Try next register
    }
  }
  return null;
}

async function queryEuVies(
  vatCode: string,
  signal?: AbortSignal
): Promise<ReconViesRegistryEntry | null> {
  const cleaned = vatCode.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}[A-Z0-9]{8,12}$/.test(cleaned)) return null;
  const countryCode = cleaned.slice(0, 2);
  const vatNumber = cleaned.slice(2);

  try {
    const res = await fetchJsonWithTimeout(
      'https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ countryCode, vatNumber }),
        timeoutMs: 6500,
        signal,
      }
    );
    if (!res.ok || !res.data || typeof res.data !== 'object') return null;
    const obj = res.data as Record<string, unknown>;
    if (typeof obj.valid !== 'boolean') return null;

    return {
      vatCode: cleaned,
      valid: obj.valid,
      name: typeof obj.name === 'string' && obj.name !== '---' ? obj.name.trim() : '',
      address: typeof obj.address === 'string' && obj.address !== '---' ? obj.address.replace(/\s+/g, ' ').trim() : '',
      requestDate: typeof obj.requestDate === 'string' ? obj.requestDate : '',
    };
  } catch {
    return null;
  }
}

export async function inspectPublicRegistries(
  identifiers: { nip: string[]; regon: string[]; krs: string[]; vatEu: string[] },
  signal?: AbortSignal
): Promise<ReconPublicRegistriesInfo> {
  const nips = identifiers.nip.map((n) => n.replace(/\D/g, '')).filter((n) => n.length === 10).slice(0, 2);
  const regons = identifiers.regon
    .map((r) => r.replace(/\D/g, ''))
    .filter((r) => r.length === 9 || r.length === 14)
    .slice(0, 2);
  const krsSet = new Set(
    identifiers.krs.map((k) => k.replace(/\D/g, '').padStart(10, '0')).filter((k) => k.length === 10)
  );

  // Automatically check every detected Polish NIP in EU VIES as PL<NIP> too (keyless!)
  const vatEuSet = new Set(identifiers.vatEu.map((v) => v.replace(/\s+/g, '').toUpperCase()));
  for (const nip of nips) {
    vatEuSet.add(`PL${nip}`);
  }
  const vatEuList = Array.from(vatEuSet).slice(0, 3);

  if (nips.length === 0 && regons.length === 0 && krsSet.size === 0 && vatEuList.length === 0) {
    return {
      checked: false,
      vatList: [],
      krsList: [],
      viesList: [],
      notes: [
        'Na badanych stronach nie wykryto numerów NIP, REGON, KRS ani VAT-EU, więc zapytania do rejestrów (Biała Lista VAT, KRS, VIES) zostały pominięte.',
      ],
    };
  }

  const notes: string[] = [];

  // Query Biała Lista VAT (by NIP + by REGON if no NIP matched) & EU VIES in parallel
  const [vatByNipResults, vatByRegonResults, viesResults] = await Promise.all([
    Promise.all(nips.map((nip) => queryPolishVatWhitelist(nip, signal))),
    nips.length === 0
      ? Promise.all(regons.map((reg) => queryPolishVatWhitelistByRegon(reg, signal)))
      : Promise.resolve([]),
    Promise.all(vatEuList.map((vat) => queryEuVies(vat, signal))),
  ]);

  const vatMap = new Map<string, ReconVatRegistryEntry>();
  for (const v of [...vatByNipResults, ...vatByRegonResults]) {
    if (!v) continue;
    const key = v.nip || v.regon || v.name;
    if (!vatMap.has(key)) vatMap.set(key, v);
  }
  const vatList = Array.from(vatMap.values());
  const viesList = viesResults.filter((v): v is ReconViesRegistryEntry => v !== null);

  for (const v of vatList) {
    if (v.krs && /^\d{1,10}$/.test(v.krs.replace(/\D/g, ''))) {
      krsSet.add(v.krs.replace(/\D/g, '').padStart(10, '0'));
    }
  }

  const krsIds = Array.from(krsSet).slice(0, 2);
  const krsResults = await Promise.all(krsIds.map((k) => queryPolishKrs(k, signal)));
  const krsList = krsResults.filter((k): k is ReconKrsRegistryEntry => k !== null);

  if ((nips.length > 0 || regons.length > 0) && vatList.length === 0) {
    notes.push('Biała Lista VAT MF nie zwróciła wpisu (lub była chwilowo niedostępna z serwera chmurowego).');
  }
  if (krsIds.length > 0 && krsList.length === 0) {
    notes.push('Nie udało się pobrać odpisu z otwartego API KRS dla wykrytego numeru KRS.');
  }
  if (vatEuList.length > 0 && viesList.length === 0) {
    notes.push('System EU VIES chwilowo nie odpowiedział na zapytanie weryfikacyjne VAT-EU.');
  }

  return {
    checked: true,
    vatList,
    krsList,
    viesList,
    notes,
  };
}

// ---------------------------------------------------------------------------
// 5. Wayback Machine (Internet Archive)
// ---------------------------------------------------------------------------

function formatArchiveTimestamp(ts: string): string {
  if (!/^\d{8,14}$/.test(ts)) return ts;
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
}

export async function inspectWaybackMachine(
  apexDomain: string,
  signal?: AbortSignal
): Promise<ReconWaybackInfo> {
  const domain = apexDomain.toLowerCase();
  const calendarUrl = `https://web.archive.org/web/*/${encodeURIComponent(domain)}`;

  const [availRes, firstRes] = await Promise.all([
    fetchJsonWithTimeout(
      `https://archive.org/wayback/available?url=${encodeURIComponent(domain)}`,
      { timeoutMs: 6500, signal }
    ).catch(() => null),
    fetchJsonWithTimeout(
      `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&output=json&fl=timestamp,original&limit=1&filter=statuscode:200`,
      { timeoutMs: 6500, signal }
    ).catch(() => null),
  ]);

  let latestSnapshotDate = '';
  let latestSnapshotUrl = '';
  if (availRes?.ok && availRes.data && typeof availRes.data === 'object') {
    const snaps = (availRes.data as Record<string, unknown>).archived_snapshots as
      | Record<string, unknown>
      | undefined;
    const closest = snaps?.closest as Record<string, unknown> | undefined;
    if (closest?.available && typeof closest.url === 'string') {
      latestSnapshotUrl = closest.url.replace(/^http:\/\//i, 'https://');
      if (typeof closest.timestamp === 'string') {
        latestSnapshotDate = formatArchiveTimestamp(closest.timestamp);
      }
    }
  }

  let firstSnapshotDate = '';
  let firstSnapshotUrl = '';
  if (firstRes?.ok && Array.isArray(firstRes.data) && firstRes.data.length >= 2) {
    const row = firstRes.data[1];
    if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'string') {
      firstSnapshotDate = formatArchiveTimestamp(row[0]);
      firstSnapshotUrl = `https://web.archive.org/web/${row[0]}/${row[1]}`;
    }
  }

  const available = Boolean(latestSnapshotUrl || firstSnapshotUrl);
  return {
    available,
    firstSnapshotDate,
    firstSnapshotUrl,
    latestSnapshotDate,
    latestSnapshotUrl,
    calendarUrl,
    note: available
      ? undefined
      : 'Brak zapisanych migawek w Wayback Machine lub chwilowy limit odpowiedzi Internet Archive.',
  };
}

// ---------------------------------------------------------------------------
// 6. Mobile Apps (.well-known), External Third-Party Domains & DNS BIMI
// ---------------------------------------------------------------------------

function categorizeThirdPartyHost(host: string): string {
  const h = host.toLowerCase();
  if (/stripe\.com|payu\.|przelewy24\.|tpay\.|paypal\.com|adyen\.|braintree|klarna\./.test(h)) {
    return 'Płatności';
  }
  if (/fonts\.googleapis|fonts\.gstatic|use\.typekit|fonts\.bunny/.test(h)) {
    return 'Czcionki';
  }
  if (/googletagmanager|google-analytics|doubleclick|facebook\.net|connect\.facebook|hotjar|clarity\.ms|matomo|plausible|hubspot|linkedin\.com|tiktok\.com|ads-twitter/.test(h)) {
    return 'Analityka / Marketing';
  }
  if (/cloudflare|jsdelivr|cdnjs|unpkg|cloudfront|fastly|akamai|gstatic|googleapis|wp\.com/.test(h)) {
    return 'CDN / Zasoby';
  }
  if (/youtube\.com|ytimg\.com|vimeo\.com|maps\.googleapis|openstreetmap/.test(h)) {
    return 'Media / Mapy';
  }
  if (/recaptcha|hcaptcha|sentry\.io|datadoghq|intercom|crisp\.chat|zendesk|livechat/.test(h)) {
    return 'Wsparcie / Bezpieczeństwo';
  }
  return 'Zewnętrzny zasób';
}

function extractThirdPartyDomains(html: string, pageUrl: string): ReconThirdPartyDomain[] {
  const root = parse(html);
  const baseUrl = new URL(pageUrl);
  const counts = new Map<string, number>();

  const consider = (raw: string | undefined) => {
    if (!raw || raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('javascript:')) {
      return;
    }
    try {
      const u = new URL(raw, baseUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      if (isSameSiteHostname(baseUrl, u)) return;
      const host = u.hostname.toLowerCase();
      counts.set(host, (counts.get(host) || 0) + 1);
    } catch {
      // ignore
    }
  };

  for (const el of root.querySelectorAll('script[src], iframe[src], img[src], source[src]')) {
    consider(el.getAttribute('src'));
  }
  for (const el of root.querySelectorAll('link[href]')) {
    const rel = (el.getAttribute('rel') || '').toLowerCase();
    if (rel.includes('stylesheet') || rel.includes('preconnect') || rel.includes('preload') || rel.includes('icon')) {
      consider(el.getAttribute('href'));
    }
  }

  return Array.from(counts.entries())
    .map(([hostname, count]) => ({
      hostname,
      category: categorizeThirdPartyHost(hostname),
      count,
    }))
    .sort((a, b) => b.count - a.count || a.hostname.localeCompare(b.hostname))
    .slice(0, 30);
}

export async function inspectEcosystem(
  origin: string,
  pageUrl: string,
  html: string,
  mailDomain: string,
  userAgent: string,
  signal?: AbortSignal
): Promise<ReconEcosystemInfo> {
  const iosUrl = `${origin}/.well-known/apple-app-site-association`;
  const androidUrl = `${origin}/.well-known/assetlinks.json`;

  const [iosRes, androidRes, bimiTxt] = await Promise.all([
    safeFetchHtml(iosUrl, {
      signal,
      userAgent,
      expectMode: 'json',
      followRedirects: true,
      maxRedirects: 3,
      connectTimeoutMs: 4500,
      readTimeoutMs: 4500,
      retryBackoffEnabled: false,
    }).catch(() => null),
    safeFetchHtml(androidUrl, {
      signal,
      userAgent,
      expectMode: 'json',
      followRedirects: true,
      maxRedirects: 3,
      connectTimeoutMs: 4500,
      readTimeoutMs: 4500,
      retryBackoffEnabled: false,
    }).catch(() => null),
    dns.resolveTxt(`default._bimi.${mailDomain}`).catch(() => [] as string[][]),
  ]);

  const iosAppIds = new Set<string>();
  if (iosRes?.html) {
    try {
      const parsed = JSON.parse(iosRes.html) as Record<string, unknown>;
      const applinks = parsed.applinks as Record<string, unknown> | undefined;
      const details = Array.isArray(applinks?.details) ? applinks.details : [];
      for (const d of details) {
        if (!d || typeof d !== 'object') continue;
        const det = d as Record<string, unknown>;
        if (typeof det.appID === 'string' && det.appID.trim()) iosAppIds.add(det.appID.trim());
        if (Array.isArray(det.appIDs)) {
          for (const id of det.appIDs) {
            if (typeof id === 'string' && id.trim()) iosAppIds.add(id.trim());
          }
        }
      }
      const webcreds = parsed.webcredentials as Record<string, unknown> | undefined;
      if (Array.isArray(webcreds?.apps)) {
        for (const id of webcreds.apps) {
          if (typeof id === 'string' && id.trim()) iosAppIds.add(id.trim());
        }
      }
    } catch {
      // ignore invalid JSON
    }
  }

  const androidPackages = new Set<string>();
  if (androidRes?.html) {
    try {
      const parsed = JSON.parse(androidRes.html);
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (!entry || typeof entry !== 'object') continue;
          const target = (entry as Record<string, unknown>).target as
            | Record<string, unknown>
            | undefined;
          if (typeof target?.package_name === 'string' && target.package_name.trim()) {
            androidPackages.add(target.package_name.trim());
          }
        }
      }
    } catch {
      // ignore invalid JSON
    }
  }

  const bimiRecord =
    bimiTxt
      .map((chunks) => chunks.join(''))
      .find((t) => /^v=bimi1\b/i.test(t.trim())) || '';
  let logoUrl = '';
  let authorityUrl = '';
  if (bimiRecord) {
    const lMatch = bimiRecord.match(/\bl=([^;\s]+)/i);
    const aMatch = bimiRecord.match(/\ba=([^;\s]+)/i);
    logoUrl = lMatch ? lMatch[1].trim() : '';
    authorityUrl = aMatch ? aMatch[1].trim() : '';
  }

  return {
    iosAppIds: Array.from(iosAppIds),
    iosSourceUrl: iosRes?.finalUrl || iosUrl,
    androidPackages: Array.from(androidPackages),
    androidSourceUrl: androidRes?.finalUrl || androidUrl,
    thirdPartyDomains: extractThirdPartyDomains(html, pageUrl),
    bimi: {
      found: Boolean(bimiRecord),
      record: bimiRecord,
      logoUrl,
      authorityUrl,
    },
  };
}
