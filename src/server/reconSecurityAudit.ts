import dns from 'node:dns/promises';
import https from 'node:https';
import { parse as parseHtml } from 'node-html-parser';
import type {
  DomainReconResult,
  ReconBrokenLinkEntry,
  ReconDnsPropagationResolver,
  ReconDnsSrvRecord,
  ReconDnsTlsaRecord,
  ReconExposureAndSecretsInfo,
  ReconExposureFinding,
  ReconExtendedDnsInfo,
  ReconLinksAndHygieneInfo,
  ReconMixedContentEntry,
  ReconRedirectChainEntry,
  ReconRemediationSnippet,
  ReconScorecardFinding,
  ReconSecretLeakFinding,
  ReconSecurityScorecardInfo,
} from '../types.ts';
import { assertPublicHost, safeBoundedFetch } from './safeFetch.ts';

const NEUTRAL_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// =============================================================================
// #3 — EXPOSURE & CLIENT-SIDE SECRET HYGIENE AUDIT (STRICTLY DEFENSIVE)
// =============================================================================

interface HygienePathSpec {
  path: string;
  category: ReconExposureFinding['category'];
  severity: ReconExposureFinding['severity'];
  maxBytes: number;
  verify: (buf: Buffer, contentType: string) => { matched: boolean; detail: string };
  recommendation: string;
}

function looksLikeHtml(text: string, contentType: string): boolean {
  const ct = contentType.toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml')) return true;
  const trimmed = text.trimStart().slice(0, 200).toLowerCase();
  return trimmed.startsWith('<!doctype') || trimmed.startsWith('<html') || trimmed.startsWith('<head');
}

const HYGIENE_PATH_SPECS: HygienePathSpec[] = [
  {
    path: '/.env',
    category: 'Plik konfiguracyjny',
    severity: 'critical',
    maxBytes: 32 * 1024,
    verify: (buf, ct) => {
      const txt = buf.toString('utf8');
      if (looksLikeHtml(txt, ct)) return { matched: false, detail: '' };
      const envLines = txt
        .split(/\r?\n/)
        .filter((l) => /^\s*[A-Z][A-Z0-9_]{2,40}\s*=\s*.+/.test(l));
      if (envLines.length >= 2) {
        return {
          matched: true,
          detail: `Wykryto jawny plik środowiskowy (.env) zawierający ok. ${envLines.length} zmiennych konfiguracyjnych.`,
        };
      }
      return { matched: false, detail: '' };
    },
    recommendation:
      'Natychmiast zablokuj dostęp do plików zaczynających się od kropki (location ~ /\\. { deny all; }), usuń plik z katalogu publicznego i zrotuj wszystkie klucze/hasła w nim zawarte.',
  },
  {
    path: '/.git/HEAD',
    category: 'Repozytorium / Metadane',
    severity: 'critical',
    maxBytes: 4 * 1024,
    verify: (buf, ct) => {
      const txt = buf.toString('utf8').trim();
      if (looksLikeHtml(txt, ct)) return { matched: false, detail: '' };
      if (/^ref:\s+refs\/heads\/[a-zA-Z0-9._/-]+$/m.test(txt) || /^[0-9a-f]{40}$/i.test(txt)) {
        return {
          matched: true,
          detail: 'Publicznie dostępny katalog repozytorium .git (odczytany nagłówek HEAD).',
        };
      }
      return { matched: false, detail: '' };
    },
    recommendation:
      'Zablokuj katalog /.git na serwerze WWW (Nginx: location ~ /\\.git { deny all; return 404; }) i usuń katalog .git z publicznego katalogu wdrożeniowego.',
  },
  {
    path: '/phpinfo.php',
    category: 'Diagnostyka / Listing',
    severity: 'high',
    maxBytes: 64 * 1024,
    verify: (buf) => {
      const txt = buf.toString('utf8');
      if (/PHP Version/i.test(txt) && /phpinfo\(\)|System<\/td>|Configuration File/i.test(txt)) {
        return {
          matched: true,
          detail: 'Publicznie wystawiony skrypt phpinfo() ujawniający konfigurację serwera i zmienne środowiska.',
        };
      }
      return { matched: false, detail: '' };
    },
    recommendation: 'Usuń plik diagnostyczny phpinfo.php ze środowiska produkcyjnego.',
  },
  {
    path: '/.DS_Store',
    category: 'Repozytorium / Metadane',
    severity: 'medium',
    maxBytes: 16 * 1024,
    verify: (buf) => {
      if (buf.length >= 8 && buf[0] === 0 && buf[1] === 0 && buf[2] === 0 && buf[3] === 1 && buf.subarray(4, 8).toString('ascii') === 'Bud1') {
        return {
          matched: true,
          detail: 'Wykryto binarny plik macOS .DS_Store ujawniający nazwy plików i katalogów w folderze.',
        };
      }
      return { matched: false, detail: '' };
    },
    recommendation: 'Usuń pliki .DS_Store z serwera i dodaj je do .gitignore oraz reguł blokujących pliki z kropką.',
  },
  {
    path: '/server-status',
    category: 'Diagnostyka / Listing',
    severity: 'high',
    maxBytes: 32 * 1024,
    verify: (buf) => {
      const txt = buf.toString('utf8');
      if (/Apache Server Status for/i.test(txt) && /Server Version:|Server uptime:/i.test(txt)) {
        return {
          matched: true,
          detail: 'Publicznie dostępny panel Apache mod_status (server-status) ujawniający bieżące żądania.',
        };
      }
      return { matched: false, detail: '' };
    },
    recommendation: 'Ogranicz dostęp do /server-status wyłącznie do 127.0.0.1 / sieci lokalnej (Require local).',
  },
  {
    path: '/wp-config.php.bak',
    category: 'Kopia zapasowa',
    severity: 'critical',
    maxBytes: 32 * 1024,
    verify: (buf, ct) => {
      const txt = buf.toString('utf8');
      if (looksLikeHtml(txt, ct)) return { matched: false, detail: '' };
      if (/DB_NAME|DB_USER|DB_PASSWORD|table_prefix/i.test(txt)) {
        return {
          matched: true,
          detail: 'Publicznie dostępna kopia zapasowa pliku konfiguracyjnego WordPress (wp-config.php.bak).',
        };
      }
      return { matched: false, detail: '' };
    },
    recommendation: 'Natychmiast usuń plik .bak z serwera, zablokuj pobieranie plików .bak/.old/.sql i zmień hasła do bazy danych.',
  },
  {
    path: '/backup.zip',
    category: 'Kopia zapasowa',
    severity: 'critical',
    maxBytes: 4 * 1024,
    verify: (buf, ct) => {
      const isZipMagic = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
      if (isZipMagic || /application\/zip/i.test(ct)) {
        return {
          matched: true,
          detail: 'Publicznie dostępne archiwum kopii zapasowej (/backup.zip).',
        };
      }
      return { matched: false, detail: '' };
    },
    recommendation: 'Przenieś kopie zapasowe poza katalog publiczny (public_html/www) i ogranicz dostęp hasłem/kluczem.',
  },
  {
    path: '/.htaccess',
    category: 'Plik konfiguracyjny',
    severity: 'medium',
    maxBytes: 16 * 1024,
    verify: (buf, ct) => {
      const txt = buf.toString('utf8');
      if (looksLikeHtml(txt, ct)) return { matched: false, detail: '' };
      if (/\b(RewriteEngine|RewriteRule|AuthUserFile|Deny from|Require all)\b/i.test(txt)) {
        return {
          matched: true,
          detail: 'Publicznie odczytywalny plik .htaccess ujawniający reguły routingu i zabezpieczeń serwera.',
        };
      }
      return { matched: false, detail: '' };
    },
    recommendation: 'Skonfiguruj serwer WWW tak, aby blokował bezpośredni odczyt plików .htaccess i .htpasswd.',
  },
];

