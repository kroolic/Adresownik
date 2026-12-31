import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import { parse } from 'node-html-parser';
import type {
  DomainReconResult,
  ReconBusinessInfo,
  ReconCookieInfo,
  ReconDnsInfo,
  ReconFeedLink,
  ReconHttpAndTech,
  ReconProgress,
  ReconPublicFile,
  ReconSchemaEntity,
  ReconSecurityHeader,
  ReconSocialLink,
  ReconTechItem,
  ReconTlsInfo,
} from '../types.ts';
import {
  deriveApexDomain,
  inspectCtSubdomains,
  inspectEcosystem,
  inspectNetworkInfo,
  inspectPublicRegistries,
  inspectRdapDomain,
  inspectWaybackMachine,
} from './reconExtra.ts';
import {
  isPublicIp,
  isSameSiteHostname,
  normalizeUrlInput,
  SafeFetchError,
  safeFetchHtml,
  sanitizeUserAgent,
} from './safeFetch.ts';

const MAX_FILE_PREVIEW_CHARS = 60_000;
const MAX_SAN_RETURNED = 200;

interface RawPageCapture {
  finalUrl: string;
  statusCode: number;
  headers: Headers;
  rawSetCookies: string[];
  redirectChain: Array<{ from: string; to: string; status: number }>;
  html: string;
}

function extractSetCookies(headers: Headers): string[] {
  const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withGetSetCookie.getSetCookie === 'function') {
    return withGetSetCookie.getSetCookie();
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

async function resolvePublicAddresses(hostname: string): Promise<string[]> {
  const cleanHost = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIP(cleanHost)) {
    if (!isPublicIp(cleanHost)) {
      throw new SafeFetchError(
        'Dostęp do prywatnych i lokalnych adresów IP jest zablokowany.',
        400
      );
    }
    return [cleanHost];
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(cleanHost, { all: true, verbatim: true });
  } catch {
    throw new SafeFetchError(
      `Nie udało się odnaleźć domeny „${cleanHost}”. Sprawdź, czy adres jest poprawny.`,
      422
    );
  }

  if (!records || records.length === 0) {
    throw new SafeFetchError(`Brak rekordów DNS dla domeny „${cleanHost}”.`, 422);
  }

  const ips: string[] = [];
  for (const r of records) {
    if (!isPublicIp(r.address)) {
      throw new SafeFetchError(
        'Domena wskazuje na adres sieci lokalnej lub prywatnej i nie może zostać przeskanowana.',
        400
      );
    }
    ips.push(r.address);
  }
  return ips;
}

async function fetchMainPageWithHeaders(
  rawUrl: string,
  userAgent: string,
  signal?: AbortSignal
): Promise<RawPageCapture> {
  let currentUrl = normalizeUrlInput(rawUrl);
  const redirectChain: Array<{ from: string; to: string; status: number }> = [];
  const collectedSetCookies: string[] = [];

  for (let hop = 0; hop <= 6; hop++) {
    await resolvePublicAddresses(currentUrl.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    let res: Response;
    try {
      res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5',
          'Accept-Language': 'pl-PL,pl;q=0.9,en-US;q=0.8,en;q=0.7',
          'Accept-Encoding': 'gzip, deflate, br',
          'Cache-Control': 'no-cache',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
      if (signal?.aborted) {
        throw new SafeFetchError('Analiza została zatrzymana.', 499);
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new SafeFetchError('Przekroczono limit czasu połączenia ze stroną (10 s).', 504);
      }
      throw new SafeFetchError(
        `Nie udało się połączyć ze stroną ${currentUrl.hostname}.`,
        502
      );
    }

    collectedSetCookies.push(...extractSetCookies(res.headers));

    if (res.status >= 300 && res.status < 400) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
      const location = res.headers.get('location');
      try {
        await res.body?.cancel();
      } catch {
        // ignore
      }
      if (!location || hop === 6) {
        throw new SafeFetchError('Przekroczono limit przekierowań lub pusty cel przekierowania.', 502);
      }
      const nextUrl = normalizeUrlInput(new URL(location, currentUrl).toString());
      redirectChain.push({
        from: currentUrl.toString(),
        to: nextUrl.toString(),
        status: res.status,
      });
      currentUrl = nextUrl;
      continue;
    }

    // Read up to 2 MB of body text
    let html = '';
    try {
      const reader = res.body?.getReader();
      if (reader) {
        const chunks: Uint8Array[] = [];
        let total = 0;
        const maxBytes = 2 * 1024 * 1024;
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
        html = new TextDecoder('utf-8', { fatal: false }).decode(merged);
      } else {
        html = (await res.text()).slice(0, 2 * 1024 * 1024);
      }
    } catch {
      html = '';
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
    }

    return {
      finalUrl: currentUrl.toString(),
      statusCode: res.status,
      headers: res.headers,
      rawSetCookies: collectedSetCookies,
      redirectChain,
      html,
    };
  }

  throw new SafeFetchError('Nie udało się pobrać strony.', 502);
}

// ---------------------------------------------------------------------------
// 1. Business / Contact / Identifiers / Social / Schema / Meta extraction
// ---------------------------------------------------------------------------

function isValidPolishNip(digits: string): boolean {
  if (!/^\d{10}$/.test(digits)) return false;
  const weights = [6, 5, 7, 2, 3, 4, 5, 6, 7];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * weights[i];
  }
  const mod = sum % 11;
  return mod !== 10 && mod === Number(digits[9]);
}

