import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import zlib from 'node:zlib';
import type {
  ReconCloudAndCmsInfo,
  ReconDnsInfo,
  ReconEcosystemInfo,
  ReconEmailIntelInfo,
  ReconExifImageEntry,
  ReconOfficeAndExifInfo,
  ReconOfficeDocEntry,
  ReconReverseOsintInfo,
  ReconSaasAndTrackingInfo,
  ReconTlsAndMailAuditInfo,
  ReconTlsInfo,
  ReconWaybackInfo,
  ReconWaybackSnapshotDiff,
} from '../types.ts';
import type { CrawledHtmlPage } from './reconBusinessIntel.ts';
import { deriveApexDomain } from './reconExtra.ts';
import { safeBoundedFetch } from './safeFetch.ts';

// ---------------------------------------------------------------------------
// Empty Builders
// ---------------------------------------------------------------------------
export function emptyTlsAndMailAudit(): ReconTlsAndMailAuditInfo {
  return {
    mailDeliverability: {
      grade: 'F',
      score: 0,
      spfPresent: false,
      spfLookupCount: 0,
      spfExceedsLimit: false,
      spfAllMechanism: 'brak',
      dmarcPolicy: 'brak',
      dmarcHasRua: false,
      dkimCount: 0,
      mtaStsMode: 'brak',
      tlsRptPresent: false,
      bimiSvg: {
        found: false,
        logoUrl: '',
        authorityUrl: '',
        svgValid: false,
        contentType: '',
        sizeBytes: 0,
        hasVmc: false,
      },
      recommendations: [],
    },
    tlsAudit: {
      supportedProtocols: [],
      keyType: '',
      signatureAlgorithm: '',
      chainLength: 0,
      http2Supported: false,
      http3Advertised: false,
      altSvcHeader: '',
      hstsPreload: { checked: false, status: '', errors: [] },
    },
  };
}

export function emptyCloudAndCms(): ReconCloudAndCmsInfo {
  return {
    cloudResources: [],
    exposedEndpoints: [],
    cmsProfile: { cmsName: '', cmsVersion: '', themes: [], plugins: [] },
    jsLibraries: [],
  };
}

export function emptyOfficeAndExif(): ReconOfficeAndExifInfo {
  return {
    officeUrlsFound: 0,
    officeDocs: [],
    imagesChecked: 0,
    exifImages: [],
  };
}

export function emptyReverseOsint(primaryIp = ''): ReconReverseOsintInfo {
  return {
    sanSharedDomains: [],
    reverseIp: {
      ip: primaryIp,
      domains: [],
      totalCount: 0,
      source: 'HackerTarget (Reverse IP)',
    },
    waybackTimeline: [],
  };
}

// ---------------------------------------------------------------------------
// 1. Mail Deliverability Audit (A+..F, SPF Lookups, BIMI SVG) & TLS Audit
// ---------------------------------------------------------------------------
async function countSpfLookupsQuick(domain: string, depth = 0, visited = new Set<string>()): Promise<number> {
  if (depth > 4 || visited.has(domain.toLowerCase())) return 0;
  visited.add(domain.toLowerCase());
  try {
    const txts = await dns.resolveTxt(domain);
    const spf = txts.map((c) => c.join('')).find((t) => /^v=spf1\b/i.test(t.trim()));
    if (!spf) return 0;
    const tokens = spf.split(/\s+/);
    let count = 0;
    const includes: string[] = [];
    for (const tok of tokens) {
      const low = tok.toLowerCase();
      if (low.startsWith('include:')) {
        count += 1;
        includes.push(low.slice(8));
      } else if (low.startsWith('redirect=')) {
        count += 1;
        includes.push(low.slice(9));
      } else if (/^[+~?-]?(?:a|mx|ptr|exists)(?:[:/]|$)/i.test(low)) {
        count += 1;
      }
    }
    for (const inc of includes.slice(0, 8)) {
      count += await countSpfLookupsQuick(inc, depth + 1, visited);
    }
    return count;
  } catch {
    return 0;
  }
}

function probeTlsVersion(
  verifiedPublicIp: string,
  hostname: string,
  port: number,
  version: 'TLSv1' | 'TLSv1.1' | 'TLSv1.2' | 'TLSv1.3'
): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      resolve(ok);
    };
    try {
      const socket = tls.connect(
        {
          host: verifiedPublicIp,
          port,
          servername: net.isIP(hostname) ? undefined : hostname,
          rejectUnauthorized: false,
          minVersion: version,
          maxVersion: version,
          timeout: 3200,
        },
        () => {
          const negotiated = socket.getProtocol();
          socket.end();
          finish(Boolean(negotiated));
        }
      );
      socket.on('timeout', () => {
        socket.destroy();
        finish(false);
      });
      socket.on('error', () => {
        socket.destroy();
        finish(false);
      });
    } catch {
      finish(false);
    }
  });
}

function inspectTlsDeepDetails(
  verifiedPublicIp: string,
  hostname: string,
  port: number
): Promise<{
  keyType: string;
  signatureAlgorithm: string;
  chainLength: number;
  http2Supported: boolean;
}> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (out: {
      keyType: string;
      signatureAlgorithm: string;
      chainLength: number;
      http2Supported: boolean;
    }) => {
      if (done) return;
      done = true;
      resolve(out);
    };

    try {
      const socket = tls.connect(
        {
          host: verifiedPublicIp,
          port,
          servername: net.isIP(hostname) ? undefined : hostname,
          rejectUnauthorized: false,
          ALPNProtocols: ['h2', 'http/1.1'],
          timeout: 4500,
        },
        () => {
          try {
            const alpn = (socket as unknown as { alpnProtocol?: string | false }).alpnProtocol;
            const http2Supported = alpn === 'h2';
            const cert = socket.getPeerCertificate(true);
            let chainLength = 0;
            const seen = new Set<string>();
            let cur: tls.DetailedPeerCertificate | undefined = cert;
            while (cur && cur.fingerprint256 && !seen.has(cur.fingerprint256) && chainLength < 8) {
              seen.add(cur.fingerprint256);
              chainLength += 1;
              if (!cur.issuerCertificate || cur.issuerCertificate === cur) break;
              cur = cur.issuerCertificate;
            }

            let keyType = '';
            const bits = cert.bits;
            const asn1Curve = (cert as unknown as { asn1Curve?: string }).asn1Curve;
            if (asn1Curve) {
              keyType = `ECDSA ${bits || 256} bit (${asn1Curve})`;
            } else if (bits) {
              keyType = `RSA ${bits} bit`;
            }

            const sigAlg =
              (cert as unknown as { sigalg?: string }).sigalg ||
              (cert.pubkey && asn1Curve ? 'ECDSA / SHA-256' : '');

            socket.end();
            finish({ keyType, signatureAlgorithm: sigAlg, chainLength, http2Supported });
          } catch {
            socket.end();
            finish({ keyType: '', signatureAlgorithm: '', chainLength: 0, http2Supported: false });
          }
        }
      );
      socket.on('timeout', () => {
        socket.destroy();
        finish({ keyType: '', signatureAlgorithm: '', chainLength: 0, http2Supported: false });
      });
      socket.on('error', () => {
        socket.destroy();
        finish({ keyType: '', signatureAlgorithm: '', chainLength: 0, http2Supported: false });
      });
    } catch {
      finish({ keyType: '', signatureAlgorithm: '', chainLength: 0, http2Supported: false });
    }
  });
}

