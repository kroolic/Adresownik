import dns from 'node:dns/promises';
import type {
  ReconActiveSubdomainEntry,
  ReconActiveSubdomainsInfo,
  ReconDpoPrivacyInfo,
  ReconGithubIntelInfo,
  ReconGithubOrgProfile,
  ReconGithubRepo,
  ReconSocialLink,
} from '../types.ts';
import { assertPublicHost, isPublicIp } from './safeFetch.ts';

// ---------------------------------------------------------------------------
// 1. Active Subdomains Verification (DNS + HTTP + CNAME Takeover Fingerprints)
// ---------------------------------------------------------------------------

const MAX_SUBDOMAINS_TO_PROBE = 25;

interface TakeoverSignature {
  provider: string;
  cnamePatterns: RegExp[];
  bodyPatterns: RegExp[];
}

const TAKEOVER_SIGNATURES: TakeoverSignature[] = [
  {
    provider: 'GitHub Pages',
    cnamePatterns: [/\.github\.io$/i],
    bodyPatterns: [/There isn't a GitHub Pages site here/i, /For root URLs \(like http:\/\/example\.com\/\)/i],
  },
  {
    provider: 'Heroku',
    cnamePatterns: [/\.herokuapp\.com$/i, /\.herokudns\.com$/i],
    bodyPatterns: [/No such app/i, /herokucdn\.com\/error-pages\/no-such-app/i],
  },
  {
    provider: 'Amazon S3',
    cnamePatterns: [/\.s3(?:\.[a-z0-9-]+)?\.amazonaws\.com$/i, /\.s3-website/i],
    bodyPatterns: [/NoSuchBucket/i, /The specified bucket does not exist/i],
  },
  {
    provider: 'Microsoft Azure',
    cnamePatterns: [/\.azurewebsites\.net$/i, /\.cloudapp\.net$/i, /\.azureedge\.net$/i, /\.blob\.core\.windows\.net$/i],
    bodyPatterns: [/Error 404 - Web app not found/i, /The resource you are looking for has been removed/i],
  },
  {
    provider: 'Netlify',
    cnamePatterns: [/\.netlify\.app$/i, /\.netlify\.com$/i],
    bodyPatterns: [/Not Found - Request ID:/i],
  },
  {
    provider: 'Vercel',
    cnamePatterns: [/\.vercel\.app$/i, /\.vercel-dns\.com$/i],
    bodyPatterns: [/The deployment could not be found on Vercel/i, /DEPLOYMENT_NOT_FOUND/i],
  },
  {
    provider: 'Shopify',
    cnamePatterns: [/\.myshopify\.com$/i, /^shops\.myshopify\.com$/i],
    bodyPatterns: [/Sorry, this shop is currently unavailable/i],
  },
  {
    provider: 'Zendesk',
    cnamePatterns: [/\.zendesk\.com$/i],
    bodyPatterns: [/Help Center Closed/i, /Oops, this help center no longer exists/i],
  },
  {
    provider: 'Fastly',
    cnamePatterns: [/\.fastly\.net$/i],
    bodyPatterns: [/Fastly error: unknown domain/i],
  },
  {
    provider: 'Ghost',
    cnamePatterns: [/\.ghost\.io$/i],
    bodyPatterns: [/The thing you were looking for is no longer here/i],
  },
  {
    provider: 'Surge.sh',
    cnamePatterns: [/\.surge\.sh$/i],
    bodyPatterns: [/project not found/i],
  },
  {
    provider: 'Pantheon',
    cnamePatterns: [/\.pantheonsite\.io$/i],
    bodyPatterns: [/404 error unknown site/i],
  },
  {
    provider: 'Bitbucket',
    cnamePatterns: [/\.bitbucket\.io$/i],
    bodyPatterns: [/Repository not found/i],
  },
  {
    provider: 'ReadTheDocs',
    cnamePatterns: [/\.readthedocs\.io$/i],
    bodyPatterns: [/unknown to Read the Docs/i],
  },
];

const HIGH_PRIORITY_SUBDOMAIN_KEYWORDS = [
  'www',
  'app',
  'portal',
  'panel',
  'sklep',
  'shop',
  'store',
  'api',
  'docs',
  'blog',
  'help',
  'support',
  'kontakt',
  'client',
  'klient',
  'b2b',
  'admin',
  'login',
  'sso',
  'auth',
  'mail',
  'webmail',
  'dev',
  'stage',
  'staging',
  'test',
  'beta',
  'status',
  'bip',
];

function scoreSubdomainPriority(host: string, apexDomain: string): number {
  const prefix = host.replace(new RegExp(`\\.${apexDomain.replace(/\./g, '\\.')}$`, 'i'), '');
  const firstLabel = prefix.split('.')[0] || '';
  let score = 10;
  const idx = HIGH_PRIORITY_SUBDOMAIN_KEYWORDS.indexOf(firstLabel);
  if (idx >= 0) score += 100 - idx * 2;
  if (prefix.includes('.')) score -= 12; // shallower subdomains first
  if (/^(autodiscover|cpanel|whm|ftp|smtp|imap|pop|ns\d*|dkim|_)/i.test(firstLabel)) {
    score -= 40;
  }
  return score;
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function extractTitle(html: string): string {
  const m = html.match(/<title[^>]*>([\s\S]{1,180}?)<\/title>/i);
  if (!m) return '';
  return m[1]
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

async function probeSingleSubdomain(
  hostname: string,
  userAgent: string,
  signal?: AbortSignal
): Promise<ReconActiveSubdomainEntry> {
  let cnameTarget = '';
  let ipAddresses: string[] = [];

  try {
    const cnames = await withTimeout(dns.resolveCname(hostname), 2500);
    if (cnames.length > 0) {
      cnameTarget = cnames[0].replace(/\.$/, '').toLowerCase();
    }
  } catch {
    // no CNAME
  }

  let hasPrivateIp = false;
  try {
    const addrs = await withTimeout(dns.resolve4(hostname), 2500);
    if (addrs.some((ip) => !isPublicIp(ip))) {
      hasPrivateIp = true;
    } else {
      ipAddresses = addrs.slice(0, 4);
    }
  } catch {
    // try IPv6
    try {
      const addrs6 = await withTimeout(dns.resolve6(hostname), 2000);
      if (addrs6.some((ip) => !isPublicIp(ip))) {
        hasPrivateIp = true;
      } else {
        ipAddresses = addrs6.slice(0, 2);
      }
    } catch {
      ipAddresses = [];
    }
  }

  if (hasPrivateIp) {
    return {
      hostname,
      alive: false,
      httpStatus: null,
      finalUrl: '',
      pageTitle: '',
      ipAddresses: [],
      cnameTarget,
      potentialTakeover: false,
      responseTimeMs: null,
    };
  }

  // Check dangling CNAME (CNAME exists pointing to known cloud provider, but does not resolve to IP!)
  if (cnameTarget && ipAddresses.length === 0) {
    const matchedSig = TAKEOVER_SIGNATURES.find((sig) =>
      sig.cnamePatterns.some((re) => re.test(cnameTarget))
    );
    if (matchedSig) {
      return {
        hostname,
        alive: false,
        httpStatus: null,
        finalUrl: '',
        pageTitle: '',
        ipAddresses: [],
        cnameTarget,
        potentialTakeover: true,
        takeoverHint: `Rekord CNAME wskazuje na nieaktywną usługę ${matchedSig.provider} (${cnameTarget}) bez rekordu A`,
        responseTimeMs: null,
      };
    }
    return {
      hostname,
      alive: false,
      httpStatus: null,
      finalUrl: '',
      pageTitle: '',
      ipAddresses: [],
      cnameTarget,
      potentialTakeover: false,
      responseTimeMs: null,
    };
  }

  if (ipAddresses.length === 0) {
    return {
      hostname,
      alive: false,
      httpStatus: null,
      finalUrl: '',
      pageTitle: '',
      ipAddresses: [],
      cnameTarget,
      potentialTakeover: false,
      responseTimeMs: null,
    };
  }

  // HTTP/HTTPS probe with explicit validation on initial target and every redirect hop
  const started = Date.now();
  const tryUrls = [`https://${hostname}/`, `http://${hostname}/`];
  const MAX_REDIRECT_HOPS = 3;

  for (const probeUrl of tryUrls) {
    if (signal?.aborted) break;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      let currentUrl = probeUrl;
      let res: Response | null = null;

      for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
        const parsedHop = new URL(currentUrl);
        if (parsedHop.protocol !== 'http:' && parsedHop.protocol !== 'https:') {
          throw new Error('Blocked non-HTTP protocol');
        }
        await assertPublicHost(parsedHop);

        const attempt = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: ctrl.signal,
          headers: {
            'User-Agent': userAgent,
            Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
            'Accept-Language': 'pl-PL,pl;q=0.9,en;q=0.7',
          },
        });

        const isRedirect =
          attempt.status === 301 ||
          attempt.status === 302 ||
          attempt.status === 303 ||
          attempt.status === 307 ||
          attempt.status === 308;
        const locationHeader = attempt.headers.get('location');

        if (isRedirect && locationHeader && hop < MAX_REDIRECT_HOPS) {
          await attempt.body?.cancel().catch(() => {});
          currentUrl = new URL(locationHeader, currentUrl).toString();
          continue;
        }

        res = attempt;
        break;
      }

      if (!res) {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        continue;
      }

      // Read first 24 KB to extract title and check takeover fingerprints
      let snippet = '';
      try {
        const reader = res.body?.getReader();
        if (reader) {
          const chunks: Uint8Array[] = [];
          let total = 0;
          while (total < 24_000) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            chunks.push(value);
            total += value.byteLength;
          }
          await reader.cancel().catch(() => {});
          const merged = new Uint8Array(total);
          let off = 0;
          for (const c of chunks) {
            merged.set(c, off);
            off += c.byteLength;
          }
          snippet = new TextDecoder('utf-8', { fatal: false }).decode(merged);
        }
      } catch {
        snippet = '';
      }

      const elapsed = Date.now() - started;
      const pageTitle = extractTitle(snippet);

      let potentialTakeover = false;
      let takeoverHint: string | undefined;
      if (cnameTarget) {
        for (const sig of TAKEOVER_SIGNATURES) {
          if (
            sig.cnamePatterns.some((re) => re.test(cnameTarget)) &&
            sig.bodyPatterns.some((re) => re.test(snippet))
          ) {
            potentialTakeover = true;
            takeoverHint = `Wzorzec nieprzypisanej usługi ${sig.provider} pod CNAME ${cnameTarget}`;
            break;
          }
        }
      }

      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);

      return {
        hostname,
        alive: true,
        httpStatus: res.status,
        finalUrl: currentUrl,
        pageTitle,
        ipAddresses,
        cnameTarget,
        potentialTakeover,
        takeoverHint,
        responseTimeMs: elapsed,
      };
    } catch {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      // Try next scheme (http fallback)
    }
  }

  return {
    hostname,
    alive: false,
    httpStatus: null,
    finalUrl: '',
    pageTitle: '',
    ipAddresses,
    cnameTarget,
    potentialTakeover: false,
    responseTimeMs: null,
  };
}

