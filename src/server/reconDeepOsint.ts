import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type {
  ReconDkimSelectorEntry,
  ReconDiscoveredEmail,
  ReconDnsblEntry,
  ReconDocumentMetaEntry,
  ReconDocumentMetaInfo,
  ReconEmailIntelInfo,
  ReconGleifLeiEntry,
  ReconGravatarEntry,
  ReconPgpKeyEntry,
  ReconReputationInfo,
  ReconSaasAndTrackingInfo,
  ReconSaasService,
  ReconTrackingId,
} from '../types.ts';
import { assertPublicHost, normalizeUrlInput } from './safeFetch.ts';

const FREE_EMAIL_PROVIDERS = new Set([
  'gmail.com',
  'googlemail.com',
  'wp.pl',
  'o2.pl',
  'onet.pl',
  'op.pl',
  'poczta.onet.pl',
  'interia.pl',
  'interia.eu',
  'tlen.pl',
  'gazeta.pl',
  'home.pl',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'gmx.de',
]);

const GENERIC_MAILBOX_PREFIXES = new Set([
  'biuro',
  'kontakt',
  'contact',
  'info',
  'office',
  'sekretariat',
  'rekrutacja',
  'kariera',
  'praca',
  'hr',
  'kadry',
  'sprzedaz',
  'sales',
  'handlowy',
  'marketing',
  'pr',
  'media',
  'press',
  'pomoc',
  'support',
  'help',
  'helpdesk',
  'bok',
  'obsluga',
  'reklamacje',
  'zamowienia',
  'sklep',
  'shop',
  'faktury',
  'ksiegowosc',
  'finanse',
  'rodo',
  'iod',
  'odo',
  'privacy',
  'security',
  'abuse',
  'admin',
  'webmaster',
  'noreply',
  'no-reply',
  'hello',
  'team',
  'it',
  'cert',
  'soc',
]);

const COMMON_DKIM_SELECTORS: Array<{ selector: string; hint: string }> = [
  { selector: 'google', hint: 'Google Workspace' },
  { selector: 'selector1', hint: 'Microsoft 365' },
  { selector: 'selector2', hint: 'Microsoft 365' },
  { selector: 'default', hint: 'Serwer własny / cPanel / DirectAdmin' },
  { selector: 'dkim', hint: 'Standardowy DKIM' },
  { selector: 'mail', hint: 'Serwer pocztowy domeny' },
  { selector: 'k1', hint: 'Mailchimp' },
  { selector: 'k2', hint: 'Mailchimp' },
  { selector: 's1', hint: 'SendGrid' },
  { selector: 's2', hint: 'SendGrid' },
  { selector: 'smtp', hint: 'SMTP / Transactional' },
  { selector: 'mandrill', hint: 'Mandrill / Mailchimp Transactional' },
  { selector: 'fm1', hint: 'Fastmail / FreshMail' },
  { selector: 'freshmail', hint: 'FreshMail' },
  { selector: 'ovhmo', hint: 'OVH Mail' },
  { selector: 'zmail', hint: 'Zoho Mail' },
];

const SPF_PROVIDER_SIGNATURES: Array<{
  pattern: RegExp;
  name: string;
  category: string;
}> = [
  { pattern: /_spf\.google\.com|googlemail\.com/i, name: 'Google Workspace', category: 'Poczta i pakiet biurowy' },
  { pattern: /spf\.protection\.outlook\.com|outlook\.com|microsoft\.com/i, name: 'Microsoft 365 / Exchange Online', category: 'Poczta i pakiet biurowy' },
  { pattern: /servers\.mcsv\.net|mailchimp/i, name: 'Mailchimp', category: 'E-mail marketing' },
  { pattern: /freshmail\./i, name: 'FreshMail', category: 'E-mail marketing' },
  { pattern: /getresponse\./i, name: 'GetResponse', category: 'E-mail marketing' },
  { pattern: /sendgrid\.net/i, name: 'SendGrid (Twilio)', category: 'Poczta transakcyjna' },
  { pattern: /amazonses\.com/i, name: 'Amazon SES', category: 'Poczta transakcyjna / Chmura' },
  { pattern: /mailgun\.org/i, name: 'Mailgun', category: 'Poczta transakcyjna' },
  { pattern: /postmarkapp\.com|mtasv\.net/i, name: 'Postmark', category: 'Poczta transakcyjna' },
  { pattern: /hubspotemail\.net|hubspot\.com/i, name: 'HubSpot', category: 'CRM i marketing' },
  { pattern: /salesforce\.com|exacttarget\.com/i, name: 'Salesforce', category: 'CRM i marketing' },
  { pattern: /zendesk\.com/i, name: 'Zendesk', category: 'Obsługa klienta / Helpdesk' },
  { pattern: /freshdesk\.com|freshworks\.com/i, name: 'Freshdesk / Freshworks', category: 'Obsługa klienta / Helpdesk' },
  { pattern: /intercom\.io/i, name: 'Intercom', category: 'Obsługa klienta / Czat' },
  { pattern: /sendinblue\.com|brevo\.com/i, name: 'Brevo (Sendinblue)', category: 'E-mail marketing' },
  { pattern: /klaviyo\.com/i, name: 'Klaviyo', category: 'E-mail marketing' },
  { pattern: /mailjet\.com/i, name: 'Mailjet', category: 'Poczta transakcyjna' },
  { pattern: /sparkpostmail\.com/i, name: 'SparkPost', category: 'Poczta transakcyjna' },
  { pattern: /mailerlite\./i, name: 'MailerLite', category: 'E-mail marketing' },
  { pattern: /salesmanago\./i, name: 'SALESmanago', category: 'Marketing automation' },
  { pattern: /emaillabs\./i, name: 'EmailLabs', category: 'Poczta transakcyjna' },
  { pattern: /ovh\.net/i, name: 'OVHcloud Mail', category: 'Hosting / Poczta' },
  { pattern: /home\.pl/i, name: 'home.pl', category: 'Hosting / Poczta' },
  { pattern: /nazwa\.pl/i, name: 'nazwa.pl', category: 'Hosting / Poczta' },
  { pattern: /cyberfolks\.pl|linuxpl\.com|hekko\.pl/i, name: 'cyber_Folks', category: 'Hosting / Poczta' },
  { pattern: /lh\.pl/i, name: 'LH.pl', category: 'Hosting / Poczta' },
  { pattern: /zoho\./i, name: 'Zoho Mail / CRM', category: 'Poczta i CRM' },
  { pattern: /pphosted\.com|proofpoint\.com/i, name: 'Proofpoint', category: 'Bezpieczeństwo poczty' },
  { pattern: /mimecast\.com/i, name: 'Mimecast', category: 'Bezpieczeństwo poczty' },
  { pattern: /iphmx\.com|cisco\.com/i, name: 'Cisco Secure Email', category: 'Bezpieczeństwo poczty' },
  { pattern: /shopify\.com/i, name: 'Shopify', category: 'E-commerce' },
  { pattern: /pipedrive\.com/i, name: 'Pipedrive', category: 'CRM' },
  { pattern: /atlassian\.net/i, name: 'Atlassian Cloud (Jira / Confluence)', category: 'Narzędzia zespołowe' },
];