export async function inspectTlsAndMailAudit(params: {
  hostname: string;
  apexDomain: string;
  primaryIp: string;
  port: number;
  altSvcHeader: string;
  dnsInfo: ReconDnsInfo;
  emailIntel: ReconEmailIntelInfo;
  saasAndTracking: ReconSaasAndTrackingInfo;
  ecosystem: ReconEcosystemInfo;
  signal?: AbortSignal;
}): Promise<ReconTlsAndMailAuditInfo> {
  const {
    hostname,
    apexDomain,
    primaryIp,
    port,
    altSvcHeader,
    dnsInfo,
    emailIntel,
    saasAndTracking,
    ecosystem,
    signal,
  } = params;

  const mailDomain = dnsInfo.mailDomain || apexDomain;
  const spfRecord = dnsInfo.spf || '';
  const spfPresent = Boolean(spfRecord);

  // SPF lookup count
  const spfLookupCount =
    saasAndTracking.spfLookupCount > 0
      ? saasAndTracking.spfLookupCount
      : spfPresent
        ? await countSpfLookupsQuick(mailDomain)
        : 0;
  const spfExceedsLimit = spfLookupCount > 10;

  let spfAllMechanism = 'brak';
  if (spfPresent) {
    if (/\s-all(?:\s|$)/i.test(spfRecord)) spfAllMechanism = '-all (rygorystyczny)';
    else if (/\s~all(?:\s|$)/i.test(spfRecord)) spfAllMechanism = '~all (miękkie odrzucenie)';
    else if (/\s\?all(?:\s|$)/i.test(spfRecord)) spfAllMechanism = '?all (neutralny)';
    else if (/\s\+all(?:\s|$)/i.test(spfRecord)) spfAllMechanism = '+all (niebezpieczny — otwarty!)';
    else if (/redirect=/i.test(spfRecord)) spfAllMechanism = 'redirect';
  }

  const dmarcPolicy = (dnsInfo.dmarc.policy || 'brak').toLowerCase();
  const dmarcHasRua = Boolean(dnsInfo.dmarc.rua);
  const dkimCount = emailIntel.dkimSelectors.length;
  const mtaStsMode = emailIntel.mtaSts.policyFound
    ? emailIntel.mtaSts.mode || 'aktywny'
    : emailIntel.mtaSts.dnsFound
      ? 'tylko rekord DNS'
      : 'brak';
  const tlsRptPresent = emailIntel.tlsRpt.found;

  // BIMI SVG check
  const bimiLogoUrl = ecosystem.bimi?.logoUrl || '';
  const bimiAuthorityUrl = ecosystem.bimi?.authorityUrl || '';
  const bimiSvg = {
    found: Boolean(ecosystem.bimi?.found && bimiLogoUrl),
    logoUrl: bimiLogoUrl,
    authorityUrl: bimiAuthorityUrl,
    svgValid: false,
    contentType: '',
    sizeBytes: 0,
    hasVmc: Boolean(bimiAuthorityUrl),
  };

  const bimiFetchPromise = (async () => {
    if (!bimiLogoUrl || !/^https?:\/\//i.test(bimiLogoUrl)) return;
    try {
      const res = await safeBoundedFetch(bimiLogoUrl, {
        timeoutMs: 4500,
        maxBytes: 120_000,
        signal,
      });
      if (res.status >= 200 && res.status < 300) {
        const text = res.buffer.toString('utf8');
        bimiSvg.contentType = res.contentType;
        bimiSvg.sizeBytes = res.buffer.length;
        bimiSvg.svgValid = /<svg[\s>]/i.test(text);
      }
    } catch {
      // ignore unreachable BIMI SVG
    }
  })();

  // TLS protocol probes + HSTS preload check in parallel
  const hstsPreload = { checked: false, status: '', errors: [] as string[] };
  const hstsPromise = (async () => {
    if (!apexDomain || net.isIP(apexDomain)) return;
    try {
      const res = await safeBoundedFetch(
        `https://hstspreload.org/api/v2/status?domain=${encodeURIComponent(apexDomain)}`,
        { timeoutMs: 4500, maxBytes: 40_000, signal }
      );
      if (res.status === 200) {
        const parsed = JSON.parse(res.buffer.toString('utf8')) as {
          status?: string;
          errors?: Array<{ message?: string }>;
        };
        hstsPreload.checked = true;
        hstsPreload.status = parsed.status || 'unknown';
        if (Array.isArray(parsed.errors)) {
          hstsPreload.errors = parsed.errors
            .map((e) => String(e?.message || ''))
            .filter(Boolean)
            .slice(0, 4);
        }
      }
    } catch {
      // ignore HSTS API timeout
    }
  })();

  const tlsAuditPromise = (async () => {
    if (!primaryIp) {
      return {
        supportedProtocols: [] as Array<{ version: string; supported: boolean; deprecated: boolean }>,
        keyType: '',
        signatureAlgorithm: '',
        chainLength: 0,
        http2Supported: false,
      };
    }
    const [t10, t11, t12, t13, details] = await Promise.all([
      probeTlsVersion(primaryIp, hostname, port, 'TLSv1'),
      probeTlsVersion(primaryIp, hostname, port, 'TLSv1.1'),
      probeTlsVersion(primaryIp, hostname, port, 'TLSv1.2'),
      probeTlsVersion(primaryIp, hostname, port, 'TLSv1.3'),
      inspectTlsDeepDetails(primaryIp, hostname, port),
    ]);
    return {
      supportedProtocols: [
        { version: 'TLS 1.3', supported: t13, deprecated: false },
        { version: 'TLS 1.2', supported: t12, deprecated: false },
        { version: 'TLS 1.1', supported: t11, deprecated: true },
        { version: 'TLS 1.0', supported: t10, deprecated: true },
      ],
      ...details,
    };
  })();

  const [, , tlsCore] = await Promise.all([bimiFetchPromise, hstsPromise, tlsAuditPromise]);

  // Compute Mail Deliverability Score (0..100) + actionable Polish recommendations
  let score = 0;
  const recommendations: ReconTlsAndMailAuditInfo['mailDeliverability']['recommendations'] = [];

  if (dnsInfo.mx.length > 0) {
    score += 15;
    recommendations.push({
      severity: 'ok',
      title: `Aktywne rekordy MX (${dnsInfo.mx.length})`,
      detail: `Domena przyjmuje pocztę (${dnsInfo.mailProviderHint || dnsInfo.mx[0].exchange}).`,
    });
  } else {
    recommendations.push({
      severity: 'warn',
      title: 'Brak rekordów MX',
      detail: 'Domena nie deklaruje serwerów pocztowych MX (może nie być używana do odbioru poczty).',
    });
  }

  if (!spfPresent) {
    recommendations.push({
      severity: 'critical',
      title: 'Brak rekordu SPF',
      detail: 'Dodaj rekord TXT „v=spf1 ... -all”, aby zabezpieczyć domenę przed podszywaniem się (spoofing).',
    });
  } else {
    score += 15;
    if (spfExceedsLimit) {
      score -= 10;
      recommendations.push({
        severity: 'critical',
        title: `SPF przekracza limit 10 zapytań DNS (${spfLookupCount}/10)`,
        detail:
          'Zgodnie z RFC 7208 przekroczenie 10 mechanizmów DNS powoduje błąd PermError SPF i kierowanie legalnych wiadomości do SPAM-u. Uprość lub spłaszcz rekord SPF.',
      });
    } else {
      score += 10;
      recommendations.push({
        severity: 'ok',
        title: `Liczba zapytań SPF mieści się w limicie (${spfLookupCount}/10)`,
        detail: `Mechanizm końcowy: ${spfAllMechanism}.`,
      });
    }
    if (spfAllMechanism.includes('+all')) {
      score -= 15;
      recommendations.push({
        severity: 'critical',
        title: 'Niebezpieczny zapis „+all” w SPF',
        detail: 'Zapis +all zezwala każdemu serwerowi na świecie na wysyłanie poczty w imieniu tej domeny. Zmień na ~all lub -all.',
      });
    } else if (spfAllMechanism.includes('-all') || spfAllMechanism.includes('~all')) {
      score += 5;
    }
  }

  if (dmarcPolicy === 'reject') {
    score += 25;
    recommendations.push({
      severity: 'ok',
      title: 'Silna polityka DMARC (p=reject)',
      detail: dmarcHasRua
        ? 'Nieautoryzowane wiadomości są odrzucane, a raporty RUA aktywne.'
        : 'Nieautoryzowane wiadomości są odrzucane. Warto dodać adres raportów rua=.',
    });
  } else if (dmarcPolicy === 'quarantine') {
    score += 18;
    recommendations.push({
      severity: 'ok',
      title: 'Polityka DMARC (p=quarantine)',
      detail: 'Podejrzane wiadomości trafiają do kwarantanny/SPAM. Docelowo rozważ przejście na p=reject.',
    });
  } else if (dmarcPolicy === 'none') {
    score += 8;
    recommendations.push({
      severity: 'warn',
      title: 'DMARC w trybie wyłącznie monitorowania (p=none)',
      detail: 'Obecna konfiguracja nie blokuje podszywania się pod domenę. Po analizie raportów zmień politykę na quarantine lub reject.',
    });
  } else {
    recommendations.push({
      severity: 'critical',
      title: 'Brak rekordu DMARC (_dmarc)',
      detail: 'Bez DMARC operatorzy (Gmail, Microsoft, Yahoo) obniżają reputację wysyłanych wiadomości i nie chronią domeny przed phishingiem.',
    });
  }

  if (dkimCount > 0) {
    score += 15;
    recommendations.push({
      severity: 'ok',
      title: `Wykryto aktywne selektory DKIM (${dkimCount})`,
      detail: `Podpis kryptograficzny poczty jest skonfigurowany (${emailIntel.dkimSelectors.map((d) => d.selector).join(', ')}).`,
    });
  } else {
    recommendations.push({
      severity: 'warn',
      title: 'Nie wykryto popularnych selektorów DKIM',
      detail: 'Domena może używać niestandardowej nazwy selektora lub nie podpisywać poczty przez DKIM.',
    });
  }

  if (mtaStsMode === 'enforce') {
    score += 8;
  } else if (mtaStsMode === 'testing') {
    score += 4;
    recommendations.push({
      severity: 'warn',
      title: 'MTA-STS w trybie testing',
      detail: 'Po weryfikacji raportów TLS-RPT warto przełączyć tryb MTA-STS z testing na enforce.',
    });
  } else {
    recommendations.push({
      severity: 'warn',
      title: 'Brak polityki MTA-STS',
      detail: 'Wdrożenie MTA-STS wymusza szyfrowanie TLS przy przesyłaniu poczty między serwerami.',
    });
  }

  if (tlsRptPresent) score += 4;
  if (bimiSvg.svgValid) score += 3;

  score = Math.max(0, Math.min(100, score));
  const grade: ReconTlsAndMailAuditInfo['mailDeliverability']['grade'] =
    score >= 92 ? 'A+' : score >= 82 ? 'A' : score >= 68 ? 'B' : score >= 52 ? 'C' : score >= 35 ? 'D' : 'F';

  return {
    mailDeliverability: {
      grade,
      score,
      spfPresent,
      spfLookupCount,
      spfExceedsLimit,
      spfAllMechanism,
      dmarcPolicy,
      dmarcHasRua,
      dkimCount,
      mtaStsMode,
      tlsRptPresent,
      bimiSvg,
      recommendations,
    },
    tlsAudit: {
      ...tlsCore,
      http3Advertised: /\bh3(?:-\d+)?=/i.test(altSvcHeader),
      altSvcHeader,
      hstsPreload,
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Cloud Resources, Exposed Endpoints, CMS (WP) & JS Libraries Audit
// ---------------------------------------------------------------------------
const CLOUD_PATTERNS: Array<{ provider: string; re: RegExp }> = [
  {
    provider: 'AWS S3',
    re: /https?:\/\/([a-z0-9][a-z0-9.-]{2,62}\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com|s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com\/[a-z0-9][a-z0-9.-]{2,62})/gi,
  },
  {
    provider: 'Azure Blob Storage',
    re: /https?:\/\/([a-z0-9]{3,24}\.blob\.core\.windows\.net(?:\/[a-z0-9-]+)?)/gi,
  },
  {
    provider: 'Google Cloud Storage',
    re: /https?:\/\/(storage\.googleapis\.com\/[a-z0-9._-]+|[a-z0-9._-]+\.storage\.googleapis\.com)/gi,
  },
  {
    provider: 'Firebase',
    re: /https?:\/\/([a-z0-9-]+\.(?:firebaseio\.com|firebaseapp\.com|web\.app))/gi,
  },
  {
    provider: 'Supabase',
    re: /https?:\/\/([a-z0-9-]+\.supabase\.co)/gi,
  },
  {
    provider: 'Cloudflare R2 / Workers',
    re: /https?:\/\/([a-z0-9.-]+\.(?:r2\.dev|workers\.dev))/gi,
  },
  {
    provider: 'DigitalOcean Spaces',
    re: /https?:\/\/([a-z0-9.-]+\.digitaloceanspaces\.com)/gi,
  },
];

function compareSemverMajorMinor(version: string, minMajor: number, minMinor: number): boolean {
  const m = version.match(/^(\d+)\.(\d+)/);
  if (!m) return false;
  const maj = Number(m[1]);
  const min = Number(m[2]);
  if (maj < minMajor) return true;
  if (maj === minMajor && min < minMinor) return true;
  return false;
}

export async function inspectCloudAndCms(params: {
  origin: string;
  pages: CrawledHtmlPage[];
  generator: string;
  signal?: AbortSignal;
}): Promise<ReconCloudAndCmsInfo> {
  const { origin, pages, generator, signal } = params;

  const cloudMap = new Map<string, { provider: string; resource: string; url: string; sourceUrl: string }>();
  const endpointMap = new Map<
    string,
    {
      label: string;
      category: 'API / Specyfikacja' | 'Well-Known' | 'Source Map' | 'CMS API';
      url: string;
      status: number | null;
      detail: string;
    }
  >();

  let cmsName = '';
  let cmsVersion = '';
  const wpThemes = new Set<string>();
  const wpPlugins = new Map<string, string>();
  const jsLibs = new Map<
    string,
    { name: string; version: string; sourceUrl: string; outdatedWarning?: string }
  >();

  // Detect CMS from meta generator first
  if (generator) {
    const wpGen = generator.match(/wordpress\s*([0-9.]+)?/i);
    const joomlaGen = generator.match(/joomla[!\s]*([0-9.]+)?/i);
    const drupalGen = generator.match(/drupal\s*([0-9.]+)?/i);
    const prestaGen = generator.match(/prestashop\s*([0-9.]+)?/i);
    if (wpGen) {
      cmsName = 'WordPress';
      cmsVersion = wpGen[1] || '';
    } else if (joomlaGen) {
      cmsName = 'Joomla';
      cmsVersion = joomlaGen[1] || '';
    } else if (drupalGen) {
      cmsName = 'Drupal';
      cmsVersion = drupalGen[1] || '';
    } else if (prestaGen) {
      cmsName = 'PrestaShop';
      cmsVersion = prestaGen[1] || '';
    }
  }

  for (const page of pages.slice(0, 25)) {
    const html = page.html || '';
    if (!html) continue;

    // Cloud storage / backend URLs
    for (const cp of CLOUD_PATTERNS) {
      const re = new RegExp(cp.re.source, 'gi');
      let m: RegExpExecArray | null;
      while ((m = re.exec(html)) !== null && cloudMap.size < 25) {
        const resource = m[1].toLowerCase().replace(/\/+$/, '');
        const key = `${cp.provider}|${resource}`;
        if (!cloudMap.has(key)) {
          cloudMap.set(key, {
            provider: cp.provider,
            resource,
            url: m[0],
            sourceUrl: page.url,
          });
        }
      }
    }

    // Source maps (.js.map)
    const mapRe = /(?:sourceMappingURL=|["'])([^"'\s<>]+\.js\.map(?:\?[^"'\s<>]*)?)/gi;
    let m: RegExpExecArray | null;
    while ((m = mapRe.exec(html)) !== null && endpointMap.size < 25) {
      try {
        const full = new URL(m[1], page.url).toString();
        if (!endpointMap.has(full)) {
          endpointMap.set(full, {
            label: 'JavaScript Source Map',
            category: 'Source Map',
            url: full,
            status: null,
            detail: 'Odniesienie do pliku mapy źródłowej (.js.map) w kodzie strony',
          });
        }
      } catch {
        // ignore invalid URL
      }
    }

    // WordPress themes & plugins
    const themeRe = /\/wp-content\/themes\/([a-z0-9_-]{2,60})\//gi;
    while ((m = themeRe.exec(html)) !== null) {
      if (!cmsName) cmsName = 'WordPress';
      wpThemes.add(m[1].toLowerCase());
    }

    const pluginRe = /\/wp-content\/plugins\/([a-z0-9_-]{2,70})\/[^"'\s<>]*?(?:[?&]ver=([0-9][0-9a-z.-]{0,16}))?/gi;
    while ((m = pluginRe.exec(html)) !== null) {
      if (!cmsName) cmsName = 'WordPress';
      const slug = m[1].toLowerCase();
      const ver = m[2] || '';
      if (!wpPlugins.has(slug) || (!wpPlugins.get(slug) && ver)) {
        wpPlugins.set(slug, ver);
      }
    }

    if (!cmsName) {
      if (/woocommerce/i.test(html)) cmsName = 'WooCommerce / WordPress';
      else if (/shoper\.pl|shoper_front/i.test(html)) cmsName = 'Shoper';
      else if (/cdn\.shopify\.com/i.test(html)) cmsName = 'Shopify';
      else if (/prestashop/i.test(html)) cmsName = 'PrestaShop';
    }

    // Frontend JS library version hints
    const libRegexes: Array<{
      name: string;
      re: RegExp;
      checkOutdated?: (v: string) => string | undefined;
    }> = [
      {
        name: 'jQuery',
        re: /jquery(?:[.-]|\/)([1-4]\.\d+(?:\.\d+)?)(?:\.min)?\.js|jquery\.min\.js\?ver=([1-4]\.\d+(?:\.\d+)?)/gi,
        checkOutdated: (v) =>
          compareSemverMajorMinor(v, 3, 5)
            ? `Starsza gałąź jQuery (${v}) — znane podatności XSS w wersjach < 3.5.0`
            : undefined,
      },
      {
        name: 'Bootstrap',
        re: /bootstrap(?:[.-]|\/)([2-5]\.\d+(?:\.\d+)?)(?:\.bundle)?(?:\.min)?\.(?:js|css)|bootstrap[^"']*\?ver=([2-5]\.\d+(?:\.\d+)?)/gi,
        checkOutdated: (v) =>
          compareSemverMajorMinor(v, 4, 6)
            ? `Starsza wersja Bootstrap (${v}) — zalecana aktualizacja do 5.x`
            : undefined,
      },
      {
        name: 'Angular',
        re: /ng-version=["']([0-9]+\.[0-9]+(?:\.[0-9]+)?)["']/gi,
        checkOutdated: (v) =>
          compareSemverMajorMinor(v, 16, 0) ? `Starsza gałąź Angular (${v}) — brak aktywnego wsparcia LTS` : undefined,
      },
      {
        name: 'React',
        re: /react(?:[.-]|\/)(1[6-9]\.\d+(?:\.\d+)?)/gi,
      },
      {
        name: 'Vue.js',
        re: /vue(?:[.-]|\/)([2-3]\.\d+(?:\.\d+)?)(?:\.min|\.global)?\.js/gi,
        checkOutdated: (v) =>
          v.startsWith('2.') ? `Vue 2 (${v}) osiągnęło koniec wsparcia (EOL)` : undefined,
      },
      {
        name: 'Lodash',
        re: /lodash(?:[.-]|\/)([3-4]\.\d+(?:\.\d+)?)/gi,
        checkOutdated: (v) =>
          compareSemverMajorMinor(v, 4, 17) ? `Starsza wersja Lodash (${v}) — znane błędy Prototype Pollution` : undefined,
      },
      {
        name: 'Moment.js',
        re: /moment(?:[.-]|\/)([1-2]\.\d+(?:\.\d+)?)/gi,
        checkOutdated: (v) => `Moment.js (${v}) jest w trybie konserwacji (legacy)`,
      },
    ];

    for (const lib of libRegexes) {
      let lm: RegExpExecArray | null;
      while ((lm = lib.re.exec(html)) !== null) {
        const version = lm[1] || lm[2] || '';
        if (!version) continue;
        if (!jsLibs.has(lib.name)) {
          jsLibs.set(lib.name, {
            name: lib.name,
            version,
            sourceUrl: page.url,
            outdatedWarning: lib.checkOutdated?.(version),
          });
        }
      }
    }
  }

  // Passive bounded probes for public well-known / API specs / wp-json
  const probeTargets: Array<{
    path: string;
    label: string;
    category: 'API / Specyfikacja' | 'Well-Known' | 'CMS API';
    validate: (status: number, ct: string, body: string) => string | null;
  }> = [
    {
      path: '/.well-known/nostr.json',
      label: 'Nostr NIP-05 (/.well-known/nostr.json)',
      category: 'Well-Known',
      validate: (status, _ct, body) => {
        if (status !== 200) return null;
        try {
          const j = JSON.parse(body) as { names?: Record<string, string> };
          if (j && typeof j.names === 'object') {
            const count = Object.keys(j.names).length;
            return `Zweryfikowane tożsamości Nostr: ${count}`;
          }
        } catch {
          return null;
        }
        return null;
      },
    },
    {
      path: '/.well-known/atproto-did',
      label: 'Bluesky / ATProto DID (/.well-known/atproto-did)',
      category: 'Well-Known',
      validate: (status, _ct, body) => {
        const trimmed = body.trim();
        if (status === 200 && /^did:[a-z0-9]+:[a-zA-Z0-9._:%-]+$/i.test(trimmed)) {
          return `Identyfikator DID: ${trimmed}`;
        }
        return null;
      },
    },
    {
      path: '/.well-known/apple-developer-merchantid-domain-association',
      label: 'Apple Pay Merchant Domain Association',
      category: 'Well-Known',
      validate: (status, _ct, body) => {
        if (status === 200 && body.trim().length > 80 && !/<html/i.test(body.slice(0, 200))) {
          return 'Domena zweryfikowana do obsługi płatności Apple Pay';
        }
        return null;
      },
    },
    {
      path: '/openapi.json',
      label: 'Specyfikacja OpenAPI (/openapi.json)',
      category: 'API / Specyfikacja',
      validate: (status, _ct, body) => {
        if (status !== 200) return null;
        try {
          const j = JSON.parse(body) as { openapi?: string; swagger?: string; info?: { title?: string } };
          if (j.openapi || j.swagger) {
            return `Publiczna specyfikacja OpenAPI ${j.openapi || j.swagger}${j.info?.title ? ` · ${j.info.title}` : ''}`;
          }
        } catch {
          return null;
        }
        return null;
      },
    },
    {
      path: '/swagger.json',
      label: 'Specyfikacja Swagger (/swagger.json)',
      category: 'API / Specyfikacja',
      validate: (status, _ct, body) => {
        if (status !== 200) return null;
        try {
          const j = JSON.parse(body) as { openapi?: string; swagger?: string; info?: { title?: string } };
          if (j.openapi || j.swagger) {
            return `Publiczna specyfikacja Swagger ${j.swagger || j.openapi}${j.info?.title ? ` · ${j.info.title}` : ''}`;
          }
        } catch {
          return null;
        }
        return null;
      },
    },
    {
      path: '/graphql',
      label: 'Endpoint GraphQL (/graphql)',
      category: 'API / Specyfikacja',
      validate: (status, ct, body) => {
        if (
          (status === 200 || status === 400 || status === 405) &&
          (ct.includes('json') || /graphql|must provide query string|query missing/i.test(body.slice(0, 400)))
        ) {
          return `Wykryto endpoint GraphQL (HTTP ${status})`;
        }
        return null;
      },
    },
    {
      path: '/wp-json/',
      label: 'WordPress REST API (/wp-json/)',
      category: 'CMS API',
      validate: (status, _ct, body) => {
        if (status !== 200) return null;
        try {
          const j = JSON.parse(body) as { name?: string; namespaces?: string[] };
          if (Array.isArray(j.namespaces)) {
            if (!cmsName) cmsName = 'WordPress';
            return `Aktywne WP REST API · przestrzenie: ${j.namespaces.slice(0, 5).join(', ')}`;
          }
        } catch {
          return null;
        }
        return null;
      },
    },
  ];

  if (origin && /^https?:\/\//i.test(origin)) {
    await Promise.allSettled(
      probeTargets.map(async (target) => {
        if (signal?.aborted) return;
        const fullUrl = `${origin}${target.path}`;
        try {
          const res = await safeBoundedFetch(fullUrl, {
            timeoutMs: 3800,
            maxBytes: 45_000,
            signal,
          });
          const bodyText = res.buffer.toString('utf8');
          const detail = target.validate(res.status, res.contentType, bodyText);
          if (detail) {
            endpointMap.set(fullUrl, {
              label: target.label,
              category: target.category,
              url: fullUrl,
              status: res.status,
              detail,
            });
          }
        } catch {
          // ignore unreachable probe
        }
      })
    );
  }

  return {
    cloudResources: Array.from(cloudMap.values()),
    exposedEndpoints: Array.from(endpointMap.values()),
    cmsProfile: {
      cmsName,
      cmsVersion,
      themes: Array.from(wpThemes).slice(0, 10),
      plugins: Array.from(wpPlugins.entries())
        .map(([slug, version]) => ({ slug, version }))
        .slice(0, 30),
    },
    jsLibraries: Array.from(jsLibs.values()),
  };
}

// ---------------------------------------------------------------------------
// 3. Office Document Metadata (DOCX/XLSX/PPTX via ZIP+zlib) & Image EXIF
// ---------------------------------------------------------------------------
function extractZipEntryText(zipBuffer: Buffer, targetFileName: string): string | null {
  // Scan ZIP End of Central Directory (EOCD) signature 0x06054b50 from end
  const maxSearch = Math.min(zipBuffer.length, 65_557);
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= zipBuffer.length - maxSearch; i -= 1) {
    if (i < 0) break;
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const cdCount = zipBuffer.readUInt16LE(eocdOffset + 10);
  let offset = zipBuffer.readUInt32LE(eocdOffset + 16);

  for (let idx = 0; idx < cdCount && offset + 46 <= zipBuffer.length; idx += 1) {
    if (zipBuffer.readUInt32LE(offset) !== 0x02014b50) break;
    const compressionMethod = zipBuffer.readUInt16LE(offset + 10);
    const compressedSize = zipBuffer.readUInt32LE(offset + 20);
    const nameLen = zipBuffer.readUInt16LE(offset + 28);
    const extraLen = zipBuffer.readUInt16LE(offset + 30);
    const commentLen = zipBuffer.readUInt16LE(offset + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(offset + 42);

    const name = zipBuffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    offset += 46 + nameLen + extraLen + commentLen;

    if (name.toLowerCase() !== targetFileName.toLowerCase()) continue;
    if (localHeaderOffset + 30 > zipBuffer.length) return null;
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;

    const lNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    if (dataStart + compressedSize > zipBuffer.length) return null;
    if (compressedSize > 512_000) return null;

    const slice = zipBuffer.subarray(dataStart, dataStart + compressedSize);
    if (compressionMethod === 0) {
      return slice.toString('utf8');
    }
    if (compressionMethod === 8) {
      try {
        return zlib.inflateRawSync(slice).toString('utf8');
      } catch {
        return null;
      }
    }
    return null;
  }
  return null;
}

function readXmlTag(xml: string, tagName: string): string {
  const re = new RegExp(`<(?:[a-z0-9_-]+:)?${tagName}[^>]*>([\\s\\S]*?)</(?:[a-z0-9_-]+:)?${tagName}>`, 'i');
  const m = xml.match(re);
  if (!m) return '';
  return m[1]
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

// Pure TypeScript JPEG APP1 EXIF parser (IFD0 + ExifIFD + GPS)
function parseJpegExif(buf: Buffer): Omit<ReconExifImageEntry, 'url' | 'fileName'> | null {
  if (buf.length < 16 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;

  let pos = 2;
  let exifStart = -1;
  while (pos + 4 < buf.length) {
    if (buf[pos] !== 0xff) break;
    const marker = buf[pos + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
    const segLen = buf.readUInt16BE(pos + 2);
    if (segLen < 2) break;
    if (marker === 0xe1 && pos + 10 < buf.length) {
      if (buf.subarray(pos + 4, pos + 10).toString('ascii') === 'Exif\0\0') {
        exifStart = pos + 10;
        break;
      }
    }
    pos += 2 + segLen;
  }
  if (exifStart < 0 || exifStart + 8 > buf.length) return null;

  const endian = buf.subarray(exifStart, exifStart + 2).toString('ascii');
  const le = endian === 'II';
  if (!le && endian !== 'MM') return null;

  const u16 = (off: number) => (le ? buf.readUInt16LE(off) : buf.readUInt16BE(off));
  const u32 = (off: number) => (le ? buf.readUInt32LE(off) : buf.readUInt32BE(off));
  if (u16(exifStart + 2) !== 42) return null;

  const readAscii = (valOffset: number, count: number): string => {
    if (count <= 0 || count > 256 || valOffset < 0 || valOffset + count > buf.length) return '';
    return buf
      .subarray(valOffset, valOffset + count)
      .toString('utf8')
      .replace(/\0+$/, '')
      .trim();
  };

  const readRational = (off: number): number => {
    if (off < 0 || off + 8 > buf.length) return 0;
    const num = u32(off);
    const den = u32(off + 4);
    return den > 0 ? num / den : 0;
  };

  let make = '';
  let model = '';
  let software = '';
  let dateTimeOriginal = '';
  let exifIfdPtr = 0;
  let gpsIfdPtr = 0;

  const parseIfd = (ifdRelOffset: number, kind: 'ifd0' | 'exif' | 'gps') => {
    const base = exifStart + ifdRelOffset;
    if (base + 2 > buf.length) return;
    const count = Math.min(80, u16(base));
    let gpsLatRef = 'N';
    let gpsLonRef = 'E';
    let gpsLatVals: number[] | null = null;
    let gpsLonVals: number[] | null = null;

    for (let i = 0; i < count; i += 1) {
      const entry = base + 2 + i * 12;
      if (entry + 12 > buf.length) break;
      const tag = u16(entry);
      const type = u16(entry + 2);
      const num = u32(entry + 4);
      const rawValOff = entry + 8;

      const getDataOff = (byteSize: number) =>
        byteSize <= 4 ? rawValOff : exifStart + u32(rawValOff);

      if (kind === 'ifd0') {
        if (tag === 0x010f && type === 2) make = readAscii(getDataOff(num), num);
        else if (tag === 0x0110 && type === 2) model = readAscii(getDataOff(num), num);
        else if (tag === 0x0131 && type === 2) software = readAscii(getDataOff(num), num);
        else if (tag === 0x0132 && type === 2 && !dateTimeOriginal)
          dateTimeOriginal = readAscii(getDataOff(num), num);
        else if (tag === 0x8769 && type === 4) exifIfdPtr = u32(rawValOff);
        else if (tag === 0x8825 && type === 4) gpsIfdPtr = u32(rawValOff);
      } else if (kind === 'exif') {
        if (tag === 0x9003 && type === 2) dateTimeOriginal = readAscii(getDataOff(num), num);
      } else if (kind === 'gps') {
        if (tag === 0x0001 && type === 2) gpsLatRef = readAscii(getDataOff(num), num) || 'N';
        else if (tag === 0x0003 && type === 2) gpsLonRef = readAscii(getDataOff(num), num) || 'E';
        else if (tag === 0x0002 && type === 5 && num === 3) {
          const off = getDataOff(24);
          gpsLatVals = [readRational(off), readRational(off + 8), readRational(off + 16)];
        } else if (tag === 0x0004 && type === 5 && num === 3) {
          const off = getDataOff(24);
          gpsLonVals = [readRational(off), readRational(off + 8), readRational(off + 16)];
        }
      }
    }

    if (kind === 'gps' && gpsLatVals && gpsLonVals) {
      let lat = gpsLatVals[0] + gpsLatVals[1] / 60 + gpsLatVals[2] / 3600;
      let lon = gpsLonVals[0] + gpsLonVals[1] / 60 + gpsLonVals[2] / 3600;
      if (gpsLatRef.toUpperCase() === 'S') lat = -lat;
      if (gpsLonRef.toUpperCase() === 'W') lon = -lon;
      if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
        gpsResult = {
          hasGps: true,
          gpsLat: Number(lat.toFixed(5)),
          gpsLon: Number(lon.toFixed(5)),
        };
      }
    }
  };

  let gpsResult: { hasGps: boolean; gpsLat?: number; gpsLon?: number } = { hasGps: false };

  const firstIfdOffset = u32(exifStart + 4);
  parseIfd(firstIfdOffset, 'ifd0');
  if (exifIfdPtr > 0) parseIfd(exifIfdPtr, 'exif');
  if (gpsIfdPtr > 0) parseIfd(gpsIfdPtr, 'gps');

  if (!make && !model && !software && !dateTimeOriginal && !gpsResult.hasGps) {
    return null;
  }

  return {
    make,
    model,
    software,
    dateTimeOriginal,
    ...gpsResult,
  };
}

export async function inspectOfficeAndExif(params: {
  pages: CrawledHtmlPage[];
  signal?: AbortSignal;
}): Promise<ReconOfficeAndExifInfo> {
  const { pages, signal } = params;
  const officeUrls = new Set<string>();
  const jpgUrls = new Set<string>();

  for (const page of pages.slice(0, 40)) {
    const html = page.html || '';
    if (!html) continue;

    // Office document links
    const docRe = /href=["']([^"']+\.(?:docx|xlsx|pptx)(?:\?[^"']*)?)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = docRe.exec(html)) !== null && officeUrls.size < 20) {
      try {
        const u = new URL(m[1], page.url).toString();
        if (/^https?:\/\//i.test(u)) officeUrls.add(u);
      } catch {
        // ignore
      }
    }

    // JPEG image URLs
    const imgRe = /(?:src|data-src|content)=["']([^"']+\.(?:jpe?g)(?:\?[^"']*)?)["']/gi;
    while ((m = imgRe.exec(html)) !== null && jpgUrls.size < 18) {
      try {
        const u = new URL(m[1], page.url).toString();
        if (/^https?:\/\//i.test(u) && !/avatar|icon|logo|thumb|150x150|32x32/i.test(u)) {
          jpgUrls.add(u);
        }
      } catch {
        // ignore
      }
    }
  }

  const officeDocs: ReconOfficeDocEntry[] = [];
  const exifImages: ReconExifImageEntry[] = [];

  const officeTargetList = Array.from(officeUrls).slice(0, 5);
  const jpgTargetList = Array.from(jpgUrls).slice(0, 6);

  await Promise.all([
    Promise.allSettled(
      officeTargetList.map(async (url) => {
        if (signal?.aborted) return;
        try {
          const res = await safeBoundedFetch(url, {
            timeoutMs: 6500,
            maxBytes: 2_000_000,
            signal,
          });
          if (res.status < 200 || res.status >= 300 || res.buffer.length < 64) return;
          const coreXml = extractZipEntryText(res.buffer, 'docProps/core.xml') || '';
          const appXml = extractZipEntryText(res.buffer, 'docProps/app.xml') || '';
          if (!coreXml && !appXml) return;

          const parsedUrl = new URL(url);
          const fileName = decodeURIComponent(parsedUrl.pathname.split('/').pop() || 'dokument');
          const ext = fileName.split('.').pop()?.toUpperCase();
          const format: 'DOCX' | 'XLSX' | 'PPTX' =
            ext === 'XLSX' ? 'XLSX' : ext === 'PPTX' ? 'PPTX' : 'DOCX';

          officeDocs.push({
            url,
            fileName,
            format,
            fileSizeBytes: res.buffer.length,
            title: readXmlTag(coreXml, 'title'),
            creator: readXmlTag(coreXml, 'creator'),
            lastModifiedBy: readXmlTag(coreXml, 'lastModifiedBy'),
            company: readXmlTag(appXml, 'Company'),
            application: readXmlTag(appXml, 'Application'),
            created: readXmlTag(coreXml, 'created').slice(0, 19).replace('T', ' '),
            modified: readXmlTag(coreXml, 'modified').slice(0, 19).replace('T', ' '),
          });
        } catch {
          // ignore broken/oversized file
        }
      })
    ),
    Promise.allSettled(
      jpgTargetList.map(async (url) => {
        if (signal?.aborted) return;
        try {
          const res = await safeBoundedFetch(url, {
            timeoutMs: 4500,
            maxBytes: 128_000,
            signal,
          });
          if (res.status < 200 || res.status >= 300) return;
          const exif = parseJpegExif(res.buffer);
          if (!exif) return;
          const fileName = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'zdjecie.jpg');
          exifImages.push({
            url,
            fileName,
            ...exif,
          });
        } catch {
          // ignore unreachable image
        }
      })
    ),
  ]);

  return {
    officeUrlsFound: officeUrls.size,
    officeDocs,
    imagesChecked: jpgTargetList.length,
    exifImages,
  };
}

// ---------------------------------------------------------------------------
// 4. Reverse OSINT (Shared SAN, Reverse IP, Wayback Historical Snapshot Diff)
// ---------------------------------------------------------------------------
function formatWaybackTs(ts: string): string {
  if (!/^\d{8,14}$/.test(ts)) return ts;
  return `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
}

function quickAnalyzeWaybackHtml(html: string): {
  title: string;
  cmsHint: string;
  phones: string[];
  nips: string[];
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]{1,160}?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

  let cmsHint = '';
  const low = html.toLowerCase();
  if (low.includes('/wp-content/') || low.includes('wordpress')) cmsHint = 'WordPress';
  else if (low.includes('joomla')) cmsHint = 'Joomla';
  else if (low.includes('prestashop')) cmsHint = 'PrestaShop';
  else if (low.includes('drupal')) cmsHint = 'Drupal';
  else if (low.includes('shopify')) cmsHint = 'Shopify';
  else if (low.includes('shoper')) cmsHint = 'Shoper';
  else if (low.includes('__next_data__')) cmsHint = 'Next.js';
  else if (low.includes('wixstatic.com')) cmsHint = 'Wix';

  const clean = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  const nipSet = new Set<string>();
  const nipRe = /\bNIP[\s.:#-]{1,5}(?:PL[\s-]?)?(\d{3}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}|\d{3}[\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{3}|\d{10})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = nipRe.exec(clean)) !== null && nipSet.size < 3) {
    const d = m[1].replace(/\D/g, '');
    if (d.length === 10) nipSet.add(d);
  }

  const phoneSet = new Set<string>();
  const telRe = /(?:\+48[\s-]?)?(?:\(\d{2}\)\s*|\d{2}[\s-])\d{3}[\s-]\d{2}[\s-]\d{2}|(?:\+48[\s-]?)?[4-8]\d{2}[\s-]\d{3}[\s-]\d{3}/g;
  while ((m = telRe.exec(clean)) !== null && phoneSet.size < 4) {
    const candidate = m[0].replace(/\s+/g, ' ').trim();
    if (candidate.length >= 9) phoneSet.add(candidate);
  }

  return {
    title,
    cmsHint,
    phones: Array.from(phoneSet),
    nips: Array.from(nipSet),
  };
}

export async function inspectReverseOsint(params: {
  apexDomain: string;
  hostname: string;
  primaryIp: string;
  tlsInfo: ReconTlsInfo;
  wayback: ReconWaybackInfo;
  signal?: AbortSignal;
}): Promise<ReconReverseOsintInfo> {
  const { apexDomain, hostname, primaryIp, tlsInfo, wayback, signal } = params;

  // 1. Shared SAN domains (other apex domains on the same SSL cert)
  const sanSharedSet = new Set<string>();
  for (const san of tlsInfo.san || []) {
    const cleaned = san.replace(/^\*\./, '').trim().toLowerCase();
    if (!cleaned || !cleaned.includes('.')) continue;
    const sanApex = deriveApexDomain(cleaned);
    if (sanApex && sanApex !== apexDomain && cleaned !== hostname) {
      sanSharedSet.add(sanApex);
    }
  }

  // 2. Reverse IP via free HackerTarget API
  const reverseIp: ReconReverseOsintInfo['reverseIp'] = {
    ip: primaryIp,
    domains: [],
    totalCount: 0,
    source: 'HackerTarget (Reverse IP)',
  };

  const reverseIpPromise = (async () => {
    if (!primaryIp || !net.isIPv4(primaryIp)) return;
    try {
      const res = await safeBoundedFetch(
        `https://api.hackertarget.com/reverseiplookup/?q=${encodeURIComponent(primaryIp)}`,
        { timeoutMs: 5000, maxBytes: 120_000, signal }
      );
      if (res.status === 200) {
        const body = res.buffer.toString('utf8').trim();
        if (/API count exceeded/i.test(body)) {
          reverseIp.note = 'Osiągnięto chwilowy dzienny limit bezkluczowego API HackerTarget dla tego IP.';
          return;
        }
        if (/No DNS A records found|error check your search/i.test(body)) {
          return;
        }
        const lines: string[] = body
          .split(/\r?\n/)
          .map((l: string) => l.trim().toLowerCase())
          .filter(
            (l: string) => /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(l) && l !== hostname && l !== apexDomain
          );
        const unique: string[] = Array.from(new Set(lines));
        reverseIp.totalCount = unique.length;
        reverseIp.domains = unique.slice(0, 40);
      }
    } catch {
      reverseIp.note = 'Usługa Reverse IP nie odpowiedziała w wyznaczonym czasie.';
    }
  })();

  // 3. Wayback Historical Snapshot Diff (oldest + mid/recent snapshots)
  const waybackTimeline: ReconWaybackSnapshotDiff[] = [];
  const waybackDiffPromise = (async () => {
    const timestamps = new Set<string>();
    const extractTs = (url: string): string | null => {
      const m = /\/web\/(\d{14})\//.exec(url || '');
      return m ? m[1] : null;
    };
    const firstTs = extractTs(wayback.firstSnapshotUrl);
    const latestTs = extractTs(wayback.latestSnapshotUrl);
    if (firstTs) timestamps.add(firstTs);
    if (latestTs && latestTs !== firstTs) {
      timestamps.add(latestTs);
    }

    // If Wayback wasn't enabled or only 1 snapshot, try quick CDX for 2–3 spread snapshots
    if (timestamps.size < 2 && apexDomain && !net.isIP(apexDomain)) {
      try {
        const cdxRes = await safeBoundedFetch(
          `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(apexDomain)}&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&collapse=timestamp:4&limit=8`,
          { timeoutMs: 5500, maxBytes: 40_000, signal }
        );
        if (cdxRes.status === 200) {
          const rows = JSON.parse(cdxRes.buffer.toString('utf8')) as string[][];
          const validRows = rows.slice(1).filter((r) => r && /^\d{14}$/.test(r[0]));
          if (validRows.length > 0) {
            timestamps.add(validRows[0][0]);
            if (validRows.length >= 3) {
              timestamps.add(validRows[Math.floor(validRows.length / 2)][0]);
            }
            timestamps.add(validRows[validRows.length - 1][0]);
          }
        }
      } catch {
        // ignore CDX failure
      }
    }

    const picked = Array.from(timestamps).sort().slice(0, 3);
    await Promise.allSettled(
      picked.map(async (ts) => {
        if (signal?.aborted) return;
        const archiveUrl = `https://web.archive.org/web/${ts}/https://${apexDomain}/`;
        const rawUrl = `https://web.archive.org/web/${ts}id_/https://${apexDomain}/`;
        try {
          const res = await safeBoundedFetch(rawUrl, {
            timeoutMs: 6000,
            maxBytes: 150_000,
            signal,
          });
          if (res.status >= 200 && res.status < 300) {
            const html = res.buffer.toString('utf8');
            const parsed = quickAnalyzeWaybackHtml(html);
            waybackTimeline.push({
              timestamp: ts,
              dateFormatted: formatWaybackTs(ts),
              archiveUrl,
              ...parsed,
            });
          }
        } catch {
          // ignore snapshot fetch timeout
        }
      })
    );

    waybackTimeline.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  })();

  await Promise.all([reverseIpPromise, waybackDiffPromise]);

  return {
    sanSharedDomains: Array.from(sanSharedSet).slice(0, 40),
    reverseIp,
    waybackTimeline,
  };
}