export function emptyActiveSubdomains(): ReconActiveSubdomainsInfo {
  return {
    checkedCount: 0,
    aliveCount: 0,
    takeoverRiskCount: 0,
    entries: [],
  };
}

export async function inspectActiveSubdomains(
  discoveredSubdomains: string[],
  apexDomain: string,
  primaryHostname: string,
  options: { userAgent: string; signal?: AbortSignal }
): Promise<ReconActiveSubdomainsInfo> {
  const normalizedApex = apexDomain.toLowerCase();
  const primaryLower = primaryHostname.toLowerCase();

  const candidates = Array.from(
    new Set(
      discoveredSubdomains
        .map((s) => s.trim().toLowerCase().replace(/^\*\./, ''))
        .filter(
          (s) =>
            s.length > 0 &&
            s !== normalizedApex &&
            s !== primaryLower &&
            s.endsWith(`.${normalizedApex}`) &&
            /^[a-z0-9.-]+$/.test(s)
        )
    )
  )
    .sort((a, b) => scoreSubdomainPriority(b, normalizedApex) - scoreSubdomainPriority(a, normalizedApex))
    .slice(0, MAX_SUBDOMAINS_TO_PROBE);

  if (candidates.length === 0) {
    return {
      checkedCount: 0,
      aliveCount: 0,
      takeoverRiskCount: 0,
      entries: [],
      note: 'Brak subdomen z Certificate Transparency do aktywnego sprawdzenia (upewnij się, że moduł „Subdomeny (Certificate Transparency)” jest włączony).',
    };
  }

  const entries: ReconActiveSubdomainEntry[] = [];
  const CONCURRENCY = 5;

  for (let i = 0; i < candidates.length; i += CONCURRENCY) {
    if (options.signal?.aborted) break;
    const batch = candidates.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map((host) => probeSingleSubdomain(host, options.userAgent, options.signal))
    );
    entries.push(...results);
  }

  entries.sort((a, b) => {
    if (a.potentialTakeover !== b.potentialTakeover) return a.potentialTakeover ? -1 : 1;
    if (a.alive !== b.alive) return a.alive ? -1 : 1;
    return a.hostname.localeCompare(b.hostname);
  });

  const aliveCount = entries.filter((e) => e.alive).length;
  const takeoverRiskCount = entries.filter((e) => e.potentialTakeover).length;

  return {
    checkedCount: entries.length,
    aliveCount,
    takeoverRiskCount,
    entries,
    note:
      discoveredSubdomains.length > MAX_SUBDOMAINS_TO_PROBE
        ? `Sprawdzono ${entries.length} priorytetowych subdomen (z ${discoveredSubdomains.length} wykrytych w CT).`
        : undefined,
  };
}