function formatNip(digits: string): string {
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 8)}-${digits.slice(8, 10)}`;
}

function normalizePhoneCandidate(raw: string): string | null {
  const cleaned = raw.replace(/[^\d+]/g, '');
  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length < 7 || digitsOnly.length > 15) return null;
  // Filter obvious years/dates or sequential fake numbers
  if (/^(\d)\1{6,}$/.test(digitsOnly)) return null;
  if (/^(19|20)\d{6}$/.test(digitsOnly)) return null;
  return raw.replace(/\s+/g, ' ').trim();
}

function extractIdentifiersFromText(
  text: string,
  out: { nip: Set<string>; regon: Set<string>; krs: Set<string>; vatEu: Set<string> }
): void {
  // NIP
  const nipRegex = /\bNIP(?:\s*[:\-–]|\s+nr)?\s*(?:PL\s*)?(\d[\d\s-]{8,14}\d)\b/gi;
  for (const m of text.matchAll(nipRegex)) {
    const digits = m[1].replace(/\D/g, '');
    if (digits.length === 10 && isValidPolishNip(digits)) {
      out.nip.add(formatNip(digits));
    }
  }

  // VAT-EU
  const vatRegex = /\b(?:VAT[\s-]*EU|EU[\s-]*VAT|NIP[\s-]*UE|VAT\s*ID)?\s*:?\s*\b(PL\d{10}|(?:DE|FR|NL|BE|ES|IT|CZ|SK|AT|SE|DK|FI|IE|LT|LV|EE|HU|RO|BG|HR|SI|PT|EL|GR|CY|MT|LU|GB)[A-Z0-9]{8,12})\b/g;
  for (const m of text.matchAll(vatRegex)) {
    const code = m[1].toUpperCase();
    if (code.startsWith('PL')) {
      const digits = code.slice(2);
      if (isValidPolishNip(digits)) {
        out.vatEu.add(code);
        out.nip.add(formatNip(digits));
      }
    } else if (/\d{5,}/.test(code)) {
      out.vatEu.add(code);
    }
  }

  // REGON (9 or 14 digits with explicit label)
  const regonRegex = /\bREGON(?:\s*[:\-–]|\s+nr)?\s*(\d[\d\s-]{7,16}\d)\b/gi;
  for (const m of text.matchAll(regonRegex)) {
    const digits = m[1].replace(/\D/g, '');
    if (digits.length === 9 || digits.length === 14) {
      out.regon.add(digits);
    }
  }

  // KRS (10 digits with explicit label)
  const krsRegex = /\bKRS(?:\s*[:\-–]|\s+nr)?\s*(\d[\d\s-]{8,13}\d)\b/gi;
  for (const m of text.matchAll(krsRegex)) {
    const digits = m[1].replace(/\D/g, '');
    if (digits.length === 10) {
      out.krs.add(digits);
    }
  }
}

function extractPhonesFromHtmlAndText(
  root: ReturnType<typeof parse>,
  visibleText: string,
  phones: Set<string>
): void {
  const seenDigits = new Set<string>();
  const addPhone = (raw: string) => {
    const normalized = normalizePhoneCandidate(raw);
    if (!normalized) return;
    const key = normalized.replace(/\D/g, '');
    if (seenDigits.has(key) || phones.size >= 25) return;
    seenDigits.add(key);
    phones.add(normalized);
  };

  for (const a of root.querySelectorAll('a[href^="tel:"], a[href^="TEL:"]')) {
    const href = a.getAttribute('href') || '';
    const num = decodeURIComponent(href.slice(4).split(/[?;]/)[0]).trim();
    if (num) addPhone(num);
  }

  // Context-anchored phone regex (tel./phone/+48/international format)
  const labeledPhoneRegex =
    /(?:tel\.?|telefon|phone|kom\.?|mobile|infolinia|biuro|fax)\s*[:\-–]?\s*(\+?\d[\d\s()./-]{7,19}\d)/gi;
  for (const m of visibleText.matchAll(labeledPhoneRegex)) {
    addPhone(m[1]);
  }

  // Explicit international phone numbers (+48 12 345 67 89, +1 (555) 123-4567)
  const intlPhoneRegex = /(?<!\d)(\+\d{1,3}[\s.-]?(?:\(\d{1,4}\)[\s.-]?)?\d{2,4}(?:[\s.-]\d{2,4}){1,4})(?!\d)/g;
  for (const m of visibleText.matchAll(intlPhoneRegex)) {
    addPhone(m[1]);
  }
}

const SOCIAL_PLATFORMS: Array<{ name: string; hostPattern: RegExp }> = [
  { name: 'LinkedIn', hostPattern: /(^|\.)linkedin\.com$/i },
  { name: 'Facebook', hostPattern: /(^|\.)(facebook\.com|fb\.com)$/i },
  { name: 'X (Twitter)', hostPattern: /(^|\.)(x\.com|twitter\.com)$/i },
  { name: 'Instagram', hostPattern: /(^|\.)instagram\.com$/i },
  { name: 'YouTube', hostPattern: /(^|\.)(youtube\.com|youtu\.be)$/i },
  { name: 'GitHub', hostPattern: /(^|\.)github\.com$/i },
  { name: 'TikTok', hostPattern: /(^|\.)tiktok\.com$/i },
  { name: 'Mastodon', hostPattern: /(^|\.)(mastodon\.social|fosstodon\.org|infosec\.exchange)$/i },
];

function extractBusinessInfoFromHtml(
  html: string,
  pageUrl: string,
  extraPages: Array<{ url: string; html: string }>
): ReconBusinessInfo {
  const root = parse(html);
  const baseUrl = new URL(pageUrl);

  const getMeta = (attr: string, value: string): string => {
    const el = root.querySelector(`meta[${attr}="${value}"]`) ||
      root.querySelector(`meta[${attr}="${value.toLowerCase()}"]`);
    return (el?.getAttribute('content') || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  };

  const canonicalEl = root.querySelector('link[rel="canonical"]');
  let canonical = '';
  if (canonicalEl?.getAttribute('href')) {
    try {
      canonical = new URL(canonicalEl.getAttribute('href')!, baseUrl).toString();
    } catch {
      canonical = canonicalEl.getAttribute('href') || '';
    }
  }

  const meta = {
    title: (root.querySelector('title')?.text || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    description: getMeta('name', 'description'),
    canonical,
    language: (root.querySelector('html')?.getAttribute('lang') || '').trim().slice(0, 32),
    generator: getMeta('name', 'generator'),
    ogTitle: getMeta('property', 'og:title'),
    ogDescription: getMeta('property', 'og:description'),
    ogSiteName: getMeta('property', 'og:site_name'),
    ogType: getMeta('property', 'og:type'),
    ogImage: getMeta('property', 'og:image'),
    twitterCard: getMeta('name', 'twitter:card'),
    twitterSite: getMeta('name', 'twitter:site'),
  };

  // Feeds (RSS / Atom)
  const feeds: ReconFeedLink[] = [];
  const seenFeeds = new Set<string>();
  for (const link of root.querySelectorAll('link[rel="alternate"]')) {
    const type = (link.getAttribute('type') || '').toLowerCase();
    const href = link.getAttribute('href') || '';
    if (!href || (!type.includes('rss') && !type.includes('atom'))) continue;
    try {
      const resolved = new URL(href, baseUrl).toString();
      if (seenFeeds.has(resolved)) continue;
      seenFeeds.add(resolved);
      feeds.push({
        title: (link.getAttribute('title') || (type.includes('atom') ? 'Atom' : 'RSS')).trim(),
        type,
        url: resolved,
      });
    } catch {
      // ignore invalid URL
    }
  }

  // Social links
  const socialLinks: ReconSocialLink[] = [];
  const seenSocial = new Set<string>();
  const addSocial = (rawHref: string) => {
    try {
      const u = new URL(rawHref, baseUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      if (u.pathname === '/' || u.pathname.includes('/sharer') || u.pathname.includes('/share') || u.pathname.includes('/intent/')) {
        return;
      }
      for (const p of SOCIAL_PLATFORMS) {
        if (p.hostPattern.test(u.hostname)) {
          u.hash = '';
          u.search = '';
          const clean = u.toString().replace(/\/+$/, '');
          if (!seenSocial.has(clean) && socialLinks.length < 25) {
            seenSocial.add(clean);
            socialLinks.push({ platform: p.name, url: clean });
          }
          break;
        }
      }
    } catch {
      // ignore
    }
  };

  for (const a of root.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (href) addSocial(href);
  }

  // JSON-LD Schema.org entities + addresses + phones + openingHours + sameAs
  const schemaEntities: ReconSchemaEntity[] = [];
  const addresses = new Set<string>();
  const openingHours = new Set<string>();
  const phones = new Set<string>();

  const formatSchemaAddress = (addr: unknown): string | null => {
    if (typeof addr === 'string') {
      const trimmed = addr.replace(/\s+/g, ' ').trim();
      return trimmed.length >= 6 ? trimmed : null;
    }
    if (addr && typeof addr === 'object') {
      const obj = addr as Record<string, unknown>;
      const parts = [
        obj.streetAddress,
        [obj.postalCode, obj.addressLocality].filter((x) => typeof x === 'string' && x.trim()).join(' '),
        obj.addressRegion,
        obj.addressCountry,
      ]
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim());
      if (parts.length > 0) return parts.join(', ');
    }
    return null;
  };

  const walkJsonLd = (node: unknown, depth = 0) => {
    if (!node || depth > 8) return;
    if (Array.isArray(node)) {
      for (const item of node) walkJsonLd(item, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;

    const rawType = obj['@type'];
    const typeStr = Array.isArray(rawType)
      ? rawType.filter((t) => typeof t === 'string').join(', ')
      : typeof rawType === 'string'
        ? rawType
        : '';

    if (typeStr && typeof obj.name === 'string' && obj.name.trim() && schemaEntities.length < 15) {
      const name = obj.name.trim().slice(0, 140);
      if (!schemaEntities.some((e) => e.type === typeStr && e.name === name)) {
        schemaEntities.push({
          type: typeStr,
          name,
          description:
            typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : undefined,
          url: typeof obj.url === 'string' ? obj.url.trim() : undefined,
        });
      }
    }

    if (typeof obj.telephone === 'string') {
      const norm = normalizePhoneCandidate(obj.telephone);
      if (norm) phones.add(norm);
    }

    if (obj.address) {
      const formatted = formatSchemaAddress(obj.address);
      if (formatted && addresses.size < 10) addresses.add(formatted);
    }

    if (typeof obj.openingHours === 'string' && obj.openingHours.trim()) {
      openingHours.add(obj.openingHours.trim());
    } else if (Array.isArray(obj.openingHours)) {
      for (const h of obj.openingHours) {
        if (typeof h === 'string' && h.trim()) openingHours.add(h.trim());
      }
    }

    if (obj.sameAs) {
      const list = Array.isArray(obj.sameAs) ? obj.sameAs : [obj.sameAs];
      for (const s of list) {
        if (typeof s === 'string') addSocial(s);
      }
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') walkJsonLd(val, depth + 1);
    }
  };

  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    const raw = script.text.trim();
    if (!raw) continue;
    try {
      walkJsonLd(JSON.parse(raw));
    } catch {
      // ignore invalid JSON-LD
    }
  }

  // <address> tags
  for (const addrEl of root.querySelectorAll('address')) {
    const text = addrEl.text.replace(/\s+/g, ' ').trim();
    if (text.length >= 10 && text.length <= 240 && addresses.size < 10) {
      addresses.add(text);
    }
  }

  // Clean visible text for identifiers and phones across main page + extra legal/contact pages
  const identifiers = {
    nip: new Set<string>(),
    regon: new Set<string>(),
    krs: new Set<string>(),
    vatEu: new Set<string>(),
  };

  const inspectDomForTextSignals = (dom: ReturnType<typeof parse>) => {
    for (const bad of dom.querySelectorAll('script, style, noscript, svg')) {
      bad.remove();
    }
    const text = dom.text.replace(/\s+/g, ' ');
    extractIdentifiersFromText(text, identifiers);
    extractPhonesFromHtmlAndText(dom, text, phones);
    for (const a of dom.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (href) addSocial(href);
    }
  };

  inspectDomForTextSignals(parse(html));
  for (const ep of extraPages) {
    inspectDomForTextSignals(parse(ep.html));
  }

  return {
    phones: Array.from(phones),
    addresses: Array.from(addresses),
    openingHours: Array.from(openingHours).slice(0, 10),
    identifiers: {
      nip: Array.from(identifiers.nip),
      regon: Array.from(identifiers.regon),
      krs: Array.from(identifiers.krs),
      vatEu: Array.from(identifiers.vatEu),
    },
    socialLinks,
    feeds,
    meta,
    schemaEntities,
    extraPagesChecked: extraPages.map((p) => p.url),
  };
}

function findLegalOrContactLinks(html: string, pageUrl: string): string[] {
  const root = parse(html);
  const baseUrl = new URL(pageUrl);
  const candidates: Array<{ url: string; score: number }> = [];
  const seen = new Set<string>([baseUrl.toString()]);

  for (const a of root.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href') || '';
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
      continue;
    }
    let resolved: URL;
    try {
      resolved = new URL(href, baseUrl);
    } catch {
      continue;
    }
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
    if (!isSameSiteHostname(baseUrl, resolved)) continue;
    resolved.hash = '';
    const key = resolved.toString();
    if (seen.has(key)) continue;

    const pathAndText = `${resolved.pathname} ${a.text}`.toLowerCase();
    let score = 0;
    if (/kontakt|contact/.test(pathAndText)) score += 30;
    if (/polityk|privacy|rodo|gdpr/.test(pathAndText)) score += 25;
    if (/regulamin|terms|imprint|impressum|dane-firmy|o-nas|about/.test(pathAndText)) score += 20;

    if (score > 0) {
      seen.add(key);
      candidates.push({ url: key, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 2).map((c) => c.url);
}

// ---------------------------------------------------------------------------
// 2. Public standard files (robots.txt, security.txt, sitemap.xml, humans.txt, ads.txt, manifest)
// ---------------------------------------------------------------------------

function looksLikeHtmlFallback(content: string, contentType: string): boolean {
  const ct = contentType.toLowerCase();
  const head = content.trimStart().slice(0, 400).toLowerCase();
  if (
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.startsWith('<head') ||
    head.includes('<title>')
  ) {
    return true;
  }
  return (ct.includes('text/html') || ct.includes('application/xhtml')) && head.startsWith('<');
}

async function probePublicFile(
  id: string,
  name: string,
  candidateUrls: string[],
  userAgent: string,
  expectMode: 'text' | 'json' = 'text',
  signal?: AbortSignal
): Promise<ReconPublicFile> {
  let lastStatus: number | null = null;
  let lastUrl = candidateUrls[0];

  for (const url of candidateUrls) {
    lastUrl = url;
    try {
      const res = await safeFetchHtml(url, {
        signal,
        userAgent,
        expectMode,
        followRedirects: true,
        maxRedirects: 4,
        connectTimeoutMs: 5000,
        readTimeoutMs: 6000,
        retryBackoffEnabled: false,
        compressionEnabled: true,
      });

      if (looksLikeHtmlFallback(res.html, res.contentType)) {
        lastStatus = res.statusCode;
        continue;
      }

      const trimmed = res.html.trim();
      if (!trimmed) {
        return {
          id,
          name,
          url: res.finalUrl,
          found: true,
          statusCode: res.statusCode,
          contentType: res.contentType,
          summary: 'Plik znaleziony (pusty)',
          content: '',
          truncated: false,
        };
      }

      const truncated = res.html.length > MAX_FILE_PREVIEW_CHARS;
      const preview = truncated ? res.html.slice(0, MAX_FILE_PREVIEW_CHARS) : res.html;
      const lines = res.html.split(/\r?\n/).filter((l) => l.trim().length > 0).length;

      let summary = `HTTP ${res.statusCode} · ${lines} niepustych linii`;
      let sitemapUrlCount: number | undefined;
      let sitemapSampleUrls: Array<{ loc: string; lastmod?: string }> | undefined;

      if (id === 'sitemap') {
        const locs: Array<{ loc: string; lastmod?: string }> = [];
        const urlBlockRegex = /<(?:url|sitemap)\b[^>]*>([\s\S]*?)<\/(?:url|sitemap)>/gi;
        for (const m of res.html.matchAll(urlBlockRegex)) {
          const block = m[1];
          const locMatch = block.match(/<loc>\s*([^<\s]+)\s*<\/loc>/i);
          if (!locMatch) continue;
          const lastmodMatch = block.match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i);
          locs.push({ loc: locMatch[1].trim(), lastmod: lastmodMatch?.[1]?.trim() });
        }
        if (locs.length === 0) {
          for (const m of res.html.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
            locs.push({ loc: m[1].trim() });
          }
        }
        sitemapUrlCount = locs.length;
        sitemapSampleUrls = locs.slice(0, 25);
        summary =
          locs.length > 0
            ? `Wykryto ${locs.length} wpisów w mapie witryny`
            : `Plik XML (${lines} linii)`;
      } else if (id === 'manifest') {
        try {
          const parsed = JSON.parse(res.html) as Record<string, unknown>;
          const appName =
            (typeof parsed.name === 'string' && parsed.name) ||
            (typeof parsed.short_name === 'string' && parsed.short_name) ||
            '';
          const display = typeof parsed.display === 'string' ? parsed.display : '';
          summary = [appName && `Nazwa: ${appName}`, display && `Tryb: ${display}`]
            .filter(Boolean)
            .join(' · ') || 'Poprawny plik JSON Web Manifest';
        } catch {
          summary = `Plik manifestu (${lines} linii)`;
        }
      }

      return {
        id,
        name,
        url: res.finalUrl,
        found: true,
        statusCode: res.statusCode,
        contentType: res.contentType,
        summary,
        content: preview,
        truncated,
        sitemapUrlCount,
        sitemapSampleUrls,
      };
    } catch (err) {
      if (err instanceof SafeFetchError) {
        lastStatus = err.statusCode;
      }
    }
  }

  return {
    id,
    name,
    url: lastUrl,
    found: false,
    statusCode: lastStatus,
    contentType: '',
    summary: lastStatus ? `Brak pliku (HTTP ${lastStatus})` : 'Brak pliku lub niedostępny',
    content: '',
    truncated: false,
  };
}

async function probeAllPublicFiles(
  origin: string,
  html: string,
  pageUrl: string,
  userAgent: string,
  signal?: AbortSignal
): Promise<ReconPublicFile[]> {
  // Look for manifest link in HTML first
  const root = parse(html);
  const manifestCandidates: string[] = [];
  const manifestHref = root.querySelector('link[rel="manifest"]')?.getAttribute('href');
  if (manifestHref) {
    try {
      manifestCandidates.push(new URL(manifestHref, pageUrl).toString());
    } catch {
      // ignore
    }
  }
  manifestCandidates.push(`${origin}/manifest.json`, `${origin}/site.webmanifest`);

  // Fetch robots.txt first so we can discover custom Sitemap: URLs inside it
  const robotsFile = await probePublicFile(
    'robots',
    'robots.txt',
    [`${origin}/robots.txt`],
    userAgent,
    'text',
    signal
  );

  const sitemapCandidates: string[] = [];
  if (robotsFile.found && robotsFile.content) {
    for (const line of robotsFile.content.split(/\r?\n/)) {
      const m = line.match(/^\s*sitemap\s*:\s*(https?:\/\/\S+)/i);
      if (m && !sitemapCandidates.includes(m[1])) {
        sitemapCandidates.push(m[1]);
      }
    }
  }
  if (!sitemapCandidates.includes(`${origin}/sitemap.xml`)) {
    sitemapCandidates.push(`${origin}/sitemap.xml`);
  }
  if (!sitemapCandidates.includes(`${origin}/sitemap_index.xml`)) {
    sitemapCandidates.push(`${origin}/sitemap_index.xml`);
  }

  const [securityFile, sitemapFile, humansFile, adsFile, manifestFile] = await Promise.all([
    probePublicFile(
      'security',
      'security.txt',
      [`${origin}/.well-known/security.txt`, `${origin}/security.txt`],
      userAgent,
      'text',
      signal
    ),
    probePublicFile('sitemap', 'sitemap.xml', sitemapCandidates.slice(0, 3), userAgent, 'text', signal),
    probePublicFile('humans', 'humans.txt', [`${origin}/humans.txt`], userAgent, 'text', signal),
    probePublicFile(
      'ads',
      'ads.txt / app-ads.txt',
      [`${origin}/ads.txt`, `${origin}/app-ads.txt`],
      userAgent,
      'text',
      signal
    ),
    probePublicFile('manifest', 'manifest.json', manifestCandidates, userAgent, 'json', signal),
  ]);

  return [robotsFile, securityFile, sitemapFile, humansFile, adsFile, manifestFile];
}

// ---------------------------------------------------------------------------
// 3. HTTP Headers, Security Headers, Passive Tech Fingerprinting & Cookies
// ---------------------------------------------------------------------------

function parseSetCookieMeta(rawSetCookies: string[]): ReconCookieInfo[] {
  const cookies: ReconCookieInfo[] = [];
  const seen = new Set<string>();

  for (const header of rawSetCookies) {
    const parts = header.split(';').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) continue;
    const eqIdx = parts[0].indexOf('=');
    if (eqIdx <= 0) continue;
    const name = parts[0].slice(0, eqIdx).trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());

    let domain = '';
    let path = '/';
    let httpOnly = false;
    let secure = false;
    let sameSite = 'Brak (domyślne)';
    let expires = 'Sesyjne';

    for (let i = 1; i < parts.length; i++) {
      const attr = parts[i];
      const low = attr.toLowerCase();
      if (low === 'httponly') httpOnly = true;
      else if (low === 'secure') secure = true;
      else if (low.startsWith('domain=')) domain = attr.slice(7).trim();
      else if (low.startsWith('path=')) path = attr.slice(5).trim();
      else if (low.startsWith('samesite=')) sameSite = attr.slice(9).trim();
      else if (low.startsWith('max-age=')) expires = `Max-Age: ${attr.slice(8).trim()} s`;
      else if (low.startsWith('expires=') && expires === 'Sesyjne') {
        expires = attr.slice(8).trim();
      }
    }

    cookies.push({ name, domain, path, httpOnly, secure, sameSite, expires });
  }
  return cookies;
}

function detectTechnologies(
  headers: Headers,
  html: string,
  cookies: ReconCookieInfo[]
): ReconTechItem[] {
  const items: ReconTechItem[] = [];
  const seen = new Set<string>();
  const add = (
    name: string,
    category: ReconTechItem['category'],
    evidence: string
  ) => {
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ name, category, evidence });
  };

  const server = headers.get('server') || '';
  const poweredBy = headers.get('x-powered-by') || '';
  const generatorMatch = html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)["']/i);
  const generator = generatorMatch ? generatorMatch[1].trim() : '';
  const cookieNames = cookies.map((c) => c.name.toLowerCase());
  const htmlLower = html.slice(0, 350_000).toLowerCase();

  // Server / CDN
  if (headers.get('cf-ray') || /cloudflare/i.test(server)) {
    add('Cloudflare', 'Serwer / CDN', headers.get('cf-ray') ? 'Nagłówek cf-ray' : `Server: ${server}`);
  }
  if (/nginx/i.test(server)) add('Nginx', 'Serwer / CDN', `Nagłówek Server: ${server}`);
  if (/apache/i.test(server)) add('Apache HTTP Server', 'Serwer / CDN', `Nagłówek Server: ${server}`);
  if (/litespeed/i.test(server)) add('LiteSpeed', 'Serwer / CDN', `Nagłówek Server: ${server}`);
  if (/microsoft-iis/i.test(server)) add('Microsoft IIS', 'Serwer / CDN', `Nagłówek Server: ${server}`);
  if (headers.get('x-vercel-id') || /vercel/i.test(server)) {
    add('Vercel', 'Serwer / CDN', 'Nagłówek x-vercel-id / Server');
  }
  if (headers.get('x-nf-request-id') || /netlify/i.test(server)) {
    add('Netlify', 'Serwer / CDN', 'Nagłówek x-nf-request-id / Server');
  }
  if (headers.get('x-amz-cf-id') || /cloudfront/i.test(headers.get('via') || '')) {
    add('Amazon CloudFront', 'Serwer / CDN', 'Nagłówek CloudFront / Via');
  }
  if (headers.get('x-served-by')?.includes('cache-') || headers.get('fastly-restarts')) {
    add('Fastly CDN', 'Serwer / CDN', 'Nagłówki Fastly');
  }
  if (/php/i.test(poweredBy) || cookieNames.includes('phpsessid')) {
    add('PHP', 'Serwer / CDN', poweredBy ? `X-Powered-By: ${poweredBy}` : 'Ciasteczko PHPSESSID');
  }
  if (/asp\.net/i.test(poweredBy) || cookieNames.some((c) => c.includes('asp.net'))) {
    add('ASP.NET', 'Serwer / CDN', 'Nagłówek X-Powered-By / ciasteczko ASP.NET');
  }
  if (/express/i.test(poweredBy)) {
    add('Express.js', 'Serwer / CDN', `X-Powered-By: ${poweredBy}`);
  }

  // CMS & E-commerce
  if (/wordpress/i.test(generator) || htmlLower.includes('/wp-content/') || htmlLower.includes('/wp-includes/')) {
    add('WordPress', 'CMS', generator ? `Meta generator: ${generator}` : 'Ścieżki /wp-content/');
  }
  if (htmlLower.includes('woocommerce')) {
    add('WooCommerce', 'E-commerce', 'Zasoby/klasy WooCommerce w HTML');
  }
  if (/drupal/i.test(generator) || headers.get('x-drupal-cache') || htmlLower.includes('drupal-settings-json')) {
    add('Drupal', 'CMS', 'Meta generator / nagłówki Drupal');
  }
  if (/joomla/i.test(generator)) {
    add('Joomla', 'CMS', `Meta generator: ${generator}`);
  }
  if (/ghost/i.test(generator)) {
    add('Ghost', 'CMS', `Meta generator: ${generator}`);
  }
  if (htmlLower.includes('cdn.shopify.com') || headers.get('x-shopify-stage')) {
    add('Shopify', 'E-commerce', 'Zasoby cdn.shopify.com / nagłówki Shopify');
  }
  if (htmlLower.includes('prestashop') || cookieNames.some((c) => c.startsWith('prestashop-'))) {
    add('PrestaShop', 'E-commerce', 'Sygnatury PrestaShop w HTML/ciasteczkach');
  }
  if (htmlLower.includes('shoper.pl') || htmlLower.includes('shoper')) {
    add('Shoper', 'E-commerce', 'Zasoby platformy Shoper');
  }
  if (/webflow/i.test(generator) || htmlLower.includes('data-wf-site')) {
    add('Webflow', 'CMS', 'Atrybut data-wf-site / generator Webflow');
  }
  if (/wix\.com/i.test(generator) || headers.get('x-wix-request-id')) {
    add('Wix', 'CMS', 'Nagłówki / generator Wix');
  }
  if (htmlLower.includes('squarespace.com') && htmlLower.includes('static1.squarespace')) {
    add('Squarespace', 'CMS', 'Zasoby Squarespace');
  }

  // Frontend frameworks
  if (htmlLower.includes('__next_data__') || htmlLower.includes('/_next/static/') || /next\.js/i.test(poweredBy)) {
    add('Next.js', 'Framework / Frontend', 'Zasoby /_next/ lub __NEXT_DATA__');
  }
  if (htmlLower.includes('__nuxt__') || htmlLower.includes('/_nuxt/')) {
    add('Nuxt', 'Framework / Frontend', 'Zasoby /_nuxt/ lub __NUXT__');
  }
  if (htmlLower.includes('astro-island') || /astro/i.test(generator)) {
    add('Astro', 'Framework / Frontend', 'Meta generator / astro-island');
  }
  if (htmlLower.includes('data-reactroot') || htmlLower.includes('react-dom') || htmlLower.includes('__next_data__')) {
    add('React', 'Framework / Frontend', 'Sygnatury React w DOM/skryptach');
  }
  if (htmlLower.includes('data-v-') || htmlLower.includes('vue.runtime') || htmlLower.includes('__nuxt__')) {
    add('Vue.js', 'Framework / Frontend', 'Atrybuty data-v- / skrypty Vue');
  }
  if (htmlLower.includes('ng-version=')) {
    add('Angular', 'Framework / Frontend', 'Atrybut ng-version w DOM');
  }
  if (htmlLower.includes('jquery.min.js') || htmlLower.includes('jquery-3.') || htmlLower.includes('jquery.js')) {
    add('jQuery', 'Framework / Frontend', 'Skrypt jQuery');
  }
  if (htmlLower.includes('bootstrap.min.css') || htmlLower.includes('bootstrap.bundle')) {
    add('Bootstrap', 'Framework / Frontend', 'Arkusze/skrypty Bootstrap');
  }
  if (htmlLower.includes('tailwindcss') || /--tw-translate-x|--tw-ring-color/.test(htmlLower)) {
    add('Tailwind CSS', 'Framework / Frontend', 'Zmienne/zasoby Tailwind CSS');
  }

  // Analytics & Marketing
  if (htmlLower.includes('googletagmanager.com/gtm.js')) {
    add('Google Tag Manager', 'Analityka / Marketing', 'Skrypt googletagmanager.com/gtm.js');
  }
  if (htmlLower.includes('googletagmanager.com/gtag/js') || htmlLower.includes('google-analytics.com')) {
    add('Google Analytics', 'Analityka / Marketing', 'Skrypt gtag.js / google-analytics.com');
  }
  if (htmlLower.includes('connect.facebook.net') && htmlLower.includes('fbevents.js')) {
    add('Meta Pixel', 'Analityka / Marketing', 'Skrypt connect.facebook.net/fbevents.js');
  }
  if (htmlLower.includes('static.hotjar.com')) {
    add('Hotjar', 'Analityka / Marketing', 'Skrypt static.hotjar.com');
  }
  if (htmlLower.includes('matomo.js') || htmlLower.includes('piwik.js')) {
    add('Matomo', 'Analityka / Marketing', 'Skrypt matomo.js / piwik.js');
  }
  if (htmlLower.includes('plausible.io/js')) {
    add('Plausible Analytics', 'Analityka / Marketing', 'Skrypt plausible.io');
  }
  if (htmlLower.includes('js.hs-scripts.com') || htmlLower.includes('hubspot')) {
    add('HubSpot', 'Analityka / Marketing', 'Skrypty HubSpot');
  }
  if (htmlLower.includes('widget.intercom.io')) {
    add('Intercom', 'Analityka / Marketing', 'Widget Intercom');
  }
  if (htmlLower.includes('client.crisp.chat')) {
    add('Crisp Chat', 'Analityka / Marketing', 'Widget Crisp Chat');
  }

  // Security / Misc
  if (htmlLower.includes('google.com/recaptcha') || htmlLower.includes('gstatic.com/recaptcha')) {
    add('Google reCAPTCHA', 'Bezpieczeństwo / Inne', 'Skrypt reCAPTCHA');
  }
  if (htmlLower.includes('challenges.cloudflare.com/turnstile')) {
    add('Cloudflare Turnstile', 'Bezpieczeństwo / Inne', 'Skrypt Cloudflare Turnstile');
  }
  if (htmlLower.includes('js.hcaptcha.com')) {
    add('hCaptcha', 'Bezpieczeństwo / Inne', 'Skrypt hCaptcha');
  }
  if (htmlLower.includes('browser.sentry-cdn.com') || htmlLower.includes('sentry.io')) {
    add('Sentry', 'Bezpieczeństwo / Inne', 'Monitoring błędów Sentry');
  }

  return items;
}

function buildHttpAndTech(capture: RawPageCapture): ReconHttpAndTech {
  const interestingHeaderNames = [
    'server',
    'x-powered-by',
    'via',
    'x-cache',
    'cf-ray',
    'x-generator',
    'content-type',
    'cache-control',
    'content-encoding',
    'alt-svc',
  ];

  const serverHeaders: Array<{ name: string; value: string }> = [];
  for (const name of interestingHeaderNames) {
    const val = capture.headers.get(name);
    if (val) {
      serverHeaders.push({ name, value: val });
    }
  }

  const securitySpec: Array<{ key: string; label: string; description: string }> = [
    {
      key: 'strict-transport-security',
      label: 'Strict-Transport-Security (HSTS)',
      description: 'Wymusza szyfrowane połączenia HTTPS w przeglądarce użytkownika.',
    },
    {
      key: 'content-security-policy',
      label: 'Content-Security-Policy (CSP)',
      description: 'Ogranicza dozwolone źródła skryptów, stylów i zasobów (ochrona przed XSS).',
    },
    {
      key: 'x-frame-options',
      label: 'X-Frame-Options',
      description: 'Chroni stronę przed osadzaniem w ramce iframe (clickjacking).',
    },
    {
      key: 'x-content-type-options',
      label: 'X-Content-Type-Options',
      description: 'Zapobiega zgadywaniu typu MIME przez przeglądarkę (nosniff).',
    },
    {
      key: 'referrer-policy',
      label: 'Referrer-Policy',
      description: 'Kontroluje, ile informacji o adresie źródłowym jest wysyłane przy przejściu na inne witryny.',
    },
    {
      key: 'permissions-policy',
      label: 'Permissions-Policy',
      description: 'Ogranicza dostęp do funkcji przeglądarki (kamera, mikrofon, geolokalizacja).',
    },
  ];

  const securityHeaders: ReconSecurityHeader[] = securitySpec.map((item) => {
    const val = capture.headers.get(item.key) || '';
    return {
      name: item.label,
      present: Boolean(val),
      value: val,
      description: item.description,
    };
  });

  const cookies = parseSetCookieMeta(capture.rawSetCookies);
  const technologies = detectTechnologies(capture.headers, capture.html, cookies);

  return {
    statusCode: capture.statusCode,
    redirectChain: capture.redirectChain,
    serverHeaders,
    securityHeaders,
    technologies,
    cookies,
  };
}

// ---------------------------------------------------------------------------
// 4. Passive DNS Records & SSL/TLS Certificate Inspection
// ---------------------------------------------------------------------------

function inferMailProvider(mxHosts: string[]): string | null {
  const joined = mxHosts.join(' ').toLowerCase();
  if (!joined) return null;
  if (joined.includes('google.com') || joined.includes('googlemail.com')) return 'Google Workspace';
  if (joined.includes('outlook.com') || joined.includes('protection.outlook.com')) return 'Microsoft 365';
  if (joined.includes('protonmail.ch')) return 'Proton Mail';
  if (joined.includes('ovh.net')) return 'OVHcloud Mail';
  if (joined.includes('home.pl')) return 'home.pl';
  if (joined.includes('nazwa.pl')) return 'nazwa.pl';
  if (joined.includes('cyberfolks.pl') || joined.includes('lh.pl')) return 'cyber_Folks / LH.pl';
  if (joined.includes('cloudflare.net')) return 'Cloudflare Email Routing';
  if (joined.includes('zoho.')) return 'Zoho Mail';
  if (joined.includes('amazonaws.com')) return 'Amazon WorkMail / SES';
  if (joined.includes('messagingengine.com')) return 'Fastmail';
  if (joined.includes('mimecast.com')) return 'Mimecast';
  if (joined.includes('pphosted.com')) return 'Proofpoint';
  if (joined.includes('migadu.com')) return 'Migadu';
  return null;
}

function getParentDomainCandidate(hostname: string): string | null {
  const parts = hostname.toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return null;
  // Handle common 2-level ccTLDs like .com.pl, .co.uk, .org.pl, .net.pl
  const lastTwo = parts.slice(-2).join('.');
  const multiPartTlds = new Set(['com.pl', 'net.pl', 'org.pl', 'edu.pl', 'gov.pl', 'co.uk', 'org.uk', 'com.au']);
  if (multiPartTlds.has(lastTwo) && parts.length >= 4) {
    return parts.slice(-3).join('.');
  }
  if (parts[0] === 'www' && parts.length >= 3) {
    return parts.slice(1).join('.');
  }
  return parts.slice(-2).join('.');
}

async function safeDns<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

async function inspectDnsRecords(hostname: string): Promise<ReconDnsInfo> {
  const host = hostname.toLowerCase();
  const parent = getParentDomainCandidate(host);

  const [a, aaaa, cname] = await Promise.all([
    safeDns(() => dns.resolve4(host), [] as string[]),
    safeDns(() => dns.resolve6(host), [] as string[]),
    safeDns(() => dns.resolveCname(host), [] as string[]),
  ]);

  let mailDomain = host;
  let mxRaw = await safeDns(() => dns.resolveMx(host), []);
  let ns = await safeDns(() => dns.resolveNs(host), [] as string[]);
  let txtRaw = await safeDns(() => dns.resolveTxt(host), [] as string[][]);
  let caaRaw = await safeDns(() => dns.resolveCaa(host), []);

  if (parent && parent !== host && mxRaw.length === 0) {
    const parentMx = await safeDns(() => dns.resolveMx(parent), []);
    if (parentMx.length > 0) {
      mailDomain = parent;
      mxRaw = parentMx;
    }
  }

  if (parent && parent !== host && ns.length === 0) {
    ns = await safeDns(() => dns.resolveNs(parent), [] as string[]);
  }

  if (parent && parent !== host && txtRaw.length === 0) {
    txtRaw = await safeDns(() => dns.resolveTxt(parent), [] as string[][]);
  }

  if (parent && parent !== host && caaRaw.length === 0) {
    caaRaw = await safeDns(() => dns.resolveCaa(parent), []);
  }

  // DMARC lookup on mailDomain (or host, then parent)
  let dmarcTxt = await safeDns(() => dns.resolveTxt(`_dmarc.${mailDomain}`), [] as string[][]);
  if (dmarcTxt.length === 0 && parent && parent !== mailDomain) {
    dmarcTxt = await safeDns(() => dns.resolveTxt(`_dmarc.${parent}`), [] as string[][]);
  }

  const mx = mxRaw
    .map((m) => ({ exchange: m.exchange, priority: m.priority }))
    .sort((x, y) => x.priority - y.priority);

  const txt = txtRaw.map((chunks) => chunks.join('')).filter(Boolean);
  const spf = txt.find((t) => /^v=spf1\b/i.test(t.trim())) || null;

  const dmarcFlat = dmarcTxt.map((chunks) => chunks.join('')).find((t) => /^v=dmarc1\b/i.test(t.trim())) || null;
  let dmarcPolicy: string | null = null;
  let dmarcRua: string | null = null;
  if (dmarcFlat) {
    const pMatch = dmarcFlat.match(/\bp=([^;\s]+)/i);
    const ruaMatch = dmarcFlat.match(/\brua=([^;\s]+)/i);
    dmarcPolicy = pMatch ? pMatch[1] : null;
    dmarcRua = ruaMatch ? ruaMatch[1] : null;
  }

  const verificationPatterns = [
    'google-site-verification=',
    'ms=',
    'facebook-domain-verification=',
    'apple-domain-verification=',
    'atlassian-domain-verification=',
    'docusign=',
    'stripe-verification=',
    'adobe-idp-site-verification=',
    'hubspot-developer-verification=',
    'openai-domain-verification=',
    'brevo-code:',
    'ahrefs-site-verification_',
    'yandex-verification:',
    'globalsign-domain-verification=',
    'zoho-verification=',
  ];

  const verificationTokens = txt.filter((t) => {
    const low = t.toLowerCase();
    return verificationPatterns.some((p) => low.includes(p));
  });

  const caa = caaRaw.map((r) => {
    const rec = r as unknown as Record<string, unknown>;
    const tag = rec.issue ? 'issue' : rec.issuewild ? 'issuewild' : rec.iodef ? 'iodef' : 'caa';
    const val = rec.issue || rec.issuewild || rec.iodef || '';
    return `${tag} "${String(val)}"`;
  });

  return {
    queriedHost: host,
    mailDomain,
    a: a.filter((ip) => isPublicIp(ip)),
    aaaa: aaaa.filter((ip) => isPublicIp(ip)),
    cname,
    mx,
    mailProviderHint: inferMailProvider(mx.map((m) => m.exchange)),
    ns,
    txt: txt.slice(0, 30),
    spf,
    dmarc: {
      record: dmarcFlat,
      policy: dmarcPolicy,
      rua: dmarcRua,
    },
    caa,
    verificationTokens,
  };
}

async function inspectTlsCertificate(
  hostname: string,
  port: number,
  verifiedPublicIp: string
): Promise<ReconTlsInfo> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: ReconTlsInfo) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const socket = tls.connect(
      {
        host: verifiedPublicIp,
        port,
        servername: net.isIP(hostname) ? undefined : hostname,
        rejectUnauthorized: false, // Read certificate details even if expired/untrusted, while reporting socket.authorized
        timeout: 6000,
      },
      () => {
        try {
          const cert = socket.getPeerCertificate(false);
          const protocol = socket.getProtocol() || '';
          const cipherInfo = socket.getCipher();
          const authorized = socket.authorized;
          const authError = socket.authorizationError
            ? String(socket.authorizationError)
            : undefined;

          socket.end();

          if (!cert || Object.keys(cert).length === 0) {
            finish({
              available: false,
              authorized: false,
              protocol,
              cipher: cipherInfo?.name || '',
              subjectCn: '',
              subjectOrg: '',
              issuerCn: '',
              issuerOrg: '',
              validFrom: '',
              validTo: '',
              daysRemaining: null,
              isExpired: false,
              san: [],
              sanTotalCount: 0,
              serialNumber: '',
              fingerprint256: '',
              error: 'Serwer nie przedstawił certyfikatu TLS.',
            });
            return;
          }

          const rawSan = typeof cert.subjectaltname === 'string' ? cert.subjectaltname : '';
          const allSan = rawSan
            .split(',')
            .map((part) => part.trim().replace(/^DNS:/i, ''))
            .filter(Boolean);

          const validToMs = Date.parse(cert.valid_to || '');
          const daysRemaining = Number.isNaN(validToMs)
            ? null
            : Math.ceil((validToMs - Date.now()) / (24 * 60 * 60 * 1000));

          const pickField = (val: string | string[] | undefined): string =>
            Array.isArray(val) ? val.join(', ') : val || '';

          finish({
            available: true,
            authorized,
            authorizationError: authError,
            protocol,
            cipher: cipherInfo?.name || '',
            subjectCn: pickField(cert.subject?.CN),
            subjectOrg: pickField(cert.subject?.O),
            issuerCn: pickField(cert.issuer?.CN),
            issuerOrg: pickField(cert.issuer?.O),
            validFrom: cert.valid_from || '',
            validTo: cert.valid_to || '',
            daysRemaining,
            isExpired: daysRemaining !== null ? daysRemaining < 0 : false,
            san: allSan.slice(0, MAX_SAN_RETURNED),
            sanTotalCount: allSan.length,
            serialNumber: cert.serialNumber || '',
            fingerprint256: cert.fingerprint256 || '',
          });
        } catch {
          socket.destroy();
          finish({
            available: false,
            authorized: false,
            protocol: '',
            cipher: '',
            subjectCn: '',
            subjectOrg: '',
            issuerCn: '',
            issuerOrg: '',
            validFrom: '',
            validTo: '',
            daysRemaining: null,
            isExpired: false,
            san: [],
            sanTotalCount: 0,
            serialNumber: '',
            fingerprint256: '',
            error: 'Nie udało się odczytać danych certyfikatu TLS.',
          });
        }
      }
    );

    socket.on('timeout', () => {
      socket.destroy();
      finish({
        available: false,
        authorized: false,
        protocol: '',
        cipher: '',
        subjectCn: '',
        subjectOrg: '',
        issuerCn: '',
        issuerOrg: '',
        validFrom: '',
        validTo: '',
        daysRemaining: null,
        isExpired: false,
        san: [],
        sanTotalCount: 0,
        serialNumber: '',
        fingerprint256: '',
        error: 'Przekroczono limit czasu połączenia TLS (port 443).',
      });
    });

    socket.on('error', () => {
      socket.destroy();
      finish({
        available: false,
        authorized: false,
        protocol: '',
        cipher: '',
        subjectCn: '',
        subjectOrg: '',
        issuerCn: '',
        issuerOrg: '',
        validFrom: '',
        validTo: '',
        daysRemaining: null,
        isExpired: false,
        san: [],
        sanTotalCount: 0,
        serialNumber: '',
        fingerprint256: '',
        error: 'Serwer nie obsługuje połączenia TLS/HTTPS na porcie 443 lub odrzucił uścisk dłoni.',
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------

export async function runDomainRecon(
  rawUrl: string,
  options?: {
    userAgent?: string;
    signal?: AbortSignal;
    onProgress?: (progress: ReconProgress) => void;
  }
): Promise<DomainReconResult> {
  const startedAt = Date.now();
  const totalSteps = 10;
  let completedSteps = 0;
  const completedLabels: string[] = [];

  const emitProgress = (currentStepLabel: string) => {
    options?.onProgress?.({
      completedSteps,
      totalSteps,
      percent: Math.min(99, Math.round((completedSteps / totalSteps) * 100)),
      currentStepLabel,
      completedLabels: [...completedLabels],
      elapsedMs: Date.now() - startedAt,
    });
  };

  const trackStep = async <T>(
    doneLabel: string,
    nextHint: string,
    task: () => Promise<T>
  ): Promise<T> => {
    const res = await task();
    completedSteps += 1;
    completedLabels.push(doneLabel);
    emitProgress(nextHint);
    return res;
  };

  emitProgress('Pobieranie strony głównej, nagłówków HTTP i ciasteczek...');

  const userAgent = sanitizeUserAgent(options?.userAgent);
  const capture = await fetchMainPageWithHeaders(rawUrl, userAgent, options?.signal);

  const finalUrlObj = new URL(capture.finalUrl);
  const origin = finalUrlObj.origin;
  const hostname = finalUrlObj.hostname.toLowerCase();
  const apexDomain = deriveApexDomain(hostname);
  const tlsPort =
    finalUrlObj.protocol === 'https:' && finalUrlObj.port ? Number(finalUrlObj.port) : 443;

  const publicIps = await resolvePublicAddresses(hostname);
  const primaryIp = publicIps.find((ip) => net.isIPv4(ip)) || publicIps[0];
  const httpAndTech = buildHttpAndTech(capture);

  completedSteps += 1;
  completedLabels.push('Strona główna, nagłówki HTTP i technologie');
  emitProgress('Sprawdzanie plików publicznych, DNS, SSL/TLS, RDAP, ASN i archiwum...');

  // Fetch up to 2 legal/contact pages in parallel to catch NIP/KRS/REGON if absent from homepage
  const extraLinkUrls = findLegalOrContactLinks(capture.html, capture.finalUrl);

  const businessPromise = trackStep(
    'Dane kontaktowe, identyfikatory firmowe i metadane',
    'Weryfikacja pozostałych źródeł (RDAP, crt.sh, rejestry)...',
    async () => {
      const extraPages = await Promise.all(
        extraLinkUrls.map(async (u) => {
          try {
            const res = await safeFetchHtml(u, {
              signal: options?.signal,
              userAgent,
              expectMode: 'html',
              followRedirects: true,
              maxRedirects: 3,
              connectTimeoutMs: 4500,
              readTimeoutMs: 5500,
              retryBackoffEnabled: false,
              compressionEnabled: true,
            });
            return { url: res.finalUrl, html: res.html };
          } catch {
            return null;
          }
        })
      );
      const validExtraPages = extraPages.filter(
        (p): p is { url: string; html: string } => p !== null
      );
      return extractBusinessInfoFromHtml(capture.html, capture.finalUrl, validExtraPages);
    }
  );

  const publicFilesPromise = trackStep(
    'Pliki publiczne (robots.txt, sitemap.xml, security.txt, manifest)',
    'Sprawdzanie DNS, certyfikatu TLS i baz zewnętrznych...',
    () => probeAllPublicFiles(origin, capture.html, capture.finalUrl, userAgent, options?.signal)
  );

  const dnsPromise = trackStep(
    'Rekordy DNS (A, AAAA, MX, NS, TXT, SPF, DMARC, CAA)',
    'Inspekcja TLS, RDAP, sieci IP/ASN i subdomen...',
    () => inspectDnsRecords(hostname)
  );

  const tlsPromise = trackStep(
    'Certyfikat SSL/TLS i lista domen SAN',
    'Sprawdzanie RDAP, właściciela IP/ASN i Certificate Transparency...',
    () => inspectTlsCertificate(hostname, tlsPort, primaryIp)
  );

  const rdapPromise = trackStep(
    'RDAP / WHOIS domeny',
    'Sprawdzanie sieci IP/ASN, subdomen i archiwum...',
    () => inspectRdapDomain(apexDomain, options?.signal)
  );

  const networkPromise = trackStep(
    'Właściciel IP, ASN i Reverse DNS (PTR)',
    'Sprawdzanie subdomen (crt.sh) i Wayback Machine...',
    () => inspectNetworkInfo(primaryIp, options?.signal)
  );

  const ctPromise = trackStep(
    'Certificate Transparency (subdomeny z crt.sh)',
    'Kończenie analizy archiwum i rejestrów...',
    () => inspectCtSubdomains(apexDomain, options?.signal)
  );

  const waybackPromise = trackStep(
    'Historia witryny (Wayback Machine)',
    'Sprawdzanie aplikacji mobilnych, zasobów i rejestrów firmowych...',
    () => inspectWaybackMachine(apexDomain, options?.signal)
  );

  const [business, publicFiles, dnsInfo, tlsInfo, rdapDomain, network, ctSubdomains, wayback] =
    await Promise.all([
      businessPromise,
      publicFilesPromise,
      dnsPromise,
      tlsPromise,
      rdapPromise,
      networkPromise,
      ctPromise,
      waybackPromise,
    ]);

  // Final stage: ecosystem (needs mailDomain from DNS) + public business registries (needs identifiers from business)
  emitProgress('Sprawdzanie rejestrów firmowych (Biała Lista VAT, KRS, VIES), aplikacji i BIMI...');
  const [ecosystem, registries] = await Promise.all([
    inspectEcosystem(origin, capture.finalUrl, capture.html, dnsInfo.mailDomain, userAgent, options?.signal),
    inspectPublicRegistries(business.identifiers, options?.signal),
  ]);

  completedSteps = totalSteps;
  completedLabels.push('Rejestry firmowe (VAT/KRS/VIES), aplikacje mobilne, domeny zewnętrzne i BIMI');
  options?.onProgress?.({
    completedSteps: totalSteps,
    totalSteps,
    percent: 100,
    currentStepLabel: 'Zakończono zbieranie danych',
    completedLabels: [...completedLabels],
    elapsedMs: Date.now() - startedAt,
  });

  return {
    targetUrl: rawUrl.trim(),
    finalUrl: capture.finalUrl,
    origin,
    hostname,
    apexDomain,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    business,
    publicFiles,
    httpAndTech,
    dns: dnsInfo,
    tls: tlsInfo,
    rdapDomain,
    network,
    ctSubdomains,
    registries,
    wayback,
    ecosystem,
  };
}