function maskSecret(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (clean.length <= 8) return `${clean.slice(0, 2)}****`;
  if (clean.length <= 16) return `${clean.slice(0, 4)}****${clean.slice(-2)}`;
  return `${clean.slice(0, 6)}...****...${clean.slice(-4)}`;
}

interface SecretPattern {
  type: string;
  severity: ReconSecretLeakFinding['severity'];
  regex: RegExp;
  recommendation: string;
}

const SECRET_PATTERNS: SecretPattern[] = [
  {
    type: 'Klucz dostępu AWS (AKIA)',
    severity: 'critical',
    regex: /\b(AKIA[0-9A-Z]{16})\b/g,
    recommendation: 'Natychmiast unieważnij klucz w AWS IAM, usuń go z kodu klienckiego i przenieś wywołania na backend.',
  },
  {
    type: 'Klucz prywatny PEM / SSH',
    severity: 'critical',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g,
    recommendation: 'Natychmiast wycofaj i wygeneruj ponownie klucz prywatny — nigdy nie umieszczaj go w zasobach WWW.',
  },
  {
    type: 'Sekretny klucz Stripe (live)',
    severity: 'critical',
    regex: /\b((?:sk|rk)_live_[0-9a-zA-Z]{20,})\b/g,
    recommendation: 'Zrotuj klucz w panelu Stripe; w przeglądarce używaj wyłącznie klucza publicznego pk_*.',
  },
  {
    type: 'Token dostępu GitHub (PAT)',
    severity: 'critical',
    regex: /\b(gh[pousr]_[A-Za-z0-9_]{30,}|github_pat_[A-Za-z0-9_]{22,})\b/g,
    recommendation: 'Odwołaj token w ustawieniach konta GitHub i usuń go z publicznego kodu JS/HTML.',
  },
  {
    type: 'Token / Webhook Slack',
    severity: 'high',
    regex: /\b(xox[baprs]-[0-9A-Za-z-]{16,}|https:\/\/hooks\.slack\.com\/services\/T[A-Z0-9]{6,}\/B[A-Z0-9]{6,}\/[A-Za-z0-9]{16,})\b/g,
    recommendation: 'Zrotuj token/webhook Slack i przesyłaj powiadomienia wyłącznie po stronie serwera.',
  },
  {
    type: 'Webhook Discord',
    severity: 'high',
    regex: /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d{16,22}\/[A-Za-z0-9_-]{40,}/g,
    recommendation: 'Usuń adres webhooka z kodu frontendowego i wygeneruj nowy adres w ustawieniach kanału Discord.',
  },
  {
    type: 'Klucz Google API (AIza)',
    severity: 'medium',
    regex: /\b(AIza[0-9A-Za-z_-]{35})\b/g,
    recommendation: 'Sprawdź w Google Cloud Console, czy klucz posiada ścisłe ograniczenia domeny (HTTP Referrer) i dozwolonych usług (np. wyłącznie Maps JS).',
  },
  {
    type: 'Zaszyty token JWT w kodzie',
    severity: 'medium',
    regex: /['"`](eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,})['"`]/g,
    recommendation: 'Upewnij się, że token JWT nie jest statycznym tokenem administracyjnym lub prywatnym kluczem sesji zaszytym w bundlu.',
  },
];

export async function inspectExposureAndSecrets(
  origin: string,
  hostname: string,
  htmlPages: Array<{ url: string; html: string }>,
  signal?: AbortSignal
): Promise<ReconExposureAndSecretsInfo> {
  const exposedFiles: ReconExposureFinding[] = [];
  const directoryListings: Array<{ url: string; title: string }> = [];
  const secretFindings: ReconSecretLeakFinding[] = [];
  const sensitiveComments: Array<{ sourceUrl: string; snippet: string }> = [];

  // 1. Check already-fetched HTML pages for Directory Listing & sensitive comments & secrets
  const seenSecrets = new Set<string>();
  const seenComments = new Set<string>();
  const scriptUrls = new Set<string>();

  const scanTextForSecrets = (text: string, sourceUrl: string) => {
    const sample = text.length > 300_000 ? text.slice(0, 300_000) : text;
    for (const pat of SECRET_PATTERNS) {
      pat.regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      let count = 0;
      while ((match = pat.regex.exec(sample)) !== null && count < 2) {
        const rawVal = match[1] || match[0];
        // Ignore obvious example placeholders
        if (/example|placeholder|your_|test_key|xxxx|1234567890/i.test(rawVal)) continue;
        const masked = maskSecret(rawVal);
        const key = `${pat.type}|${masked}`;
        if (seenSecrets.has(key)) continue;
        seenSecrets.add(key);
        secretFindings.push({
          type: pat.type,
          severity: pat.severity,
          sourceUrl,
          maskedPreview: masked,
          recommendation: pat.recommendation,
        });
        count += 1;
        if (secretFindings.length >= 20) return;
      }
    }
  };

  for (const page of htmlPages.slice(0, 15)) {
    const titleMatch = page.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
    if (/^Index of \//i.test(title) || /<h1>\s*Index of \//i.test(page.html)) {
      directoryListings.push({ url: page.url, title: title || 'Index of /' });
    }

    scanTextForSecrets(page.html, page.url);

    // Inspect HTML comments for accidental credentials/debug notes
    const commentRegex = /<!--([\s\S]*?)-->/g;
    let cm: RegExpExecArray | null;
    while ((cm = commentRegex.exec(page.html)) !== null && sensitiveComments.length < 10) {
      const body = cm[1].replace(/\s+/g, ' ').trim();
      if (body.length < 8 || body.length > 400) continue;
      if (
        /\b(password|passwd|hasło|haslo|secret|api[_-]?key|token|private[_-]?key|todo:\s*remove|fixme|db_pass|admin\s+login)\b/i.test(
          body
        ) &&
        !/google|cookie|wp-content|yoast|elementor|bootstrap|cloudflare/i.test(body)
      ) {
        const redacted = body.replace(/([:=]\s*['"]?)([^\s'",;]{4,})/g, (_m, p1, p2) => `${p1}${maskSecret(p2)}`);
        const snippet = redacted.slice(0, 140);
        if (!seenComments.has(snippet)) {
          seenComments.add(snippet);
          sensitiveComments.push({ sourceUrl: page.url, snippet });
        }
      }
    }

    // Collect first-party JS script URLs from homepage / initial pages
    if (scriptUrls.size < 6) {
      try {
        const root = parseHtml(page.html);
        for (const el of root.querySelectorAll('script[src]')) {
          const src = el.getAttribute('src')?.trim();
          if (!src) continue;
          try {
            const abs = new URL(src, page.url);
            if (
              (abs.protocol === 'http:' || abs.protocol === 'https:') &&
              (abs.hostname === hostname || abs.hostname.endsWith(`.${hostname}`)) &&
              /\.m?js(\?|$)/i.test(abs.pathname) &&
              !/jquery|bootstrap|gtag|analytics|polyfill|chunk-vendors/i.test(abs.pathname)
            ) {
              scriptUrls.add(abs.toString());
              if (scriptUrls.size >= 6) break;
            }
          } catch {
            // ignore bad URL
          }
        }
      } catch {
        // ignore HTML parse errors
      }
    }
  }

  // 2. Bounded passive hygiene path probes (with strict content verification against soft-404s)
  let pathsChecked = 0;
  if (!signal?.aborted) {
    const probes = HYGIENE_PATH_SPECS.map(async (spec) => {
      if (signal?.aborted) return;
      const targetUrl = `${origin}${spec.path}`;
      pathsChecked += 1;
      try {
        const res = await safeBoundedFetch(targetUrl, {
          maxBytes: spec.maxBytes,
          timeoutMs: 4500,
          signal,
        });
        if (!res || res.status < 200 || res.status >= 300) return;
        const verified = spec.verify(res.buffer, res.contentType);
        if (verified.matched) {
          exposedFiles.push({
            path: spec.path,
            url: res.finalUrl || targetUrl,
            category: spec.category,
            severity: spec.severity,
            statusCode: res.status,
            detail: verified.detail,
            recommendation: spec.recommendation,
          });
        }
      } catch {
        // ignore unreachable paths
      }
    });
    await Promise.all(probes);
  }

  // 3. Scan up to 6 first-party JS files passively for leaked keys/tokens
  let scriptsScanned = 0;
  if (!signal?.aborted && scriptUrls.size > 0) {
    const jsTasks = Array.from(scriptUrls)
      .slice(0, 6)
      .map(async (jsUrl) => {
        if (signal?.aborted) return;
        try {
          const res = await safeBoundedFetch(jsUrl, {
            maxBytes: 220 * 1024,
            timeoutMs: 4500,
            signal,
          });
          if (!res || res.status < 200 || res.status >= 300) return;
          scriptsScanned += 1;
          scanTextForSecrets(res.buffer.toString('utf8'), jsUrl);
        } catch {
          // ignore
        }
      });
    await Promise.all(jsTasks);
  }

  const severityRank: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  exposedFiles.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
  secretFindings.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  return {
    pathsChecked,
    exposedFiles,
    directoryListings,
    scriptsScanned,
    secretFindings,
    sensitiveComments,
    note:
      exposedFiles.length === 0 &&
      directoryListings.length === 0 &&
      secretFindings.length === 0 &&
      sensitiveComments.length === 0
        ? 'Nie wykryto publicznie wystawionych plików konfiguracyjnych ani oczywistych wycieków sekretów w sprawdzonych zasobach.'
        : undefined,
  };
}

// =============================================================================
// #5 — EXTENDED DNS AUDIT (DoH PROPAGATION, SRV, DANE/TLSA, IPv6 READINESS)
// =============================================================================

interface DohAnswer {
  type?: number;
  data?: string;
}
interface DohResponse {
  Status?: number;
  Answer?: DohAnswer[];
}

const DNS_TYPE_CODES: Record<'A' | 'AAAA' | 'MX' | 'NS' | 'TLSA', number> = {
  A: 1,
  NS: 2,
  MX: 15,
  AAAA: 28,
  TLSA: 52,
};

async function queryDohRecord(
  endpoint: string,
  domain: string,
  type: 'A' | 'AAAA' | 'MX' | 'NS' | 'TLSA',
  signal?: AbortSignal
): Promise<string[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4500);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const url = `${endpoint}?name=${encodeURIComponent(domain)}&type=${type}`;
    const res = await fetch(url, {
      method: 'GET',
      signal: ctrl.signal,
      headers: {
        Accept: 'application/dns-json',
        'User-Agent': NEUTRAL_UA,
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as DohResponse;
    if (!Array.isArray(data.Answer)) return [];
    const expectedCode = DNS_TYPE_CODES[type];
    return Array.from(
      new Set(
        data.Answer.filter((a) => a.type === expectedCode && typeof a.data === 'string')
          .map((a) => {
            let val = (a.data || '').trim().toLowerCase().replace(/\.$/, '');
            if (type === 'MX') {
              // Strip leading priority for clean cross-resolver comparison
              val = val.replace(/^\d+\s+/, '').replace(/\.$/, '');
            }
            return val;
          })
          .filter(Boolean)
      )
    ).sort();
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function probeHttpsOverIpv6(
  hostname: string,
  ipv6Address: string,
  signal?: AbortSignal
): Promise<{ reachable: boolean; statusCode: number | null }> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ reachable: false, statusCode: null });
      return;
    }
    let settled = false;
    const done = (reachable: boolean, statusCode: number | null) => {
      if (settled) return;
      settled = true;
      resolve({ reachable, statusCode });
    };

    try {
      const req = https.request(
        {
          host: ipv6Address,
          port: 443,
          family: 6,
          servername: hostname,
          method: 'HEAD',
          path: '/',
          timeout: 3500,
          rejectUnauthorized: false,
          headers: {
            Host: hostname,
            'User-Agent': NEUTRAL_UA,
          },
        },
        (res) => {
          res.resume();
          done(true, res.statusCode ?? null);
        }
      );

      req.on('timeout', () => {
        req.destroy();
        done(false, null);
      });
      req.on('error', () => {
        done(false, null);
      });
      if (signal) {
        signal.addEventListener(
          'abort',
          () => {
            req.destroy();
            done(false, null);
          },
          { once: true }
        );
      }
      req.end();
    } catch {
      done(false, null);
    }
  });
}

const COMMON_SRV_SERVICES = [
  '_autodiscover._tcp',
  '_sip._tcp',
  '_sips._tcp',
  '_xmpp-client._tcp',
  '_xmpp-server._tcp',
  '_imaps._tcp',
  '_submission._tcp',
  '_caldavs._tcp',
  '_carddavs._tcp',
];

export async function inspectExtendedDns(
  hostname: string,
  apexDomain: string,
  primaryMxHost: string | null,
  signal?: AbortSignal
): Promise<ReconExtendedDnsInfo> {
  const resolverSpecs = [
    { resolver: '1.1.1.1', provider: 'Cloudflare', endpoint: 'https://cloudflare-dns.com/dns-query' },
    { resolver: '8.8.8.8', provider: 'Google', endpoint: 'https://dns.google/resolve' },
    { resolver: '9.9.9.9', provider: 'Quad9', endpoint: 'https://dns.quad9.net:5053/dns-query' },
  ];

  // 1. DoH propagation comparison across 3 resolvers
  const resolverPromise = Promise.all(
    resolverSpecs.map(async (spec): Promise<ReconDnsPropagationResolver> => {
      const started = Date.now();
      try {
        const [a, aaaa, mx, ns] = await Promise.all([
          queryDohRecord(spec.endpoint, hostname, 'A', signal),
          queryDohRecord(spec.endpoint, hostname, 'AAAA', signal),
          queryDohRecord(spec.endpoint, apexDomain, 'MX', signal),
          queryDohRecord(spec.endpoint, apexDomain, 'NS', signal),
        ]);
        const anyFound = a.length > 0 || aaaa.length > 0 || mx.length > 0 || ns.length > 0;
        return {
          resolver: spec.resolver,
          provider: spec.provider,
          ok: anyFound,
          latencyMs: Date.now() - started,
          records: { A: a, AAAA: aaaa, MX: mx, NS: ns },
          error: anyFound ? undefined : 'Brak odpowiedzi lub timeout DoH',
        };
      } catch {
        return {
          resolver: spec.resolver,
          provider: spec.provider,
          ok: false,
          latencyMs: Date.now() - started,
          records: { A: [], AAAA: [], MX: [], NS: [] },
          error: 'Błąd połączenia DoH',
        };
      }
    })
  );

  // 2. SRV service discovery
  const srvPromise = Promise.all(
    COMMON_SRV_SERVICES.map(async (svc): Promise<ReconDnsSrvRecord[]> => {
      if (signal?.aborted) return [];
      try {
        const records = await dns.resolveSrv(`${svc}.${apexDomain}`);
        return records.slice(0, 4).map((r) => ({
          service: svc,
          target: r.name.replace(/\.$/, ''),
          port: r.port,
          priority: r.priority,
          weight: r.weight,
        }));
      } catch {
        return [];
      }
    })
  );

  // 3. DANE / TLSA lookup via Cloudflare DoH
  const tlsaHosts: Array<{ queryHost: string; displayHost: string; protocol: string }> = [
    { queryHost: `_443._tcp.${hostname}`, displayHost: hostname, protocol: 'HTTPS (443/TCP)' },
  ];
  if (primaryMxHost) {
    tlsaHosts.push({
      queryHost: `_25._tcp.${primaryMxHost}`,
      displayHost: primaryMxHost,
      protocol: 'SMTP (25/TCP)',
    });
  }
  const tlsaPromise = Promise.all(
    tlsaHosts.map(async (item): Promise<ReconDnsTlsaRecord | null> => {
      const recs = await queryDohRecord('https://cloudflare-dns.com/dns-query', item.queryHost, 'TLSA', signal);
      if (recs.length === 0) return null;
      return {
        host: item.displayHost,
        protocol: item.protocol,
        records: recs.slice(0, 4),
      };
    })
  );

  // 4. Direct IPv6 AAAA checks
  const aaaaHostPromise = dns.resolve6(hostname).catch(() => [] as string[]);
  const aaaaApexPromise =
    apexDomain !== hostname ? dns.resolve6(apexDomain).catch(() => [] as string[]) : aaaaHostPromise;

  const [resolvers, srvNested, tlsaRaw, aaaaHost, aaaaApex] = await Promise.all([
    resolverPromise,
    srvPromise,
    tlsaPromise,
    aaaaHostPromise,
    aaaaApexPromise,
  ]);

  const srvRecords = srvNested.flat();
  const tlsaRecords = tlsaRaw.filter((x): x is ReconDnsTlsaRecord => x !== null);

  // Compare propagation consistency among working resolvers
  const okResolvers = resolvers.filter((r) => r.ok);
  const mismatchedTypes: Array<'A' | 'AAAA' | 'MX' | 'NS'> = [];
  if (okResolvers.length >= 2) {
    const types: Array<'A' | 'AAAA' | 'MX' | 'NS'> = ['A', 'AAAA', 'MX', 'NS'];
    for (const t of types) {
      const sets = okResolvers.map((r) => r.records[t].join(','));
      const uniqueSets = new Set(sets);
      // Note: CDN/GeoDNS (like Cloudflare/Akamai/Google) may return different A/AAAA anycast IPs per resolver;
      // flag mismatch only when one resolver returns empty while another returns records, OR for MX/NS differences
      if (uniqueSets.size > 1) {
        const hasEmptyAndNonEmpty = sets.some((s) => s === '') && sets.some((s) => s !== '');
        if (t === 'MX' || t === 'NS' || hasEmptyAndNonEmpty) {
          mismatchedTypes.push(t);
        }
      }
    }
  }

  // Test HTTPS over IPv6 if AAAA is present
  let httpOverIpv6Reachable: boolean | null = null;
  let httpOverIpv6Status: number | null = null;
  let ipv6Note: string | undefined;

  if (aaaaHost.length > 0 && !signal?.aborted) {
    try {
      await assertPublicHost(new URL(`https://${hostname}/`));
      const probe = await probeHttpsOverIpv6(hostname, aaaaHost[0], signal);
      httpOverIpv6Reachable = probe.reachable;
      httpOverIpv6Status = probe.statusCode;
      if (!probe.reachable) {
        ipv6Note =
          'Rekord AAAA istnieje, lecz z tego serwera nie udało się nawiązać połączenia HTTPS po IPv6 (może to wynikać z braku routingu IPv6 po stronie hosta uruchamiającego lub konfiguracji serwera docelowego).';
      }
    } catch {
      httpOverIpv6Reachable = null;
    }
  } else if (aaaaHost.length === 0) {
    ipv6Note = 'Domena nie publikuje rekordów AAAA — ruch WWW odbywa się wyłącznie po IPv4.';
  }

  return {
    propagation: {
      consistent: mismatchedTypes.length === 0,
      mismatchedTypes,
      resolvers,
    },
    srvRecords,
    tlsaRecords,
    ipv6: {
      hasAaaaHost: aaaaHost.length > 0,
      hasAaaaApex: aaaaApex.length > 0,
      aaaaHost: aaaaHost.slice(0, 6),
      aaaaApex: aaaaApex.slice(0, 6),
      httpOverIpv6Reachable,
      httpOverIpv6Status,
      note: ipv6Note,
    },
  };
}

// =============================================================================
// #6 — LINKS, MIXED CONTENT, TTFB & TECHNICAL SEO/A11Y HYGIENE AUDIT
// =============================================================================

async function probeSingleLink(
  url: string,
  signal?: AbortSignal
): Promise<{ status: number | null; finalUrl: string; hops: number; isLoop: boolean; reason: string }> {
  let current = url;
  const visited = new Set<string>([current]);
  let hops = 0;

  for (let i = 0; i < 6; i += 1) {
    if (signal?.aborted) {
      return { status: null, finalUrl: current, hops, isLoop: false, reason: 'Przerwano' };
    }
    let parsed: URL;
    try {
      parsed = new URL(current);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { status: null, finalUrl: current, hops, isLoop: false, reason: 'Nieobsługiwany protokół' };
      }
      await assertPublicHost(parsed);
    } catch {
      return { status: null, finalUrl: current, hops, isLoop: false, reason: 'Zablokowany lub niepoprawny host' };
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      let res = await fetch(current, {
        method: 'HEAD',
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { 'User-Agent': NEUTRAL_UA, Accept: '*/*' },
      });

      if (res.status === 405 || res.status === 501) {
        res = await fetch(current, {
          method: 'GET',
          redirect: 'manual',
          signal: ctrl.signal,
          headers: { 'User-Agent': NEUTRAL_UA, Accept: 'text/html,*/*;q=0.5' },
        });
      }

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) {
          return { status: res.status, finalUrl: current, hops, isLoop: false, reason: `HTTP ${res.status} bez Location` };
        }
        const nextUrl = new URL(loc, current).toString();
        hops += 1;
        if (visited.has(nextUrl)) {
          return { status: res.status, finalUrl: nextUrl, hops, isLoop: true, reason: 'Pętla przekierowań' };
        }
        visited.add(nextUrl);
        current = nextUrl;
        continue;
      }

      return {
        status: res.status,
        finalUrl: current,
        hops,
        isLoop: false,
        reason: res.status >= 400 ? `Błąd HTTP ${res.status}` : 'OK',
      };
    } catch {
      return { status: null, finalUrl: current, hops, isLoop: false, reason: 'Timeout / błąd połączenia' };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  return { status: null, finalUrl: current, hops, isLoop: true, reason: 'Zbyt wiele przekierowań (>5)' };
}