const TXT_SAAS_SIGNATURES: Array<{
  pattern: RegExp;
  name: string;
  category: string;
}> = [
  { pattern: /^google-site-verification=/i, name: 'Google Search Console / Workspace', category: 'Analityka i chmura' },
  { pattern: /^MS=ms\d+/i, name: 'Microsoft 365 / Entra ID', category: 'Poczta i tożsamość' },
  { pattern: /^facebook-domain-verification=/i, name: 'Meta Business Suite (Facebook)', category: 'Marketing i reklama' },
  { pattern: /^apple-domain-verification=/i, name: 'Apple Business Manager', category: 'Ekosystem mobilny' },
  { pattern: /^atlassian-domain-verification=/i, name: 'Atlassian (Jira / Confluence / Bitbucket)', category: 'Narzędzia zespołowe' },
  { pattern: /^slack-domain-verification=/i, name: 'Slack', category: 'Komunikacja zespołowa' },
  { pattern: /^miro-verification=/i, name: 'Miro', category: 'Narzędzia zespołowe' },
  { pattern: /^notion-domain-verification=/i, name: 'Notion', category: 'Baza wiedzy' },
  { pattern: /^docusign=/i, name: 'DocuSign', category: 'Podpis elektroniczny' },
  { pattern: /^stripe-verification=/i, name: 'Stripe', category: 'Płatności' },
  { pattern: /^hubspot-developer-verification=|hubspot/i, name: 'HubSpot', category: 'CRM i marketing' },
  { pattern: /^adobe-idp-site-verification=/i, name: 'Adobe Enterprise / Creative Cloud', category: 'Oprogramowanie / SSO' },
  { pattern: /^canva-site-verification=/i, name: 'Canva', category: 'Projektowanie' },
  { pattern: /^figma-domain-verification=/i, name: 'Figma', category: 'Projektowanie' },
  { pattern: /^ZOOM_verify_/i, name: 'Zoom', category: 'Wideokonferencje' },
  { pattern: /^cisco-ci-domain-verification=/i, name: 'Cisco Webex', category: 'Wideokonferencje' },
  { pattern: /^github-domain-verification=|google-gws-recovery/i, name: 'GitHub Enterprise / Org', category: 'Kod źródłowy / DevOps' },
  { pattern: /^have-i-been-pwned-verification=/i, name: 'Have I Been Pwned (monitoring)', category: 'Bezpieczeństwo' },
  { pattern: /^knowbe4-site-verification=/i, name: 'KnowBe4', category: 'Bezpieczeństwo' },
  { pattern: /^postman-domain-verification=/i, name: 'Postman', category: 'DevOps / API' },
  { pattern: /^openai-domain-verification=/i, name: 'OpenAI Enterprise', category: 'Narzędzia AI' },
  { pattern: /^anthropic-domain-verification=/i, name: 'Anthropic Enterprise', category: 'Narzędzia AI' },
  { pattern: /^brevo-code:/i, name: 'Brevo (Sendinblue)', category: 'E-mail marketing' },
  { pattern: /^mailru-verification:|yandex-verification=/i, name: 'Yandex / Mail.ru', category: 'Wyszukiwarki / Analityka' },
  { pattern: /^globalsign-domain-verification=|^digicert-|^entrust/i, name: 'Certyfikaty SSL (GlobalSign/DigiCert)', category: 'Bezpieczeństwo TLS' },
  { pattern: /^_?cloudflare-verify|cf-verify/i, name: 'Cloudflare', category: 'CDN / WAF' },
  { pattern: /^docker-verification=/i, name: 'Docker Hub', category: 'DevOps' },
  { pattern: /^dropbox-domain-verification=/i, name: 'Dropbox Business', category: 'Chmura / Pliki' },
  { pattern: /^box-domain-verification=/i, name: 'Box Enterprise', category: 'Chmura / Pliki' },
  { pattern: /^teamviewer-sso-verification=/i, name: 'TeamViewer SSO', category: 'Zdalny dostęp' },
  { pattern: /^smartsheet-site-validation=/i, name: 'Smartsheet', category: 'Zarządzanie projektami' },
  { pattern: /^webexdomainverification/i, name: 'Cisco Webex', category: 'Wideokonferencje' },
  { pattern: /^onetrust-domain-verification=/i, name: 'OneTrust (RODO / Cookies)', category: 'Prywatność / RODO' },
];

// ---------------------------------------------------------------------------
// Safe bounded network helpers
// ---------------------------------------------------------------------------

async function resolveWithTimeout<T>(promise: Promise<T>, timeoutMs = 2800): Promise<T | null> {
  return new Promise<T | null>((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    promise
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(null);
      });
  });
}