// ---------------------------------------------------------------------------
// 2. DPO / IOD (Inspektor Ochrony Danych) & GDPR Privacy Extractor
// ---------------------------------------------------------------------------

export function emptyDpoPrivacy(): ReconDpoPrivacyInfo {
  return {
    found: false,
    dpoNames: [],
    dpoEmails: [],
    dpoPhones: [],
    controllerMentions: [],
    privacyUrls: [],
    excerpts: [],
  };
}

function htmlToCleanText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<\/?(p|div|li|tr|td|th|br|h[1-6]|section|article)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

const DPO_EMAIL_LOCAL_HINT = /^(iod|dpo|rodo|odo|privacy|prywatnosc|dane\.?osobowe|ochrona\.?danych|gdpr|abi)[._+-]?/i;
const EMAIL_SCAN_REGEX = /[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{2,120}\.[a-zA-Z]{2,16}/g;
const PHONE_SCAN_REGEX = /(?:\+48[\s.-]?)?(?:\(?\d{2,3}\)?[\s.-]?)?\d{3}[\s.-]\d{2,3}[\s.-]\d{2,3}/g;

const DPO_TRIGGER_REGEX =
  /(?:inspektor(?:a|em|owi|ze)?\s+ochrony\s+danych(?:\s+osobowych)?|data\s+protection\s+officer|\bIOD\b|\bDPO\b)/gi;

const DPO_NAME_PATTERNS: RegExp[] = [
  /(?:inspektor(?:em|a)?\s+ochrony\s+danych(?:\s+osobowych)?(?:\s*\(IOD\))?|\bIOD\b|\bDPO\b|data\s+protection\s+officer)\s*(?:jest|został(?:a)?\s+wyznaczon[ay]|to|[:–—-])\s*(?:pan(?:i)?\s+|mgr\s+|dr\s+|r\.pr\.\s+|adw\.\s+)?([A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż]{1,22}(?:\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż-]{1,28}){1,2})/gi,
  /(?:wyznaczono\s+inspektora\s+ochrony\s+danych\s+w\s+osobie)\s+(?:pan(?:i|a)?\s+)?([A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż]{1,22}(?:\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż-]{1,28}){1,2})/gi,
];