export async function inspectLinksAndHygiene(
  finalUrl: string,
  hostname: string,
  homepageHtml: string,
  htmlPages: Array<{ url: string; html: string }>,
  signal?: AbortSignal
): Promise<ReconLinksAndHygieneInfo> {
  // 1. Measure homepage TTFB & total download time
  let ttfbMs: number | null = null;
  let totalLoadMs: number | null = null;
  let homepageBytes: number | null = homepageHtml ? Buffer.byteLength(homepageHtml, 'utf8') : null;

  if (!signal?.aborted && /^https?:\/\//i.test(finalUrl)) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    const onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const parsed = new URL(finalUrl);
      await assertPublicHost(parsed);
      const t0 = Date.now();
      const res = await fetch(finalUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: ctrl.signal,
        headers: { 'User-Agent': NEUTRAL_UA, Accept: 'text/html,*/*;q=0.8' },
      });
      ttfbMs = Date.now() - t0;
      const bodyText = await res.text();
      totalLoadMs = Date.now() - t0;
      homepageBytes = Buffer.byteLength(bodyText, 'utf8');
    } catch {
      // keep nulls
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  // 2. Mixed Content audit on HTTPS pages
  const mixedContent: ReconMixedContentEntry[] = [];
  const seenMixed = new Set<string>();
  const isHttpsSite = finalUrl.toLowerCase().startsWith('https://');

  if (isHttpsSite) {
    for (const page of htmlPages.slice(0, 12)) {
      if (!page.url.toLowerCase().startsWith('https://')) continue;
      try {
        const root = parseHtml(page.html);
        const checks: Array<{ selector: string; attr: string; type: 'active' | 'passive'; tag: string }> = [
          { selector: 'script[src]', attr: 'src', type: 'active', tag: 'script' },
          { selector: 'link[rel="stylesheet"][href]', attr: 'href', type: 'active', tag: 'stylesheet' },
          { selector: 'iframe[src]', attr: 'src', type: 'active', tag: 'iframe' },
          { selector: 'form[action]', attr: 'action', type: 'active', tag: 'form' },
          { selector: 'img[src]', attr: 'src', type: 'passive', tag: 'img' },
          { selector: 'video[src], audio[src], source[src]', attr: 'src', type: 'passive', tag: 'media' },
        ];
        for (const ch of checks) {
          for (const el of root.querySelectorAll(ch.selector)) {
            const raw = (el.getAttribute(ch.attr) || '').trim();
            if (/^http:\/\//i.test(raw)) {
              const key = `${ch.tag}|${raw}`;
              if (!seenMixed.has(key) && mixedContent.length < 25) {
                seenMixed.add(key);
                mixedContent.push({
                  resourceUrl: raw,
                  type: ch.type,
                  tag: ch.tag,
                  pageUrl: page.url,
                });
              }
            }
          }
        }
      } catch {
        // ignore parse errors
      }
    }
  }

  // 3. Technical SEO & A11y basics on homepage HTML
  let titleLength = 0;
  let descriptionLength = 0;
  let hasCanonical = false;
  let hasLangAttr = false;
  let langValue = '';
  let hasViewport = false;
  let h1Count = 0;
  let hreflangCount = 0;
  let imagesTotal = 0;
  let imagesMissingAlt = 0;

  if (homepageHtml) {
    try {
      const root = parseHtml(homepageHtml);
      const htmlEl = root.querySelector('html');
      langValue = (htmlEl?.getAttribute('lang') || '').trim();
      hasLangAttr = langValue.length >= 2;

      const titleText = (root.querySelector('title')?.text || '').replace(/\s+/g, ' ').trim();
      titleLength = titleText.length;

      const metaDesc = root
        .querySelector('meta[name="description"], meta[name="Description"]')
        ?.getAttribute('content')
        ?.trim();
      descriptionLength = metaDesc ? metaDesc.length : 0;

      hasCanonical = Boolean(root.querySelector('link[rel="canonical"]')?.getAttribute('href')?.trim());
      hasViewport = Boolean(root.querySelector('meta[name="viewport"]')?.getAttribute('content')?.trim());
      h1Count = root.querySelectorAll('h1').length;
      hreflangCount = root.querySelectorAll('link[rel="alternate"][hreflang]').length;

      const imgs = root.querySelectorAll('img');
      imagesTotal = imgs.length;
      for (const img of imgs) {
        if (img.getAttribute('alt') === undefined) {
          imagesMissingAlt += 1;
        }
      }
    } catch {
      // ignore
    }
  }

  const titleStatus: ReconLinksAndHygieneInfo['seoAndA11y']['titleStatus'] =
    titleLength === 0 ? 'missing' : titleLength < 15 ? 'short' : titleLength > 68 ? 'long' : 'ok';
  const descriptionStatus: ReconLinksAndHygieneInfo['seoAndA11y']['descriptionStatus'] =
    descriptionLength === 0
      ? 'missing'
      : descriptionLength < 50
        ? 'short'
        : descriptionLength > 170
          ? 'long'
          : 'ok';

  // 4. Collect up to 20 representative links from homepage (mix of internal & external) and check status
  const linkCandidates: Array<{ url: string; sourceUrl: string; isExternal: boolean }> = [];
  const seenLinks = new Set<string>();

  if (homepageHtml && /^https?:\/\//i.test(finalUrl)) {
    try {
      const root = parseHtml(homepageHtml);
      const internal: Array<{ url: string; sourceUrl: string; isExternal: boolean }> = [];
      const external: Array<{ url: string; sourceUrl: string; isExternal: boolean }> = [];
      for (const a of root.querySelectorAll('a[href]')) {
        const href = (a.getAttribute('href') || '').trim();
        if (!href || href.startsWith('#') || /^(mailto:|tel:|javascript:|data:)/i.test(href)) continue;
        try {
          const abs = new URL(href, finalUrl);
          if (abs.protocol !== 'http:' && abs.protocol !== 'https:') continue;
          abs.hash = '';
          const norm = abs.toString();
          if (norm === finalUrl || seenLinks.has(norm)) continue;
          seenLinks.add(norm);
          const isExternal = abs.hostname.replace(/^www\./, '') !== hostname.replace(/^www\./, '');
          if (isExternal) {
            if (external.length < 8) external.push({ url: norm, sourceUrl: finalUrl, isExternal: true });
          } else {
            if (internal.length < 12) internal.push({ url: norm, sourceUrl: finalUrl, isExternal: false });
          }
        } catch {
          // ignore invalid link
        }
      }
      linkCandidates.push(...internal, ...external);
    } catch {
      // ignore
    }
  }

  const brokenLinks: ReconBrokenLinkEntry[] = [];
  const redirectChains: ReconRedirectChainEntry[] = [];
  let healthyLinksCount = 0;

  if (!signal?.aborted && linkCandidates.length > 0) {
    // Run in batches of 4 for politeness and speed
    const batchSize = 4;
    for (let i = 0; i < linkCandidates.length; i += batchSize) {
      if (signal?.aborted) break;
      const slice = linkCandidates.slice(i, i + batchSize);
      const results = await Promise.all(slice.map((c) => probeSingleLink(c.url, signal)));
      results.forEach((r, idx) => {
        const cand = slice[idx];
        if (r.isLoop || r.hops >= 2) {
          redirectChains.push({
            url: cand.url,
            finalUrl: r.finalUrl,
            hops: r.hops,
            isLoop: r.isLoop,
          });
        }
        // Ignore 403/429/999 from external sites with anti-bot protection (LinkedIn/Cloudflare)
        const isAntiBotExternal =
          cand.isExternal && (r.status === 403 || r.status === 429 || r.status === 999);
        if (r.isLoop || r.status === null || (r.status >= 400 && !isAntiBotExternal)) {
          brokenLinks.push({
            url: cand.url,
            sourceUrl: cand.sourceUrl,
            isExternal: cand.isExternal,
            statusCode: r.status,
            reason: r.reason,
          });
        } else {
          healthyLinksCount += 1;
        }
      });
    }
  }

  // Compute technical hygiene score 0–100
  let hygieneScore = 100;
  if (titleStatus === 'missing') hygieneScore -= 15;
  else if (titleStatus !== 'ok') hygieneScore -= 5;
  if (descriptionStatus === 'missing') hygieneScore -= 12;
  else if (descriptionStatus !== 'ok') hygieneScore -= 4;
  if (!hasCanonical) hygieneScore -= 8;
  if (!hasLangAttr) hygieneScore -= 8;
  if (!hasViewport) hygieneScore -= 10;
  if (h1Count === 0) hygieneScore -= 8;
  else if (h1Count > 1) hygieneScore -= 3;
  if (imagesTotal > 0 && imagesMissingAlt > 0) {
    const ratio = imagesMissingAlt / imagesTotal;
    hygieneScore -= Math.min(12, Math.round(ratio * 15));
  }
  if (mixedContent.some((m) => m.type === 'active')) hygieneScore -= 18;
  else if (mixedContent.length > 0) hygieneScore -= 8;
  hygieneScore -= Math.min(20, brokenLinks.length * 5);
  if (ttfbMs !== null && ttfbMs > 1500) hygieneScore -= 8;
  hygieneScore = Math.max(0, Math.min(100, hygieneScore));

  return {
    ttfbMs,
    totalLoadMs,
    homepageBytes,
    linksChecked: linkCandidates.length,
    healthyLinksCount,
    brokenLinks,
    redirectChains,
    mixedContent,
    seoAndA11y: {
      titleLength,
      titleStatus,
      descriptionLength,
      descriptionStatus,
      hasCanonical,
      hasLangAttr,
      langValue,
      hasViewport,
      h1Count,
      hreflangCount,
      imagesTotal,
      imagesMissingAlt,
      hygieneScore,
    },
  };
}