async function safeBoundedFetch(
  rawUrl: string,
  options: {
    timeoutMs: number;
    maxBytes: number;
    method?: 'GET' | 'HEAD';
    accept?: string;
    signal?: AbortSignal;
    checkPublicHost?: boolean;
  }
): Promise<{ ok: boolean; status: number; contentType: string; finalUrl: string; buffer: Buffer } | null> {
  let currentUrl: URL;
  try {
    currentUrl = normalizeUrlInput(rawUrl);
  } catch {
    return null;
  }

  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), options.timeoutMs);
  const onAbort = () => timeoutController.abort();
  options.signal?.addEventListener('abort', onAbort, { once: true });

  try {
    for (let hop = 0; hop <= 3; hop += 1) {
      if (timeoutController.signal.aborted) return null;
      if (options.checkPublicHost !== false) {
        await assertPublicHost(currentUrl);
      }

      const res = await fetch(currentUrl.toString(), {
        method: options.method || 'GET',
        redirect: 'manual',
        signal: timeoutController.signal,
        headers: {
          Accept: options.accept || '*/*',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === 3) return null;
        try {
          const next = new URL(location, currentUrl);
          if (next.protocol !== 'http:' && next.protocol !== 'https:') return null;
          currentUrl = next;
          continue;
        } catch {
          return null;
        }
      }

      if (options.method === 'HEAD') {
        return {
          ok: res.ok,
          status: res.status,
          contentType: res.headers.get('content-type') || '',
          finalUrl: currentUrl.toString(),
          buffer: Buffer.alloc(0),
        };
      }

      const contentLength = Number(res.headers.get('content-length') || '0');
      if (Number.isFinite(contentLength) && contentLength > options.maxBytes) {
        return null;
      }

      const reader = res.body?.getReader();
      let buffer: Buffer;
      if (!reader) {
        const ab = await res.arrayBuffer();
        if (ab.byteLength > options.maxBytes) return null;
        buffer = Buffer.from(ab);
      } else {
        const chunks: Uint8Array[] = [];
        let total = 0;
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            total += value.byteLength;
            if (total > options.maxBytes) {
              timeoutController.abort();
              return null;
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
        buffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
      }

      return {
        ok: res.ok,
        status: res.status,
        contentType: res.headers.get('content-type') || '',
        finalUrl: currentUrl.toString(),
        buffer,
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
  }
}

// ---------------------------------------------------------------------------
// 1. EMAIL INTELLIGENCE: Pattern, Gravatar, OpenPGP WKD/Keyserver, DKIM/MTA-STS/TLS-RPT
// ---------------------------------------------------------------------------

// z-base-32 encoding per OpenPGP WKD specification (RFC draft-koch-openpgp-webkey-service)
const ZBASE32_ALPHABET = 'ybndrfg8ejkmcpqxot1uwisza345h769';

function encodeZBase32(buf: Buffer): string {
  let out = '';
  let bits = 0;
  let value = 0;
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ZBASE32_ALPHABET[(value >>> bits) & 31];
    }
  }
  if (bits > 0) {
    out += ZBASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

export function extractEmailsFromHtml(html: string): string[] {
  const found = new Set<string>();

  // Decode Cloudflare data-cfemail spans
  const cfRegex = /data-cfemail=["']([0-9a-fA-F]{4,})["']/g;
  let cfMatch: RegExpExecArray | null;
  while ((cfMatch = cfRegex.exec(html)) !== null) {
    const hex = cfMatch[1];
    try {
      const key = parseInt(hex.slice(0, 2), 16);
      let decoded = '';
      for (let i = 2; i + 1 < hex.length; i += 2) {
        decoded += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
      }
      if (/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,20}$/.test(decoded)) {
        found.add(decoded.toLowerCase());
      }
    } catch {
      // ignore invalid cfemail
    }
  }

  // Extract mailto: links first
  const mailtoRegex = /mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,20})/gi;
  let m: RegExpExecArray | null;
  while ((m = mailtoRegex.exec(html)) !== null) {
    found.add(m[1].toLowerCase());
  }

  // Strip scripts/styles and scan text for plain email addresses
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const plainRegex = /\b([a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,120}\.[a-zA-Z]{2,18})\b/g;
  let pm: RegExpExecArray | null;
  while ((pm = plainRegex.exec(cleaned)) !== null) {
    const candidate = pm[1].toLowerCase().replace(/^\.+|\.+$/g, '');
    if (
      /\.(png|jpg|jpeg|gif|svg|webp|ico|css|js|woff|woff2|pdf|zip|mp4)$/i.test(candidate) ||
      candidate.includes('..') ||
      candidate.includes('example.com') ||
      candidate.includes('sentry.io') ||
      candidate.includes('wixpress.com')
    ) {
      continue;
    }
    found.add(candidate);
  }

  return Array.from(found).slice(0, 60);
}

function detectEmailNamingPattern(
  emails: ReconDiscoveredEmail[],
  apexDomain: string
): { pattern: string; sampleCount: number } {
  const corporate = emails.filter((e) => !e.isFreeProvider);
  const pool = corporate.filter(
    (e) => e.domain === apexDomain || e.domain.endsWith(`.${apexDomain}`)
  );
  const targetPool = pool.length > 0 ? pool : corporate;

  const personalLocals = targetPool
    .map((e) => e.email.split('@')[0])
    .filter((local) => local && !GENERIC_MAILBOX_PREFIXES.has(local.toLowerCase()));

  if (personalLocals.length === 0) {
    return {
      pattern:
        targetPool.length > 0
          ? 'Wyłącznie adresy funkcyjne / działowe (np. biuro@, kontakt@)'
          : 'Brak wystarczającej liczby adresów do określenia wzorca',
      sampleCount: 0,
    };
  }

  const counts = new Map<string, number>();
  const bump = (label: string) => counts.set(label, (counts.get(label) || 0) + 1);

  for (const local of personalLocals) {
    if (/^[a-z]{2,}\.[a-z]{2,}$/.test(local)) {
      bump('imie.nazwisko@domena');
    } else if (/^[a-z]\.[a-z]{2,}$/.test(local)) {
      bump('i.nazwisko@domena');
    } else if (/^[a-z]{2,}_[a-z]{2,}$/.test(local)) {
      bump('imie_nazwisko@domena');
    } else if (/^[a-z]{2,}-[a-z]{2,}$/.test(local)) {
      bump('imie-nazwisko@domena');
    } else if (/^[a-z]{2,}$/.test(local)) {
      bump('imie@domena (lub pseudonim)');
    } else {
      bump('format niestandardowy / mieszany');
    }
  }

  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  return {
    pattern: sorted[0][0],
    sampleCount: personalLocals.length,
  };
}

async function checkGravatarForEmail(
  email: string,
  signal?: AbortSignal
): Promise<ReconGravatarEntry | null> {
  const normalized = email.trim().toLowerCase();
  const sha256 = crypto.createHash('sha256').update(normalized).digest('hex');

  // 1) Try public Gravatar JSON profile
  const profileRes = await safeBoundedFetch(`https://gravatar.com/${sha256}.json`, {
    timeoutMs: 3500,
    maxBytes: 128_000,
    accept: 'application/json',
    signal,
    checkPublicHost: false,
  });

  if (profileRes?.ok) {
    try {
      const parsed = JSON.parse(profileRes.buffer.toString('utf8')) as {
        entry?: Array<{
          displayName?: string;
          preferredUsername?: string;
          profileUrl?: string;
          thumbnailUrl?: string;
          aboutMe?: string;
        }>;
      };
      const entry = parsed.entry?.[0];
      if (entry) {
        return {
          email: normalized,
          sha256,
          displayName: entry.displayName || entry.preferredUsername || '',
          profileUrl: entry.profileUrl || `https://gravatar.com/${sha256}`,
          avatarUrl: entry.thumbnailUrl || `https://www.gravatar.com/avatar/${sha256}?s=128`,
          about: typeof entry.aboutMe === 'string' ? entry.aboutMe.trim().slice(0, 180) : undefined,
        };
      }
    } catch {
      // ignore parse errors
    }
  }

  // 2) Fallback: check if custom Gravatar avatar exists (d=404 returns 200 only when registered)
  const avatarRes = await safeBoundedFetch(`https://www.gravatar.com/avatar/${sha256}?d=404&s=80`, {
    timeoutMs: 3000,
    maxBytes: 4096,
    method: 'HEAD',
    signal,
    checkPublicHost: false,
  });

  if (avatarRes?.ok && avatarRes.status === 200) {
    return {
      email: normalized,
      sha256,
      displayName: '',
      profileUrl: `https://gravatar.com/${sha256}`,
      avatarUrl: `https://www.gravatar.com/avatar/${sha256}?s=128`,
    };
  }

  return null;
}

async function checkOpenPgpForEmail(
  email: string,
  signal?: AbortSignal
): Promise<ReconPgpKeyEntry | null> {
  const normalized = email.trim().toLowerCase();
  const [local, domain] = normalized.split('@');
  if (!local || !domain) return null;

  // 1) OpenPGP Web Key Directory (WKD Direct method on domain)
  const sha1 = crypto.createHash('sha1').update(local).digest();
  const zHash = encodeZBase32(sha1);
  const wkdUrl = `https://${domain}/.well-known/openpgpkey/hu/${zHash}?l=${encodeURIComponent(local)}`;
  const wkdRes = await safeBoundedFetch(wkdUrl, {
    timeoutMs: 3000,
    maxBytes: 16_000,
    method: 'HEAD',
    signal,
    checkPublicHost: true,
  });
  if (
    wkdRes?.ok &&
    wkdRes.status === 200 &&
    !/text\/html/i.test(wkdRes.contentType)
  ) {
    return {
      email: normalized,
      source: 'WKD',
      keyUrl: wkdUrl,
    };
  }

  // 2) Public keys.openpgp.org VKS lookup
  const vksUrl = `https://keys.openpgp.org/vks/v1/by-email/${encodeURIComponent(normalized)}`;
  const vksRes = await safeBoundedFetch(vksUrl, {
    timeoutMs: 3500,
    maxBytes: 64_000,
    method: 'GET',
    accept: 'application/pgp-keys,text/plain',
    signal,
    checkPublicHost: false,
  });
  if (
    vksRes?.ok &&
    vksRes.status === 200 &&
    vksRes.buffer.toString('utf8', 0, 64).includes('BEGIN PGP PUBLIC KEY BLOCK')
  ) {
    return {
      email: normalized,
      source: 'keys.openpgp.org',
      keyUrl: vksUrl,
    };
  }

  return null;
}

async function inspectDkimSelectors(mailDomain: string): Promise<ReconDkimSelectorEntry[]> {
  const checks = COMMON_DKIM_SELECTORS.map(async ({ selector, hint }) => {
    const fqdn = `${selector}._domainkey.${mailDomain}`;
    const txt = await resolveWithTimeout(dns.resolveTxt(fqdn), 2400);
    if (txt && txt.length > 0) {
      const joined = txt.map((parts) => parts.join('')).join(' ');
      if (/v=DKIM1|p=[A-Za-z0-9+/=]{12,}/i.test(joined)) {
        return {
          selector,
          providerHint: hint,
          recordPreview: joined.slice(0, 140),
        } satisfies ReconDkimSelectorEntry;
      }
    }
    // Some providers (e.g. Microsoft 365 / SendGrid) use CNAME for DKIM
    const cname = await resolveWithTimeout(dns.resolveCname(fqdn), 2000);
    if (cname && cname.length > 0) {
      const target = cname[0];
      const detectedHint = /onmicrosoft\.com/i.test(target)
        ? 'Microsoft 365'
        : /sendgrid\.net/i.test(target)
          ? 'SendGrid'
          : /dkim\.mcsv\.net|mailchimp/i.test(target)
            ? 'Mailchimp'
            : /hubspot/i.test(target)
              ? 'HubSpot'
              : hint;
      return {
        selector,
        providerHint: detectedHint,
        recordPreview: `CNAME -> ${target}`,
      } satisfies ReconDkimSelectorEntry;
    }
    return null;
  });

  const results = await Promise.all(checks);
  return results.filter((r): r is ReconDkimSelectorEntry => r !== null);
}

async function inspectMtaStsAndTlsRpt(
  mailDomain: string,
  signal?: AbortSignal
): Promise<{
  mtaSts: ReconEmailIntelInfo['mtaSts'];
  tlsRpt: ReconEmailIntelInfo['tlsRpt'];
}> {
  const [mtaStsTxt, tlsRptTxt] = await Promise.all([
    resolveWithTimeout(dns.resolveTxt(`_mta-sts.${mailDomain}`), 2500),
    resolveWithTimeout(dns.resolveTxt(`_smtp._tls.${mailDomain}`), 2500),
  ]);

  let dnsFound = false;
  let id = '';
  if (mtaStsTxt) {
    const rec = mtaStsTxt
      .map((p) => p.join(''))
      .find((line) => /^v=STSv1/i.test(line.trim()));
    if (rec) {
      dnsFound = true;
      const idMatch = rec.match(/\bid=([^\s;]+)/i);
      id = idMatch ? idMatch[1] : '';
    }
  }

  let policyFound = false;
  let mode = '';
  let maxAge = '';
  const mxHosts: string[] = [];

  if (dnsFound) {
    const policyRes = await safeBoundedFetch(`https://mta-sts.${mailDomain}/.well-known/mta-sts.txt`, {
      timeoutMs: 3500,
      maxBytes: 16_000,
      accept: 'text/plain',
      signal,
      checkPublicHost: true,
    });
    if (policyRes?.ok) {
      const text = policyRes.buffer.toString('utf8');
      if (/version:\s*STSv1/i.test(text)) {
        policyFound = true;
        for (const rawLine of text.split(/\r?\n/)) {
          const line = rawLine.trim();
          const mMode = line.match(/^mode:\s*(\S+)/i);
          if (mMode) mode = mMode[1];
          const mAge = line.match(/^max_age:\s*(\d+)/i);
          if (mAge) maxAge = `${mAge[1]} s`;
          const mMx = line.match(/^mx:\s*(\S+)/i);
          if (mMx && mxHosts.length < 10) mxHosts.push(mMx[1]);
        }
      }
    }
  }

  let tlsFound = false;
  let tlsRecord = '';
  let tlsRua = '';
  if (tlsRptTxt) {
    const rec = tlsRptTxt
      .map((p) => p.join(''))
      .find((line) => /^v=TLSRPTv1/i.test(line.trim()));
    if (rec) {
      tlsFound = true;
      tlsRecord = rec.slice(0, 220);
      const ruaMatch = rec.match(/\brua=([^\s;]+)/i);
      tlsRua = ruaMatch ? ruaMatch[1] : '';
    }
  }

  return {
    mtaSts: { dnsFound, id, policyFound, mode, maxAge, mxHosts },
    tlsRpt: { found: tlsFound, record: tlsRecord, rua: tlsRua },
  };
}

export function emptyEmailIntel(): ReconEmailIntelInfo {
  return {
    emails: [],
    namingPattern: '',
    namingPatternSampleCount: 0,
    relatedDomains: [],
    gravatars: [],
    pgpKeys: [],
    dkimSelectors: [],
    mtaSts: { dnsFound: false, id: '', policyFound: false, mode: '', maxAge: '', mxHosts: [] },
    tlsRpt: { found: false, record: '', rua: '' },
  };
}

export async function inspectEmailIntelligence(params: {
  discoveredEmails: Array<{ email: string; sourceUrl: string }>;
  mailDomain: string;
  apexDomain: string;
  signal?: AbortSignal;
}): Promise<ReconEmailIntelInfo> {
  const { mailDomain, apexDomain, signal } = params;
  const uniqueMap = new Map<string, ReconDiscoveredEmail>();

  for (const item of params.discoveredEmails) {
    const lower = item.email.trim().toLowerCase();
    const parts = lower.split('@');
    if (parts.length !== 2 || !parts[1]) continue;
    if (uniqueMap.has(lower)) continue;
    const domain = parts[1];
    const isExternalDomain = domain !== apexDomain && !domain.endsWith(`.${apexDomain}`);
    const isFreeProvider = FREE_EMAIL_PROVIDERS.has(domain);
    uniqueMap.set(lower, {
      email: lower,
      domain,
      sourceUrl: item.sourceUrl,
      isExternalDomain,
      isFreeProvider,
    });
  }

  const emails = Array.from(uniqueMap.values()).slice(0, 50);
  const { pattern: namingPattern, sampleCount: namingPatternSampleCount } =
    detectEmailNamingPattern(emails, apexDomain);

  // Related / external domains summary
  const domainCounts = new Map<string, { count: number; isFreeProvider: boolean }>();
  for (const e of emails) {
    if (!e.isExternalDomain) continue;
    const prev = domainCounts.get(e.domain);
    domainCounts.set(e.domain, {
      count: (prev?.count || 0) + 1,
      isFreeProvider: e.isFreeProvider,
    });
  }
  const relatedDomains = Array.from(domainCounts.entries())
    .map(([domain, info]) => ({ domain, count: info.count, isFreeProvider: info.isFreeProvider }))
    .sort((a, b) => b.count - a.count);

  // Prioritize personal emails for Gravatar & OpenPGP checks (max 6 to keep scan fast)
  const sortedForLookup = [...emails].sort((a, b) => {
    const aGen = GENERIC_MAILBOX_PREFIXES.has(a.email.split('@')[0]) ? 1 : 0;
    const bGen = GENERIC_MAILBOX_PREFIXES.has(b.email.split('@')[0]) ? 1 : 0;
    return aGen - bGen;
  });
  const lookupTargets = sortedForLookup.slice(0, 6).map((e) => e.email);

  const [dkimSelectors, mtaTls, gravatarResults, pgpResults] = await Promise.all([
    inspectDkimSelectors(mailDomain),
    inspectMtaStsAndTlsRpt(mailDomain, signal),
    Promise.all(lookupTargets.map((em) => checkGravatarForEmail(em, signal))),
    Promise.all(lookupTargets.map((em) => checkOpenPgpForEmail(em, signal))),
  ]);

  return {
    emails,
    namingPattern,
    namingPatternSampleCount,
    relatedDomains,
    gravatars: gravatarResults.filter((g): g is ReconGravatarEntry => g !== null),
    pgpKeys: pgpResults.filter((p): p is ReconPgpKeyEntry => p !== null),
    dkimSelectors,
    mtaSts: mtaTls.mtaSts,
    tlsRpt: mtaTls.tlsRpt,
  };
}

// ---------------------------------------------------------------------------
// 2. SAAS (SPF RECURSIVE + TXT), TRACKING IDS, OPENID SSO, LLMS.TXT & FAVICON HASH
// ---------------------------------------------------------------------------

export function extractTrackingIdsFromHtml(html: string): ReconTrackingId[] {
  const seen = new Map<string, ReconTrackingId>();
  const add = (provider: string, id: string) => {
    const clean = id.trim();
    if (!clean) return;
    const key = `${provider}|${clean}`;
    if (!seen.has(key)) seen.set(key, { provider, id: clean });
  };

  const patterns: Array<{ provider: string; regex: RegExp }> = [
    { provider: 'Google Tag Manager', regex: /\b(GTM-[A-Z0-9]{5,10})\b/g },
    { provider: 'Google Analytics 4', regex: /['"`\s=?&](G-[A-Z0-9]{8,12})\b/g },
    { provider: 'Google Universal Analytics', regex: /\b(UA-\d{4,10}-\d{1,4})\b/g },
    { provider: 'Google Ads', regex: /\b(AW-\d{8,12})\b/g },
    { provider: 'Google AdSense', regex: /\b(ca-pub-\d{10,20})\b/g },
    { provider: 'Meta Pixel', regex: /fbq\(\s*['"]init['"]\s*,\s*['"](\d{10,20})['"]/gi },
    { provider: 'LinkedIn Insight', regex: /_linkedin_partner_id\s*=\s*['"](\d{5,12})['"]/gi },
    { provider: 'Hotjar', regex: /hjid\s*:\s*(\d{5,10})/gi },
    { provider: 'Microsoft Clarity', regex: /clarity\.ms\/tag\/([a-z0-9]{8,14})/gi },
    { provider: 'TikTok Pixel', regex: /ttq\.load\(\s*['"]([A-Z0-9]{10,24})['"]/gi },
  ];

  for (const { provider, regex } of patterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      add(provider, m[1]);
    }
  }

  return Array.from(seen.values());
}

// MurmurHash3 32-bit signed (matching Shodan's exact `http.favicon.hash` calculation)
function murmurHash3_32(data: Buffer, seed = 0): number {
  const remainder = data.length & 3;
  const bytes = data.length - remainder;
  let h1 = seed >>> 0;
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;
  let i = 0;

  while (i < bytes) {
    let k1 =
      (data[i] & 0xff) |
      ((data[i + 1] & 0xff) << 8) |
      ((data[i + 2] & 0xff) << 16) |
      ((data[i + 3] & 0xff) << 24);
    i += 4;
    k1 = Math.imul(k1, c1);
    k1 = (k1 << 15) | (k1 >>> 17);
    k1 = Math.imul(k1, c2);
    h1 ^= k1;
    h1 = (h1 << 13) | (h1 >>> 19);
    h1 = (Math.imul(h1, 5) + 0xe6546b64) >>> 0;
  }

  let k1 = 0;
  if (remainder === 3) k1 ^= (data[i + 2] & 0xff) << 16;
  if (remainder >= 2) k1 ^= (data[i + 1] & 0xff) << 8;
  if (remainder >= 1) {
    k1 ^= data[i] & 0xff;
    k1 = Math.imul(k1, c1);
    k1 = (k1 << 15) | (k1 >>> 17);
    k1 = Math.imul(k1, c2);
    h1 ^= k1;
  }

  h1 ^= data.length;
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b);
  h1 ^= h1 >>> 13;
  h1 = Math.imul(h1, 0xc2b2ae35);
  h1 ^= h1 >>> 16;
  return h1 | 0; // signed 32-bit int (Shodan convention)
}

function shodanFaviconMmh3(rawFavicon: Buffer): number {
  const b64 = rawFavicon.toString('base64');
  // Shodan uses Python base64.encodebytes() which inserts \n every 76 chars + trailing \n
  const wrapped = `${b64.replace(/(.{76})/g, '$1\n')}${b64.length % 76 === 0 ? '' : '\n'}`;
  return murmurHash3_32(Buffer.from(wrapped, 'ascii'), 0);
}

async function expandSpfRecursively(
  initialSpf: string | null,
  mailDomain: string
): Promise<{ includes: string[]; lookupCount: number }> {
  let rootSpf = initialSpf;
  if (!rootSpf) {
    const txt = await resolveWithTimeout(dns.resolveTxt(mailDomain), 2500);
    if (txt) {
      rootSpf = txt.map((p) => p.join('')).find((r) => /^v=spf1\b/i.test(r.trim())) || null;
    }
  }
  if (!rootSpf) return { includes: [], lookupCount: 0 };

  const includes = new Set<string>();
  const visitedDomains = new Set<string>([mailDomain.toLowerCase()]);
  let lookupCount = 0;

  const parseMechanisms = (spfText: string): string[] => {
    const nextDomains: string[] = [];
    const tokens = spfText.split(/\s+/);
    for (const token of tokens) {
      const incMatch = token.match(/^(?:[+\-~?])?include:([a-z0-9._-]+)/i);
      if (incMatch) {
        lookupCount += 1;
        const dom = incMatch[1].toLowerCase().replace(/\.$/, '');
        includes.add(dom);
        nextDomains.push(dom);
        continue;
      }
      const redMatch = token.match(/^redirect=([a-z0-9._-]+)/i);
      if (redMatch) {
        lookupCount += 1;
        const dom = redMatch[1].toLowerCase().replace(/\.$/, '');
        includes.add(dom);
        nextDomains.push(dom);
        continue;
      }
      if (/^(?:[+\-~?])?(?:a|mx|ptr|exists)(?:[:/]|$)/i.test(token)) {
        lookupCount += 1;
      }
    }
    return nextDomains;
  };

  const level1 = parseMechanisms(rootSpf).slice(0, 8);
  await Promise.all(
    level1.map(async (dom) => {
      if (visitedDomains.has(dom)) return;
      visitedDomains.add(dom);
      const txt = await resolveWithTimeout(dns.resolveTxt(dom), 2000);
      if (!txt) return;
      const childSpf = txt.map((p) => p.join('')).find((r) => /^v=spf1\b/i.test(r.trim()));
      if (childSpf) {
        parseMechanisms(childSpf);
      }
    })
  );

  return { includes: Array.from(includes), lookupCount };
}

function detectSsoProvider(issuer: string): string {
  if (/login\.microsoftonline\.com|sts\.windows\.net/i.test(issuer)) return 'Microsoft Entra ID (Azure AD)';
  if (/okta\.com/i.test(issuer)) return 'Okta';
  if (/auth0\.com/i.test(issuer)) return 'Auth0';
  if (/accounts\.google\.com/i.test(issuer)) return 'Google Identity';
  if (/cognito-idp\./i.test(issuer)) return 'AWS Cognito';
  if (/\/realms\//i.test(issuer)) return 'Keycloak';
  if (/onelogin\.com/i.test(issuer)) return 'OneLogin';
  if (/pingidentity|pingone/i.test(issuer)) return 'Ping Identity';
  return 'Własny / standardowy serwer OpenID Connect';
}

export function emptySaasAndTracking(): ReconSaasAndTrackingInfo {
  return {
    saasServices: [],
    spfIncludes: [],
    spfLookupCount: 0,
    trackingIds: [],
    openidConfig: { found: false, url: '', issuer: '', providerHint: '' },
    llmsTxt: { found: false, url: '', preview: '', length: 0 },
    gpcFound: false,
    changePasswordFound: false,
    favicon: { found: false, url: '', contentType: '', sizeBytes: 0, sha256: '', mmh3: null },
  };
}

export async function inspectSaasAndTracking(params: {
  origin: string;
  mailDomain: string;
  dnsTxt: string[];
  spfRecord: string | null;
  collectedTrackingIds: ReconTrackingId[];
  mainHtml: string;
  signal?: AbortSignal;
}): Promise<ReconSaasAndTrackingInfo> {
  const { origin, mailDomain, dnsTxt, spfRecord, collectedTrackingIds, mainHtml, signal } = params;

  // Fetch TXT if DNS module was turned off
  let effectiveTxt = dnsTxt;
  if (effectiveTxt.length === 0) {
    const rawTxt = await resolveWithTimeout(dns.resolveTxt(mailDomain), 2500);
    if (rawTxt) {
      effectiveTxt = rawTxt.map((p) => p.join(''));
    }
  }

  // Extract favicon hint from main HTML if present
  let faviconCandidateUrl = `${origin}/favicon.ico`;
  if (mainHtml) {
    const favMatch =
      mainHtml.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)["']/i) ||
      mainHtml.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*icon[^"']*["']/i);
    if (favMatch?.[1] && !favMatch[1].startsWith('data:')) {
      try {
        faviconCandidateUrl = new URL(favMatch[1].trim(), origin).toString();
      } catch {
        // keep default /favicon.ico
      }
    }
  }

  const [spfData, oidcRes, llmsRes, gpcRes, chgPwdRes, favRes] = await Promise.all([
    expandSpfRecursively(spfRecord, mailDomain),
    safeBoundedFetch(`${origin}/.well-known/openid-configuration`, {
      timeoutMs: 3500,
      maxBytes: 64_000,
      accept: 'application/json',
      signal,
      checkPublicHost: true,
    }),
    safeBoundedFetch(`${origin}/llms.txt`, {
      timeoutMs: 3500,
      maxBytes: 64_000,
      accept: 'text/plain,text/markdown',
      signal,
      checkPublicHost: true,
    }),
    safeBoundedFetch(`${origin}/.well-known/gpc.json`, {
      timeoutMs: 3000,
      maxBytes: 16_000,
      accept: 'application/json',
      signal,
      checkPublicHost: true,
    }),
    safeBoundedFetch(`${origin}/.well-known/change-password`, {
      timeoutMs: 3000,
      maxBytes: 4096,
      method: 'HEAD',
      signal,
      checkPublicHost: true,
    }),
    safeBoundedFetch(faviconCandidateUrl, {
      timeoutMs: 4000,
      maxBytes: 256_000,
      accept: 'image/*,*/*;q=0.5',
      signal,
      checkPublicHost: true,
    }),
  ]);

  const saasMap = new Map<string, ReconSaasService>();
  const addSaas = (svc: ReconSaasService) => {
    if (!saasMap.has(svc.name)) saasMap.set(svc.name, svc);
  };

  // Match SPF includes -> SaaS services
  for (const inc of spfData.includes) {
    for (const sig of SPF_PROVIDER_SIGNATURES) {
      if (sig.pattern.test(inc)) {
        addSaas({ name: sig.name, category: sig.category, source: 'SPF', evidence: `include:${inc}` });
      }
    }
  }

  // Match DNS TXT verification tokens -> SaaS services
  for (const txtLine of effectiveTxt) {
    const trimmed = txtLine.trim();
    for (const sig of TXT_SAAS_SIGNATURES) {
      if (sig.pattern.test(trimmed)) {
        addSaas({
          name: sig.name,
          category: sig.category,
          source: 'TXT',
          evidence: trimmed.slice(0, 72),
        });
      }
    }
  }

  // Parse OpenID Configuration (SSO)
  let openidConfig: ReconSaasAndTrackingInfo['openidConfig'] = {
    found: false,
    url: `${origin}/.well-known/openid-configuration`,
    issuer: '',
    providerHint: '',
  };
  if (oidcRes?.ok && /json/i.test(oidcRes.contentType)) {
    try {
      const data = JSON.parse(oidcRes.buffer.toString('utf8')) as Record<string, unknown>;
      if (typeof data.issuer === 'string' && data.issuer.startsWith('http')) {
        const providerHint = detectSsoProvider(data.issuer);
        openidConfig = {
          found: true,
          url: oidcRes.finalUrl,
          issuer: data.issuer,
          providerHint,
        };
        addSaas({
          name: providerHint,
          category: 'Tożsamość / SSO (OpenID)',
          source: 'SSO',
          evidence: data.issuer,
        });
      }
    } catch {
      // ignore non-JSON
    }
  }

  // Parse llms.txt (must be plain text/markdown, not an HTML 200 fallback!)
  let llmsTxt: ReconSaasAndTrackingInfo['llmsTxt'] = {
    found: false,
    url: `${origin}/llms.txt`,
    preview: '',
    length: 0,
  };
  if (llmsRes?.ok && llmsRes.buffer.length > 12) {
    const text = llmsRes.buffer.toString('utf8').trim();
    if (!/^<!doctype\s+html|^<html\b/i.test(text)) {
      llmsTxt = {
        found: true,
        url: llmsRes.finalUrl,
        preview: text.slice(0, 380),
        length: text.length,
      };
    }
  }

  // Parse GPC (.well-known/gpc.json)
  let gpcFound = false;
  if (gpcRes?.ok && /json/i.test(gpcRes.contentType)) {
    try {
      const obj = JSON.parse(gpcRes.buffer.toString('utf8')) as Record<string, unknown>;
      if (obj && typeof obj === 'object' && 'gpc' in obj) gpcFound = true;
    } catch {
      // ignore
    }
  }

  const changePasswordFound = Boolean(
    chgPwdRes && (chgPwdRes.status === 200 || (chgPwdRes.status >= 300 && chgPwdRes.status < 400))
  );

  // Parse Favicon hash
  let favicon: ReconSaasAndTrackingInfo['favicon'] = {
    found: false,
    url: faviconCandidateUrl,
    contentType: '',
    sizeBytes: 0,
    sha256: '',
    mmh3: null,
  };
  if (
    favRes?.ok &&
    favRes.buffer.length >= 32 &&
    !/text\/html/i.test(favRes.contentType) &&
    !/^<!doctype\s+html|^<html\b/i.test(favRes.buffer.toString('utf8', 0, 64).trim())
  ) {
    favicon = {
      found: true,
      url: favRes.finalUrl,
      contentType: favRes.contentType.split(';')[0].trim() || 'image/x-icon',
      sizeBytes: favRes.buffer.length,
      sha256: crypto.createHash('sha256').update(favRes.buffer).digest('hex'),
      mmh3: shodanFaviconMmh3(favRes.buffer),
    };
  }

  // Merge tracking IDs from main HTML + crawled pages
  const trackingMap = new Map<string, ReconTrackingId>();
  for (const item of [...extractTrackingIdsFromHtml(mainHtml), ...collectedTrackingIds]) {
    trackingMap.set(`${item.provider}|${item.id}`, item);
  }

  return {
    saasServices: Array.from(saasMap.values()),
    spfIncludes: spfData.includes,
    spfLookupCount: spfData.lookupCount,
    trackingIds: Array.from(trackingMap.values()),
    openidConfig,
    llmsTxt,
    gpcFound,
    changePasswordFound,
    favicon,
  };
}

// ---------------------------------------------------------------------------
// 3. PUBLIC PDF DOCUMENT METADATA EXTRACTION
// ---------------------------------------------------------------------------

function decodePdfStringValue(raw: string): string {
  const trimmed = raw.trim();
  // Hex string <...>
  if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
    const hex = trimmed.slice(1, -1).replace(/\s+/g, '');
    if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return '';
    const buf = Buffer.from(hex, 'hex');
    // UTF-16BE BOM: FE FF
    if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
      let str = '';
      for (let i = 2; i + 1 < buf.length; i += 2) {
        str += String.fromCharCode((buf[i] << 8) | buf[i + 1]);
      }
      return str.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 200);
    }
    return buf.toString('latin1').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 200);
  }

  // Parenthesized literal string (...)
  if (trimmed.startsWith('(') && trimmed.endsWith(')')) {
    let inner = trimmed.slice(1, -1);
    // Unescape PDF octal and backslash escapes
    inner = inner
      .replace(/\\([()\\])/g, '$1')
      .replace(/\\n/g, ' ')
      .replace(/\\r/g, ' ')
      .replace(/\\t/g, ' ')
      .replace(/\\([0-7]{3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)));

    // Check raw UTF-16BE BOM (\xfe\xff)
    if (inner.length >= 2 && inner.charCodeAt(0) === 0xfe && inner.charCodeAt(1) === 0xff) {
      let str = '';
      for (let i = 2; i + 1 < inner.length; i += 2) {
        str += String.fromCharCode((inner.charCodeAt(i) << 8) | inner.charCodeAt(i + 1));
      }
      return str.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 200);
    }
    return inner.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 200);
  }

  return '';
}

function formatPdfDate(raw: string): string {
  const clean = raw.replace(/^D:/i, '').trim();
  const m = clean.match(/^(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return raw.slice(0, 40);
  const [, y, mo = '01', d = '01', h, mi] = m;
  if (h && mi) return `${y}-${mo}-${d} ${h}:${mi}`;
  return `${y}-${mo}-${d}`;
}

function parsePdfMetadataFromBuffer(buf: Buffer): Omit<ReconDocumentMetaEntry, 'url' | 'fileName' | 'fileSizeBytes'> {
  const latin = buf.toString('latin1');
  const extractInfoField = (field: string): string => {
    const regex = new RegExp(`/${field}\\s*(\\((?:\\\\.|[^\\\\)])*\\)|<[0-9a-fA-F\\s]+>)`);
    const m = latin.match(regex);
    return m ? decodePdfStringValue(m[1]) : '';
  };

  let title = extractInfoField('Title');
  let author = extractInfoField('Author');
  let creator = extractInfoField('Creator');
  let producer = extractInfoField('Producer');
  let subject = extractInfoField('Subject');
  let creationDate = extractInfoField('CreationDate');
  let modDate = extractInfoField('ModDate');

  // Also check XMP XML block if present (UTF-8 clean Polish diacritics!)
  const xmpStart = latin.indexOf('<x:xmpmeta');
  const xmpEnd = xmpStart !== -1 ? latin.indexOf('</x:xmpmeta>', xmpStart) : -1;
  if (xmpStart !== -1 && xmpEnd !== -1 && xmpEnd - xmpStart < 120_000) {
    const xmpUtf8 = buf.subarray(xmpStart, xmpEnd + 12).toString('utf8');
    const stripTags = (s: string) =>
      s
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200);

    const xmpTag = (regex: RegExp): string => {
      const m = xmpUtf8.match(regex);
      return m?.[1] ? stripTags(m[1]) : '';
    };

    title = xmpTag(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i) || title;
    author = xmpTag(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i) || author;
    creator = xmpTag(/<xmp:CreatorTool[^>]*>([\s\S]*?)<\/xmp:CreatorTool>/i) || creator;
    producer = xmpTag(/<pdf:Producer[^>]*>([\s\S]*?)<\/pdf:Producer>/i) || producer;
    subject = xmpTag(/<dc:description[^>]*>([\s\S]*?)<\/dc:description>/i) || subject;
    creationDate = xmpTag(/<xmp:CreateDate[^>]*>([\s\S]*?)<\/xmp:CreateDate>/i) || creationDate;
    modDate = xmpTag(/<xmp:ModifyDate[^>]*>([\s\S]*?)<\/xmp:ModifyDate>/i) || modDate;
  }

  return {
    title,
    author,
    creator,
    producer,
    subject,
    creationDate: creationDate ? formatPdfDate(creationDate) : '',
    modDate: modDate ? formatPdfDate(modDate) : '',
  };
}

export function extractPdfLinksFromHtml(html: string, baseUrl: string): string[] {
  const out = new Set<string>();
  const hrefRegex = /href=["']([^"']+\.pdf(?:\?[^"']*)?)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = hrefRegex.exec(html)) !== null) {
    try {
      const resolved = new URL(m[1].trim(), baseUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        out.add(resolved.toString());
      }
    } catch {
      // ignore invalid URL
    }
  }
  return Array.from(out).slice(0, 15);
}

export function emptyDocumentMeta(): ReconDocumentMetaInfo {
  return {
    pdfUrlsFound: 0,
    documents: [],
  };
}

export async function inspectPublicDocuments(params: {
  pdfUrls: string[];
  signal?: AbortSignal;
}): Promise<ReconDocumentMetaInfo> {
  const uniqueUrls = Array.from(new Set(params.pdfUrls));
  if (uniqueUrls.length === 0) {
    return {
      pdfUrlsFound: 0,
      documents: [],
      note: 'Na przeskanowanych stronach nie znaleziono linków do publicznych plików PDF.',
    };
  }

  const targets = uniqueUrls.slice(0, 5);
  const results = await Promise.all(
    targets.map(async (pdfUrl): Promise<ReconDocumentMetaEntry | null> => {
      const res = await safeBoundedFetch(pdfUrl, {
        timeoutMs: 6000,
        maxBytes: 1_500_000,
        accept: 'application/pdf',
        signal: params.signal,
        checkPublicHost: true,
      });
      if (!res?.ok || res.buffer.length < 32) return null;
      // Strict magic-byte verification (%PDF-)
      if (res.buffer.toString('ascii', 0, 5) !== '%PDF-') return null;

      let fileName = 'dokument.pdf';
      try {
        const pathname = new URL(res.finalUrl).pathname;
        fileName = decodeURIComponent(pathname.split('/').pop() || 'dokument.pdf').slice(0, 90);
      } catch {
        // keep default
      }

      const meta = parsePdfMetadataFromBuffer(res.buffer);
      return {
        url: res.finalUrl,
        fileName,
        fileSizeBytes: res.buffer.length,
        ...meta,
      };
    })
  );

  const documents = results.filter((d): d is ReconDocumentMetaEntry => d !== null);
  return {
    pdfUrlsFound: uniqueUrls.length,
    documents,
    note:
      documents.length === 0
        ? 'Znaleziono linki PDF, ale pliki były niedostępne, większe niż 1,5 MB lub nie zwróciły poprawnego nagłówka PDF.'
        : undefined,
  };
}

// ---------------------------------------------------------------------------
// 4. REPUTATION (DNSBL) & GLEIF LEI REGISTRY (KEYLESS)
// ---------------------------------------------------------------------------

async function queryDnsbl(
  queryName: string,
  list: string,
  target: string,
  targetType: 'IP' | 'Domena'
): Promise<ReconDnsblEntry> {
  const res = await resolveWithTimeout(dns.resolve4(queryName), 2400);
  if (!res || res.length === 0) {
    return { list, target, targetType, status: 'clean', detail: 'Brak wpisu na liście blokad' };
  }

  // Spamhaus public resolver query-blocked informational codes (127.255.255.x) — NOT an actual listing!
  if (res.every((ip) => ip.startsWith('127.255.255.'))) {
    return {
      list,
      target,
      targetType,
      status: 'skipped',
      detail: 'Lista ogranicza zapytania z publicznego resolvera DNS (brak oceny)',
    };
  }

  const realHits = res.filter((ip) => ip.startsWith('127.') && !ip.startsWith('127.255.255.'));
  if (realHits.length === 0) {
    return { list, target, targetType, status: 'clean', detail: 'Brak wpisu na liście blokad' };
  }

  return {
    list,
    target,
    targetType,
    status: 'listed',
    detail: `Wykryto wpis (${realHits.join(', ')})`,
  };
}

async function queryGleifLei(
  params: { krsNumbers: string[]; entityNames: string[]; signal?: AbortSignal }
): Promise<ReconGleifLeiEntry[]> {
  const urlsToTry: string[] = [];

  for (const krs of params.krsNumbers.slice(0, 2)) {
    const padded = krs.replace(/\D/g, '').padStart(10, '0');
    if (padded.length === 10) {
      urlsToTry.push(
        `https://api.gleif.org/api/v1/lei-records?filter[entity.registeredAs]=${encodeURIComponent(
          padded
        )}&page[size]=2`
      );
    }
  }

  if (urlsToTry.length === 0) {
    for (const rawName of params.entityNames.slice(0, 1)) {
      const cleaned = rawName.trim();
      if (cleaned.length >= 4 && cleaned.length <= 100) {
        urlsToTry.push(
          `https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=${encodeURIComponent(
            cleaned
          )}&page[size]=2`
        );
      }
    }
  }

  if (urlsToTry.length === 0) return [];

  const foundMap = new Map<string, ReconGleifLeiEntry>();
  for (const url of urlsToTry) {
    const res = await safeBoundedFetch(url, {
      timeoutMs: 4500,
      maxBytes: 256_000,
      accept: 'application/vnd.api+json,application/json',
      signal: params.signal,
      checkPublicHost: false,
    });
    if (!res?.ok) continue;
    try {
      const parsed = JSON.parse(res.buffer.toString('utf8')) as {
        data?: Array<{
          id?: string;
          attributes?: {
            lei?: string;
            entity?: {
              legalName?: { name?: string };
              status?: string;
              jurisdiction?: string;
              legalAddress?: { city?: string; country?: string };
            };
            registration?: {
              status?: string;
              nextRenewalDate?: string;
            };
          };
        }>;
      };
      for (const item of parsed.data || []) {
        const lei = item.attributes?.lei || item.id || '';
        const legalName = item.attributes?.entity?.legalName?.name || '';
        if (!lei || !legalName || foundMap.has(lei)) continue;
        foundMap.set(lei, {
          lei,
          legalName,
          status: item.attributes?.entity?.status || '',
          jurisdiction: item.attributes?.entity?.jurisdiction || '',
          city: item.attributes?.entity?.legalAddress?.city || '',
          country: item.attributes?.entity?.legalAddress?.country || '',
          registrationStatus: item.attributes?.registration?.status || '',
          nextRenewalDate: item.attributes?.registration?.nextRenewalDate
            ? item.attributes.registration.nextRenewalDate.slice(0, 10)
            : '',
          gleifUrl: `https://search.gleif.org/#/record/${encodeURIComponent(lei)}`,
        });
      }
    } catch {
      // ignore parse error
    }
  }

  return Array.from(foundMap.values()).slice(0, 3);
}

export function emptyReputation(): ReconReputationInfo {
  return {
    dnsbl: [],
    listedCount: 0,
    gleifEntries: [],
  };
}

export async function inspectReputationAndGleif(params: {
  primaryIp: string;
  apexDomain: string;
  krsNumbers: string[];
  entityNames: string[];
  signal?: AbortSignal;
}): Promise<ReconReputationInfo> {
  const { primaryIp, apexDomain, krsNumbers, entityNames, signal } = params;

  const dnsblTasks: Array<Promise<ReconDnsblEntry>> = [];

  if (primaryIp && net.isIPv4(primaryIp)) {
    const revIp = primaryIp.split('.').reverse().join('.');
    const ipLists = [
      'zen.spamhaus.org',
      'bl.spamcop.net',
      'b.barracudacentral.org',
      'dnsbl.sorbs.net',
    ];
    for (const list of ipLists) {
      dnsblTasks.push(queryDnsbl(`${revIp}.${list}`, list, primaryIp, 'IP'));
    }
  }

  if (apexDomain) {
    const domainLists = ['dbl.spamhaus.org', 'multi.surbl.org'];
    for (const list of domainLists) {
      dnsblTasks.push(queryDnsbl(`${apexDomain}.${list}`, list, apexDomain, 'Domena'));
    }
  }

  const [dnsbl, gleifEntries] = await Promise.all([
    Promise.all(dnsblTasks),
    queryGleifLei({ krsNumbers, entityNames, signal }),
  ]);

  const listedCount = dnsbl.filter((d) => d.status === 'listed').length;
  return {
    dnsbl,
    listedCount,
    gleifEntries,
  };
}