const INVALID_DPO_NAME_WORDS = new Set([
  'ochrony',
  'danych',
  'osobowych',
  'inspektor',
  'inspektora',
  'administrator',
  'administratorem',
  'polityka',
  'prywatnosci',
  'kontakt',
  'spolka',
  'spółka',
  'ulica',
  'adres',
  'email',
  'poczta',
  'rodo',
  'prawa',
  'przetwarzania',
  'można',
  'mozna',
  'należy',
  'nalezy',
  'poprzez',
  'drogą',
  'droga',
  'pisemnie',
  'elektronicznie',
]);

const CONTROLLER_PATTERN =
  /(?:administratorem\s+(?:państwa\s+|pani\/pana\s+|twoich\s+)?danych\s+osobowych\s+(?:jest|są)\s+)([^\n.;]{8,190})/gi;

export function inspectDpoAndPrivacy(
  pages: Array<{ url: string; html: string }>,
  allEmailsFound: string[] = []
): ReconDpoPrivacyInfo {
  const dpoNames = new Set<string>();
  const dpoEmails = new Set<string>();
  const dpoPhones = new Set<string>();
  const controllerMentions = new Set<string>();
  const privacyUrls = new Set<string>();
  const excerpts: string[] = [];

  // Check known emails from whole site for dedicated IOD/RODO addresses
  for (const rawEmail of allEmailsFound) {
    const email = rawEmail.trim().toLowerCase();
    const local = email.split('@')[0] || '';
    if (DPO_EMAIL_LOCAL_HINT.test(local)) {
      dpoEmails.add(email);
    }
  }

  for (const page of pages) {
    const lowerUrl = page.url.toLowerCase();
    if (/polityk|prywatn|privacy|rodo|gdpr|ochrona-danych|klauzul|iod|dpo/.test(lowerUrl)) {
      privacyUrls.add(page.url);
    }

    // Also look for links to privacy policy inside HTML
    const hrefMatches = page.html.matchAll(/href\s*=\s*["']([^"']{1,300})["']/gi);
    for (const hm of hrefMatches) {
      const href = hm[1];
      if (/polityk|prywatn|privacy|rodo|gdpr|ochrona[-_]?danych|klauzul/i.test(href)) {
        try {
          const resolved = new URL(href, page.url).toString();
          if (/^https?:\/\//i.test(resolved)) privacyUrls.add(resolved);
        } catch {
          // ignore invalid link
        }
      }
    }

    const text = htmlToCleanText(page.html);
    if (!text) continue;

    // Extract Data Controller (ADO) mentions
    for (const cm of text.matchAll(CONTROLLER_PATTERN)) {
      const cleaned = cm[1].replace(/\s+/g, ' ').trim().replace(/[,:;-]+$/, '');
      if (cleaned.length >= 8 && controllerMentions.size < 4) {
        controllerMentions.add(cleaned);
      }
    }

    // Extract DPO / IOD names
    for (const pat of DPO_NAME_PATTERNS) {
      for (const nm of text.matchAll(pat)) {
        const candidate = (nm[1] || '').trim();
        const words = candidate.split(/\s+/);
        if (
          words.length >= 2 &&
          words.length <= 3 &&
          !words.some((w) => INVALID_DPO_NAME_WORDS.has(w.toLowerCase()))
        ) {
          dpoNames.add(candidate);
        }
      }
    }

    // Contextual search around DPO/IOD mentions for e-mails, phones and short excerpts
    for (const tm of text.matchAll(DPO_TRIGGER_REGEX)) {
      const idx = tm.index ?? -1;
      if (idx < 0) continue;
      const start = Math.max(0, idx - 80);
      const end = Math.min(text.length, idx + 280);
      const windowText = text.slice(start, end).replace(/\s+/g, ' ').trim();

      const emailsInWindow = windowText.match(EMAIL_SCAN_REGEX) || [];
      for (const em of emailsInWindow) {
        const lower = em.toLowerCase();
        if (!lower.endsWith('.png') && !lower.endsWith('.jpg') && !lower.endsWith('.svg')) {
          dpoEmails.add(lower);
        }
      }

      const phonesInWindow = windowText.match(PHONE_SCAN_REGEX) || [];
      for (const ph of phonesInWindow) {
        const digits = ph.replace(/\D/g, '');
        if (digits.length >= 9 && digits.length <= 12) {
          dpoPhones.add(ph.trim());
        }
      }

      if (
        excerpts.length < 3 &&
        windowText.length >= 30 &&
        !excerpts.some((e) => e.slice(0, 50) === windowText.slice(0, 50))
      ) {
        excerpts.push(windowText.length > 240 ? `${windowText.slice(0, 237)}...` : windowText);
      }
    }
  }

  const found =
    dpoNames.size > 0 ||
    dpoEmails.size > 0 ||
    dpoPhones.size > 0 ||
    controllerMentions.size > 0 ||
    excerpts.length > 0;

  return {
    found,
    dpoNames: Array.from(dpoNames).slice(0, 5),
    dpoEmails: Array.from(dpoEmails).slice(0, 8),
    dpoPhones: Array.from(dpoPhones).slice(0, 6),
    controllerMentions: Array.from(controllerMentions).slice(0, 4),
    privacyUrls: Array.from(privacyUrls).slice(0, 8),
    excerpts,
    note: !found
      ? 'Na sprawdzonych podstronach nie znaleziono jawnej wzmianki o Inspektorze Ochrony Danych (IOD/DPO). Jeśli witryna ma politykę prywatności w pliku PDF lub pod niestandardowym adresem, włącz przeszukiwanie większej liczby podstron.'
      : undefined,
  };
}

// ---------------------------------------------------------------------------
// 3. Keyless GitHub Organization & Public Repositories Lookup
// ---------------------------------------------------------------------------

export function emptyGithubIntel(): ReconGithubIntelInfo {
  return {
    found: false,
    profiles: [],
  };
}

interface GithubApiUser {
  login?: string;
  name?: string | null;
  type?: string;
  bio?: string | null;
  blog?: string | null;
  email?: string | null;
  location?: string | null;
  public_repos?: number;
  followers?: number;
  html_url?: string;
}

interface GithubApiRepo {
  name?: string;
  full_name?: string;
  description?: string | null;
  language?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  updated_at?: string;
  html_url?: string;
  fork?: boolean;
}

function extractGithubHandlesFromLinks(socialLinks: ReconSocialLink[], htmlPages: string[]): string[] {
  const handles = new Set<string>();
  const reserved = new Set([
    'features',
    'pricing',
    'enterprise',
    'explore',
    'topics',
    'collections',
    'trending',
    'events',
    'marketplace',
    'login',
    'signup',
    'join',
    'about',
    'contact',
    'security',
    'site',
    'orgs',
    'settings',
    'notifications',
    'issues',
    'pulls',
    'sponsors',
    'apps',
    'docs',
    'blog',
    'search',
  ]);

  const addFromUrl = (rawUrl: string) => {
    const m = rawUrl.match(/https?:\/\/(?:www\.)?github\.com\/([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?)(?:\/|$|\?|#)/i);
    if (!m) return;
    const slug = m[1].toLowerCase();
    if (!reserved.has(slug)) handles.add(slug);
  };

  for (const link of socialLinks) {
    if (link.url.toLowerCase().includes('github.com')) {
      addFromUrl(link.url);
    }
  }

  for (const html of htmlPages.slice(0, 6)) {
    const matches = html.matchAll(/https?:\/\/(?:www\.)?github\.com\/[a-zA-Z0-9_-]{2,40}/gi);
    for (const m of matches) {
      addFromUrl(m[0]);
      if (handles.size >= 4) break;
    }
  }

  return Array.from(handles).slice(0, 3);
}

async function fetchGithubJson<T>(
  url: string,
  signal?: AbortSignal
): Promise<{ status: number; data: T | null; rateLimited: boolean }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: ctrl.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });
    if (res.status === 403 || res.status === 429) {
      const remaining = res.headers.get('x-ratelimit-remaining');
      return { status: res.status, data: null, rateLimited: remaining === '0' || res.status === 429 };
    }
    if (!res.ok) {
      return { status: res.status, data: null, rateLimited: false };
    }
    const data = (await res.json()) as T;
    return { status: res.status, data, rateLimited: false };
  } catch {
    return { status: 0, data: null, rateLimited: false };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function normalizeHostForMatch(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withScheme).hostname.replace(/^www\./, '');
  } catch {
    return trimmed.replace(/^https?:\/\//i, '').replace(/^www\./, '').split('/')[0] || '';
  }
}

export async function inspectGithubIntelligence(
  apexDomain: string,
  socialLinks: ReconSocialLink[],
  htmlPages: string[],
  options: { signal?: AbortSignal }
): Promise<ReconGithubIntelInfo> {
  const domainLower = apexDomain.toLowerCase().replace(/^www\./, '');
  const rootLabel = domainLower.split('.')[0] || '';
  const linkedHandles = extractGithubHandlesFromLinks(socialLinks, htmlPages);

  const candidates: Array<{ handle: string; fromSiteLink: boolean }> = linkedHandles.map((h) => ({
    handle: h,
    fromSiteLink: true,
  }));

  if (
    rootLabel.length >= 3 &&
    /^[a-z0-9-]+$/.test(rootLabel) &&
    !candidates.some((c) => c.handle === rootLabel)
  ) {
    candidates.push({ handle: rootLabel, fromSiteLink: false });
  }

  const profiles: ReconGithubOrgProfile[] = [];
  let rateLimited = false;

  for (const cand of candidates.slice(0, 3)) {
    if (options.signal?.aborted) break;

    const userResp = await fetchGithubJson<GithubApiUser>(
      `https://api.github.com/users/${encodeURIComponent(cand.handle)}`,
      options.signal
    );
    if (userResp.rateLimited) {
      rateLimited = true;
      break;
    }
    if (!userResp.data || !userResp.data.login) continue;

    const u = userResp.data;
    const blogHost = normalizeHostForMatch(u.blog);
    const emailDomain = (u.email || '').toLowerCase().split('@')[1] || '';
    const bioLower = (u.bio || '').toLowerCase();

    const blogMatches = Boolean(
      blogHost && (blogHost === domainLower || blogHost.endsWith(`.${domainLower}`))
    );
    const emailMatches = Boolean(
      emailDomain && (emailDomain === domainLower || emailDomain.endsWith(`.${domainLower}`))
    );
    const bioMatches = bioLower.includes(domainLower);

    // If the handle was guessed from the domain name (not linked on site), require explicit domain verification!
    if (!cand.fromSiteLink && !blogMatches && !emailMatches && !bioMatches) {
      continue;
    }

    const matchReason = cand.fromSiteLink
      ? blogMatches || emailMatches
        ? 'Link GitHub na stronie WWW + potwierdzona domena w profilu'
        : 'Link do profilu GitHub znaleziony bezpośrednio na stronie WWW'
      : blogMatches
        ? `Zweryfikowana domena WWW w profilu GitHub (${u.blog})`
        : emailMatches
          ? `Zweryfikowany adres e-mail w domenie ${domainLower}`
          : `Wzmianka o domenie ${domainLower} w opisie profilu`;

    const resolvedLogin = (u.login || cand.handle || '').trim();
    if (!resolvedLogin) continue;

    // Fetch public repos (up to 8 most relevant)
    const reposResp = await fetchGithubJson<GithubApiRepo[]>(
      `https://api.github.com/users/${encodeURIComponent(resolvedLogin)}/repos?sort=updated&per_page=15`,
      options.signal
    );
    if (reposResp.rateLimited) {
      rateLimited = true;
    }

    const rawRepos = Array.isArray(reposResp.data) ? reposResp.data : [];
    const sortedRepos = [...rawRepos]
      .sort((a, b) => (b.stargazers_count || 0) - (a.stargazers_count || 0))
      .slice(0, 8);

    const langCount = new Map<string, number>();
    for (const r of rawRepos) {
      if (r.language) {
        langCount.set(r.language, (langCount.get(r.language) || 0) + 1);
      }
    }
    const languages = Array.from(langCount.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([lang]) => lang)
      .slice(0, 8);

    const repos: ReconGithubRepo[] = sortedRepos.map((r) => ({
      name: r.name || '',
      fullName: r.full_name || `${resolvedLogin}/${r.name || ''}`,
      description: (r.description || '').slice(0, 180),
      language: r.language || '',
      stars: r.stargazers_count || 0,
      forks: r.forks_count || 0,
      updatedAt: r.updated_at || '',
      url: r.html_url || `https://github.com/${resolvedLogin}/${r.name || ''}`,
    }));

    profiles.push({
      login: resolvedLogin,
      name: u.name || resolvedLogin,
      type: u.type === 'Organization' ? 'Organization' : 'User',
      bio: (u.bio || '').slice(0, 220),
      website: u.blog || '',
      email: u.email || '',
      location: u.location || '',
      publicRepos: u.public_repos || 0,
      followers: u.followers || 0,
      profileUrl: u.html_url || `https://github.com/${resolvedLogin}`,
      matchReason,
      repos,
      languages,
    });
  }

  return {
    found: profiles.length > 0,
    profiles,
    rateLimited,
    note: rateLimited
      ? 'Przekroczono godzinny limit bezkluczowego API GitHub (60 zapytań/h z jednego IP) — spróbuj ponownie za chwilę.'
      : profiles.length === 0
        ? 'Nie znaleziono potwierdzonej publicznej organizacji ani repozytoriów na GitHubie powiązanych z tą domeną.'
        : undefined,
  };
}