// =============================================================================
// #2 — SECURITY SCORECARD (0–100 / A+–F) + COPYABLE REMEDIATION SNIPPETS
// =============================================================================

export function computeSecurityScorecard(result: DomainReconResult): ReconSecurityScorecardInfo {
  const findings: ReconScorecardFinding[] = [];
  const remediations: ReconRemediationSnippet[] = [];

  // 5 Pillars (20 pts each = 100 pts max)
  let httpScore = 20;
  let tlsScore = 20;
  let mailDnsScore = 20;
  let codeHygieneScore = 20;
  let infraLinksScore = 20;

  const missingHeaders: string[] = [];

  // --- PILLAR 1: HTTP Headers & Cookies ---
  const headers = result.httpAndTech?.securityHeaders || [];
  if (headers.length > 0) {
    for (const h of headers) {
      const name = h.name.toLowerCase();
      if (!h.present) {
        missingHeaders.push(h.name);
        if (name === 'strict-transport-security') {
          httpScore -= 5;
          findings.push({
            severity: 'high',
            category: 'Nagłówki i HTTP',
            title: 'Brak nagłówka HSTS (Strict-Transport-Security)',
            detail: 'Przeglądarka nie wymusza szyfrowanego połączenia HTTPS przy kolejnych wizytach.',
            impactPoints: -5,
          });
        } else if (name === 'content-security-policy') {
          httpScore -= 5;
          findings.push({
            severity: 'medium',
            category: 'Nagłówki i HTTP',
            title: 'Brak polityki Content-Security-Policy (CSP)',
            detail: 'Brak CSP zwiększa ryzyko skutków ataków XSS i nieautoryzowanego ładowania skryptów.',
            impactPoints: -5,
          });
        } else if (name === 'x-frame-options') {
          httpScore -= 3;
          findings.push({
            severity: 'medium',
            category: 'Nagłówki i HTTP',
            title: 'Brak ochrony przed Clickjackingiem (X-Frame-Options)',
            detail: 'Strona może zostać osadzona w ramce <iframe> na obcej witrynie.',
            impactPoints: -3,
          });
        } else if (name === 'x-content-type-options') {
          httpScore -= 2;
          findings.push({
            severity: 'low',
            category: 'Nagłówki i HTTP',
            title: 'Brak X-Content-Type-Options: nosniff',
            detail: 'Przeglądarka może próbować zgadywać typ MIME zasobów.',
            impactPoints: -2,
          });
        } else {
          httpScore -= 1;
        }
      }
    }
    if (missingHeaders.length === 0) {
      findings.push({
        severity: 'pass',
        category: 'Nagłówki i HTTP',
        title: 'Komplet kluczowych nagłówków bezpieczeństwa HTTP',
        detail: 'Wszystkie badane nagłówki (HSTS, CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy) są obecne.',
        impactPoints: 0,
      });
    }
  }

  const cookies = result.httpAndTech?.cookies || [];
  const insecureCookies = cookies.filter((c) => !c.secure || !c.httpOnly || !c.sameSite);
  if (insecureCookies.length > 0) {
    const penalty = Math.min(5, insecureCookies.length * 2);
    httpScore -= penalty;
    findings.push({
      severity: 'medium',
      category: 'Nagłówki i HTTP',
      title: `Ciasteczka bez pełnych flag bezpieczeństwa (${insecureCookies.length}/${cookies.length})`,
      detail: 'Część ciasteczek Set-Cookie nie posiada kompletu flag Secure, HttpOnly lub SameSite.',
      impactPoints: -penalty,
    });
    remediations.push({
      id: 'fix-cookies',
      title: 'Utwardzenie flag ciasteczek (Set-Cookie)',
      platform: 'Aplikacja / Cookie',
      description: 'Dodaj flagi Secure, HttpOnly oraz SameSite=Lax (lub Strict) dla wszystkich ciasteczek sesyjnych.',
      code: `# Przykład nagłówka HTTP Set-Cookie:\nSet-Cookie: session_id=WARTOSC; Path=/; Secure; HttpOnly; SameSite=Lax\n\n# Express.js (cookie-session / res.cookie):\nres.cookie('session_id', value, { httpOnly: true, secure: true, sameSite: 'lax' });`,
    });
  }

  if (missingHeaders.length > 0) {
    remediations.push({
      id: 'fix-nginx-headers',
      title: 'Komplet nagłówków bezpieczeństwa dla Nginx',
      platform: 'Nginx',
      description: `Dodaj w bloku server {} dla domeny ${result.hostname}, aby uzupełnić brakujące nagłówki (${missingHeaders.slice(0, 4).join(', ')}).`,
      code: `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;\nadd_header X-Content-Type-Options "nosniff" always;\nadd_header X-Frame-Options "SAMEORIGIN" always;\nadd_header Referrer-Policy "strict-origin-when-cross-origin" always;\nadd_header Permissions-Policy "geolocation=(), microphone=(), camera=()" always;\nadd_header Content-Security-Policy "default-src 'self'; img-src 'self' data: https:; script-src 'self' 'unsafe-inline' https:; style-src 'self' 'unsafe-inline' https:;" always;`,
    });
    remediations.push({
      id: 'fix-apache-headers',
      title: 'Komplet nagłówków bezpieczeństwa dla Apache (.htaccess)',
      platform: 'Apache (.htaccess)',
      description: 'Wymaga włączonego modułu mod_headers.',
      code: `<IfModule mod_headers.c>\n  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"\n  Header always set X-Content-Type-Options "nosniff"\n  Header always set X-Frame-Options "SAMEORIGIN"\n  Header always set Referrer-Policy "strict-origin-when-cross-origin"\n  Header always set Permissions-Policy "geolocation=(), microphone=(), camera=()"\n</IfModule>`,
    });
  }

  // --- PILLAR 2: SSL / TLS & Certificate Hygiene ---
  if (!result.finalUrl.toLowerCase().startsWith('https://')) {
    tlsScore -= 14;
    findings.push({
      severity: 'critical',
      category: 'SSL / TLS i szyfrowanie',
      title: 'Witryna nie przekierowuje na HTTPS',
      detail: 'Strona główna działa po nieszyfrowanym protokole HTTP.',
      impactPoints: -14,
    });
  } else if (result.tls?.available) {
    if (result.tls.daysRemaining !== null && result.tls.daysRemaining <= 0) {
      tlsScore -= 15;
      findings.push({
        severity: 'critical',
        category: 'SSL / TLS i szyfrowanie',
        title: 'Certyfikat SSL/TLS wygasł',
        detail: `Termin ważności certyfikatu upłynął (${result.tls.validTo}).`,
        impactPoints: -15,
      });
    } else if (result.tls.daysRemaining !== null && result.tls.daysRemaining <= 14) {
      tlsScore -= 7;
      findings.push({
        severity: 'high',
        category: 'SSL / TLS i szyfrowanie',
        title: `Certyfikat SSL wygasa za ${result.tls.daysRemaining} dni`,
        detail: 'Zaplanuj lub zweryfikuj automatyczne odnowienie certyfikatu (np. certbot / ACME).',
        impactPoints: -7,
      });
    } else {
      findings.push({
        severity: 'pass',
        category: 'SSL / TLS i szyfrowanie',
        title: 'Ważny certyfikat SSL/TLS',
        detail: `Certyfikat wystawiony przez ${result.tls.issuerCn || result.tls.issuerOrg || 'CA'} ważny jeszcze ${result.tls.daysRemaining ?? '?'} dni.`,
        impactPoints: 0,
      });
    }
  }

  const supportedProtocols = result.tlsAndMailAudit?.tlsAudit?.supportedProtocols;
  if (supportedProtocols && supportedProtocols.length > 0) {
    const hasDeprecatedTls = supportedProtocols.some((p) => p.supported && p.deprecated);
    const hasTls13 = supportedProtocols.some((p) => p.supported && p.version.includes('1.3'));
    const hasTls12 = supportedProtocols.some((p) => p.supported && p.version.includes('1.2'));
    if (hasDeprecatedTls) {
      tlsScore -= 8;
      findings.push({
        severity: 'high',
        category: 'SSL / TLS i szyfrowanie',
        title: 'Aktywne przestarzałe protokoły TLS 1.0 / TLS 1.1',
        detail: 'Serwer akceptuje wycofane wersje TLS, podatne na znane ataki kryptograficzne.',
        impactPoints: -8,
      });
      remediations.push({
        id: 'fix-tls-protocols',
        title: 'Wyłączenie TLS 1.0 i TLS 1.1 w Nginx',
        platform: 'Nginx',
        description: 'Pozostaw wyłącznie bezpieczne protokoły TLSv1.2 i TLSv1.3.',
        code: `ssl_protocols TLSv1.2 TLSv1.3;\nssl_prefer_server_ciphers off;`,
      });
    }
    if (!hasTls13 && hasTls12) {
      tlsScore -= 2;
      findings.push({
        severity: 'low',
        category: 'SSL / TLS i szyfrowanie',
        title: 'Brak wsparcia dla TLS 1.3',
        detail: 'Włączenie TLS 1.3 poprawia bezpieczeństwo oraz przyspiesza nawiązywanie połączeń HTTPS.',
        impactPoints: -2,
      });
    }
  }

  // --- PILLAR 3: Mail & DNS Security ---
  const mailAudit = result.tlsAndMailAudit?.mailDeliverability;
  if (mailAudit) {
    const firstMailRec =
      mailAudit.recommendations[0]?.detail || mailAudit.recommendations[0]?.title || '';
    if (mailAudit.score < 50) {
      mailDnsScore -= 10;
      findings.push({
        severity: 'high',
        category: 'Poczta i DNS',
        title: `Słaba konfiguracja bezpieczeństwa poczty (Ocena ${mailAudit.grade}, ${mailAudit.score}/100)`,
        detail: firstMailRec || 'Brak pełnej ochrony SPF / DKIM / DMARC przed podszywaniem się pod domenę.',
        impactPoints: -10,
      });
    } else if (mailAudit.score < 80) {
      mailDnsScore -= 5;
      findings.push({
        severity: 'medium',
        category: 'Poczta i DNS',
        title: `Umiarkowana ocena bezpieczeństwa poczty (${mailAudit.grade}, ${mailAudit.score}/100)`,
        detail: firstMailRec || 'Warto zaostrzyć politykę DMARC i dodać brakujące rekordy (DKIM/MTA-STS).',
        impactPoints: -5,
      });
    } else {
      findings.push({
        severity: 'pass',
        category: 'Poczta i DNS',
        title: `Silna konfiguracja poczty (Ocena ${mailAudit.grade}, ${mailAudit.score}/100)`,
        detail: 'Domena posiada poprawnie skonfigurowane mechanizmy uwierzytelniania poczty.',
        impactPoints: 0,
      });
    }
  }

  if (!result.dns?.dmarc || !result.dns?.spf) {
    if (!mailAudit) mailDnsScore -= 8;
    remediations.push({
      id: 'fix-dns-mail',
      title: `Przykładowe rekordy SPF i DMARC dla ${result.apexDomain}`,
      platform: 'DNS (TXT)',
      description: 'Dodaj w strefie DNS domeny, aby chronić przed spoofingiem e-mail (dostosuj include: do swojego dostawcy poczty).',
      code: `; 1. Rekord SPF (dla domeny ${result.apexDomain}):\n${result.apexDomain}.  IN  TXT  "v=spf1 mx include:_spf.twojdostawca.pl ~all"\n\n; 2. Rekord DMARC (etap monitoringu, potem zmień na p=quarantine lub p=reject):\n_dmarc.${result.apexDomain}.  IN  TXT  "v=DMARC1; p=quarantine; pct=100; adkim=r; aspf=r; rua=mailto:dmarc@${result.apexDomain}"`,
    });
  }

  if (result.extendedDns && !result.extendedDns.propagation.consistent) {
    mailDnsScore -= 4;
    findings.push({
      severity: 'medium',
      category: 'Poczta i DNS',
      title: `Rozbieżność propagacji DNS (${result.extendedDns.propagation.mismatchedTypes.join(', ')})`,
      detail: 'Publiczne resolvery 1.1.1.1, 8.8.8.8 i 9.9.9.9 zwracają różne zestawy rekordów.',
      impactPoints: -4,
    });
  }

  if (result.reputation?.listedCount && result.reputation.listedCount > 0) {
    mailDnsScore -= 8;
    findings.push({
      severity: 'high',
      category: 'Poczta i DNS',
      title: `Wykryto wpis na listach reputacyjnych DNSBL (${result.reputation.listedCount})`,
      detail: 'Adres IP lub domena figuruje na co najmniej jednej czarnej liście DNSBL.',
      impactPoints: -8,
    });
  }

  // --- PILLAR 4: Code, Files & Metadata Hygiene ---
  const exposure = result.exposureAndSecrets;
  if (exposure) {
    for (const file of exposure.exposedFiles) {
      const pts = file.severity === 'critical' ? 12 : file.severity === 'high' ? 8 : 4;
      codeHygieneScore -= pts;
      findings.push({
        severity: file.severity,
        category: 'Higiena kodu i plików',
        title: `Publicznie dostępny wrażliwy plik: ${file.path}`,
        detail: file.detail,
        impactPoints: -pts,
      });
    }
    if (exposure.exposedFiles.length > 0) {
      remediations.push({
        id: 'fix-exposed-dotfiles',
        title: 'Blokada plików ukrytych (.env, .git) i kopii zapasowych w Nginx',
        platform: 'Nginx',
        description: 'Zapobiega przypadkowemu pobraniu plików konfiguracyjnych, repozytorium Git i kopii .bak/.sql.',
        code: `location ~ /\\.(?!well-known) {\n    deny all;\n    return 404;\n}\n\nlocation ~* \\.(bak|old|orig|sql|swp|env)$ {\n    deny all;\n    return 404;\n}`,
      });
    }
    if (exposure.directoryListings.length > 0) {
      codeHygieneScore -= 6;
      findings.push({
        severity: 'high',
        category: 'Higiena kodu i plików',
        title: `Otwarte listowanie katalogów (Directory Listing: ${exposure.directoryListings.length})`,
        detail: 'Serwer WWW wyświetla listę plików w katalogu (Index of /). Wyłącz opcję autoindex off / Options -Indexes.',
        impactPoints: -6,
      });
    }
    const criticalSecrets = exposure.secretFindings.filter(
      (s) => s.severity === 'critical' || s.severity === 'high'
    );
    if (criticalSecrets.length > 0) {
      codeHygieneScore -= 10;
      findings.push({
        severity: 'critical',
        category: 'Higiena kodu i plików',
        title: `Potencjalny wyciek klucza/tokenu w publicznym kodzie (${criticalSecrets.length})`,
        detail: `Wykryto wzorzec: ${criticalSecrets[0].type} (${criticalSecrets[0].maskedPreview}). Zrotuj sekret i przenieś go na backend.`,
        impactPoints: -10,
      });
    } else if (exposure.secretFindings.length > 0) {
      codeHygieneScore -= 3;
      findings.push({
        severity: 'medium',
        category: 'Higiena kodu i plików',
        title: `Klucz API / token widoczny po stronie przeglądarki (${exposure.secretFindings.length})`,
        detail: `Wykryto: ${exposure.secretFindings[0].type}. Zweryfikuj ograniczenia domeny (HTTP Referrer).`,
        impactPoints: -3,
      });
    }
    if (
      exposure.exposedFiles.length === 0 &&
      exposure.directoryListings.length === 0 &&
      exposure.secretFindings.length === 0
    ) {
      findings.push({
        severity: 'pass',
        category: 'Higiena kodu i plików',
        title: 'Brak wykrytych wrażliwych plików (.env/.git) i wycieków sekretów',
        detail: `Sprawdzono ${exposure.pathsChecked} ścieżek oraz ${exposure.scriptsScanned} skryptów JS.`,
        impactPoints: 0,
      });
    }
  }

  const outdatedJs = (result.cloudAndCms?.jsLibraries || []).filter((j) => Boolean(j.outdatedWarning));
  if (outdatedJs.length > 0) {
    const pts = Math.min(6, outdatedJs.length * 3);
    codeHygieneScore -= pts;
    findings.push({
      severity: 'medium',
      category: 'Higiena kodu i plików',
      title: `Przestarzałe biblioteki JavaScript (${outdatedJs.length})`,
      detail: outdatedJs.map((j) => `${j.name} ${j.version}`).slice(0, 4).join(', '),
      impactPoints: -pts,
    });
  }

  const gpsImages = (result.officeAndExif?.exifImages || []).filter((img) => img.hasGps);
  if (gpsImages.length > 0) {
    codeHygieneScore -= 3;
    findings.push({
      severity: 'low',
      category: 'Higiena kodu i plików',
      title: `Zdjęcia JPG ze współrzędnymi GPS w EXIF (${gpsImages.length})`,
      detail: 'Publiczne zdjęcia na stronie zawierają dokładną lokalizację GPS — warto usuwać metadane EXIF przed publikacją.',
      impactPoints: -3,
    });
  }

  // --- PILLAR 5: Infrastructure, Subdomains & Links ---
  const takeoverCount = result.activeSubdomains?.takeoverRiskCount || 0;
  if (takeoverCount > 0) {
    infraLinksScore -= 12;
    findings.push({
      severity: 'critical',
      category: 'Infrastruktura i linki',
      title: `Ryzyko przejęcia subdomeny — Subdomain Takeover (${takeoverCount})`,
      detail: 'Rekord CNAME wskazuje na nieistniejący zasób zewnętrznego dostawcy chmurowego. Usuń nieużywany rekord DNS.',
      impactPoints: -12,
    });
  }

  const hygiene = result.linksAndHygiene;
  if (hygiene) {
    const activeMixed = hygiene.mixedContent.filter((m) => m.type === 'active');
    if (activeMixed.length > 0) {
      infraLinksScore -= 8;
      findings.push({
        severity: 'high',
        category: 'Infrastruktura i linki',
        title: `Aktywny Mixed Content (zasoby HTTP na stronie HTTPS: ${activeMixed.length})`,
        detail: 'Skrypty, style lub ramki ładowane przez nieszyfrowane http:// obniżają bezpieczeństwo całej strony.',
        impactPoints: -8,
      });
      remediations.push({
        id: 'fix-mixed-content',
        title: 'Automatyczne podniesienie zasobów HTTP do HTTPS (CSP)',
        platform: 'HTML / CSP',
        description: 'Dodaj meta tag lub nagłówek CSP upgrade-insecure-requests i podmień adresy http:// w szablonach.',
        code: `<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests">`,
      });
    } else if (hygiene.mixedContent.length > 0) {
      infraLinksScore -= 3;
      findings.push({
        severity: 'low',
        category: 'Infrastruktura i linki',
        title: `Pasywny Mixed Content (obrazy/media HTTP: ${hygiene.mixedContent.length})`,
        detail: 'Zaktualizuj adresy multimediów z http:// na https://.',
        impactPoints: -3,
      });
    }

    if (hygiene.brokenLinks.length > 0) {
      const pts = Math.min(6, hygiene.brokenLinks.length * 2);
      infraLinksScore -= pts;
      findings.push({
        severity: 'low',
        category: 'Infrastruktura i linki',
        title: `Wykryto niedziałające linki (${hygiene.brokenLinks.length}/${hygiene.linksChecked})`,
        detail: `Przykładowy błąd: ${hygiene.brokenLinks[0].url} (${hygiene.brokenLinks[0].reason}).`,
        impactPoints: -pts,
      });
    }
  }

  if (result.rdapDomain?.expiresAt) {
    const expMs = Date.parse(result.rdapDomain.expiresAt);
    if (Number.isFinite(expMs)) {
      const daysLeft = Math.floor((expMs - Date.now()) / 86_400_000);
      if (daysLeft <= 30) {
        infraLinksScore -= 6;
        findings.push({
          severity: daysLeft <= 7 ? 'critical' : 'high',
          category: 'Infrastruktura i linki',
          title:
            daysLeft <= 0
              ? 'Domena wygasła (RDAP)'
              : `Domena wygasa za ${daysLeft} dni (RDAP)`,
          detail: `Data wygaśnięcia domeny: ${result.rdapDomain.expiresAt}. Upewnij się, że włączone jest automatyczne odnowienie.`,
          impactPoints: -6,
        });
      }
    }
  }

  httpScore = Math.max(0, Math.min(20, httpScore));
  tlsScore = Math.max(0, Math.min(20, tlsScore));
  mailDnsScore = Math.max(0, Math.min(20, mailDnsScore));
  codeHygieneScore = Math.max(0, Math.min(20, codeHygieneScore));
  infraLinksScore = Math.max(0, Math.min(20, infraLinksScore));

  const totalScore = httpScore + tlsScore + mailDnsScore + codeHygieneScore + infraLinksScore;
  const grade: ReconSecurityScorecardInfo['grade'] =
    totalScore >= 95
      ? 'A+'
      : totalScore >= 85
        ? 'A'
        : totalScore >= 72
          ? 'B'
          : totalScore >= 58
            ? 'C'
            : totalScore >= 42
              ? 'D'
              : 'F';

  const severityOrder: Record<ReconScorecardFinding['severity'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    pass: 4,
  };
  findings.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  const criticalCount = findings.filter((f) => f.severity === 'critical').length;
  const highCount = findings.filter((f) => f.severity === 'high').length;

  let summary = '';
  if (criticalCount > 0) {
    summary = `Wykryto ${criticalCount} krytycznych problemów bezpieczeństwa wymagających natychmiastowej reakcji.`;
  } else if (highCount > 0) {
    summary = `Brak luk krytycznych, ale wykryto ${highCount} istotnych zaleceń konfiguracji wartych pilnego wdrożenia.`;
  } else if (totalScore >= 85) {
    summary = 'Bardzo dobra higiena techniczna i konfiguracja zabezpieczeń badanej witryny.';
  } else {
    summary = 'Umiarkowany poziom utwardzenia — wdrożenie poniższych rekomendacji wyraźnie podniesie ocenę.';
  }

  return {
    score: totalScore,
    grade,
    summary,
    categoryScores: [
      { name: 'Nagłówki i HTTP', score: httpScore, maxScore: 20 },
      { name: 'SSL / TLS i szyfrowanie', score: tlsScore, maxScore: 20 },
      { name: 'Poczta i DNS', score: mailDnsScore, maxScore: 20 },
      { name: 'Higiena kodu i plików', score: codeHygieneScore, maxScore: 20 },
      { name: 'Infrastruktura i linki', score: infraLinksScore, maxScore: 20 },
    ],
    findings,
    remediations,
  };
}
