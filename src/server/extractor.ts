import { HTMLElement, NodeType, parse, type Node as HtmlNode } from 'node-html-parser';
import {
  DEFAULT_CRAWLER_CONFIG,
  type CrawlDiagnostics,
  type CrawlerConfig,
  type ExtractedContact,
  type ExtractionProgress,
  type ExtractionResult,
  type NameSource,
  type RecipientCategory,
  type ScannedPageInfo,
} from '../types.ts';
import { SessionCookieJar } from './cookieJar.ts';
import {
  getCachedRobotsPolicy,
  isUrlAllowedByRobots,
  parseRobotsTxt,
  setCachedRobotsPolicy,
  type ParsedRobotsPolicy,
} from './robots.ts';
import { deriveApexDomain, inspectCtSubdomains } from './reconExtra.ts';
import {
  isSameSiteHostname,
  normalizeUrlInput,
  SafeFetchError,
  safeFetchHtml,
  sanitizeUserAgent,
  type SafeFetchOptions,
} from './safeFetch.ts';

const EMAIL_REGEX =
  /(?<![a-zA-Z0-9._%+-])[a-zA-Z0-9][a-zA-Z0-9._%+-]{0,63}@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,24}(?![a-zA-Z0-9._%+-])/g;

const OBFUSCATED_EMAIL_REGEX =
  /(?<![a-zA-Z0-9._%+-])([a-zA-Z0-9][a-zA-Z0-9._%+-]{0,63})\s*(?:\[at\]|\(at\)|\{at\}|\[małpa\]|\(małpa\)|\[malpa\]|\(malpa\)|\s+at\s+)\s*([a-zA-Z0-9-]+(?:\s*(?:\.|\[dot\]|\(dot\)|\[kropka\]|\(kropka\))\s*[a-zA-Z0-9-]+)+)/gi;

const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'BR',
  'DD',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'TABLE',
  'TBODY',
  'TD',
  'TFOOT',
  'TH',
  'THEAD',
  'TR',
  'UL',
]);

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'TEMPLATE', 'IFRAME']);

const IGNORED_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'svg',
  'webp',
  'ico',
  'bmp',
  'avif',
  'css',
  'js',
  'mjs',
  'ts',
  'map',
  'woff',
  'woff2',
  'ttf',
  'eot',
  'pdf',
  'zip',
  'mp4',
  'mp3',
  'webm',
]);

const IGNORED_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'domain.com',
  'yourdomain.com',
  'email.com',
  'test.com',
  'sentry.io',
  'sentry-next.wixpress.com',
  'wixpress.com',
  'w3.org',
  'schema.org',
]);

const GENERIC_NON_NAMES = new Set([
  'email',
  'e-mail',
  'mail',
  'adres email',
  'adres e-mail',
  'wyślij',
  'wyslij',
  'wyślij wiadomość',
  'wyslij wiadomosc',
  'wyślij e-mail',
  'napisz',
  'napisz do nas',
  'napisz wiadomość',
  'skontaktuj się',
  'skontaktuj sie',
  'kontakt',
  'contact',
  'contact us',
  'send email',
  'send mail',
  'send message',
  'write to us',
  'click here',
  'kliknij tutaj',
  'kliknij',
  'więcej',
  'wiecej',
  'czytaj więcej',
  'zobacz więcej',
  'tel',
  'telefon',
  'phone',
  'fax',
  'adres',
  'address',
  'strona',
  'www',
  'http',
  'https',
  'home',
  'menu',
  'social',
  'facebook',
  'linkedin',
  'twitter',
  'instagram',
  'youtube',
  'kopiuj',
  'copy',
  'important',
  'uwaga',
  'note',
  'warning',
  'info',
  'help',
  'read more',
  'learn more',
  'see also',
]);

const DEPARTMENT_LOCAL_PARTS: Record<string, string> = {
  biuro: 'Biuro',
  office: 'Biuro',
  kontakt: 'Kontakt ogólny',
  contact: 'Kontakt ogólny',
  info: 'Informacja ogólna',
  informacja: 'Informacja ogólna',
  sekretariat: 'Sekretariat',
  recepcja: 'Recepcja',
  reception: 'Recepcja',
  sprzedaz: 'Dział sprzedaży',
  sales: 'Dział sprzedaży',
  handlowy: 'Dział handlowy',
  handel: 'Dział handlowy',
  oferty: 'Dział ofertowy',
  rekrutacja: 'Rekrutacja i HR',
  kariera: 'Rekrutacja i HR',
  praca: 'Rekrutacja i HR',
  hr: 'Dział HR',
  jobs: 'Rekrutacja',
  careers: 'Rekrutacja',
  marketing: 'Dział marketingu',
  pr: 'PR i komunikacja',
  media: 'Biuro prasowe / Media',
  press: 'Biuro prasowe / Media',
  rzecznik: 'Rzecznik prasowy',
  bok: 'Biuro Obsługi Klienta',
  obsluga: 'Obsługa klienta',
  pomoc: 'Dział wsparcia',
  support: 'Wsparcie techniczne',
  help: 'Pomoc techniczna',
  helpdesk: 'Helpdesk',
  serwis: 'Serwis',
  reklamacje: 'Dział reklamacji',
  faktury: 'Księgowość i faktury',
  ksiegowosc: 'Księgowość',
  finanse: 'Dział finansowy',
  billing: 'Rozliczenia i faktury',
  accounting: 'Księgowość',
  iodo: 'Inspektor Ochrony Danych (RODO)',
  iod: 'Inspektor Ochrony Danych (RODO)',
  rodo: 'Ochrona danych osobowych (RODO)',
  gdpr: 'Ochrona danych (GDPR)',
  privacy: 'Prywatność i dane osobowe',
  dane: 'Ochrona danych osobowych',
  zarzad: 'Zarząd',
  dyrekcja: 'Dyrekcja',
  dyrektor: 'Dyrekcja',
  kierownik: 'Kierownictwo',
  redakcja: 'Redakcja',
  editorial: 'Redakcja',
  sklep: 'Sklep / Zamówienia',
  zamowienia: 'Dział zamówień',
  orders: 'Dział zamówień',
  shop: 'Sklep',
  admin: 'Administracja',
  administracja: 'Administracja',
  webmaster: 'Administrator strony',
  it: 'Dział IT',
  tech: 'Dział techniczny',
  prawne: 'Dział prawny',
  legal: 'Dział prawny',
  kancelaria: 'Kancelaria',
  wspolpraca: 'Współpraca / Partnerstwa',
  partners: 'Partnerstwa',
  hello: 'Kontakt ogólny',
  czesc: 'Kontakt ogólny',
  team: 'Zespół',
  zespol: 'Zespół',
  newsletter: 'Newsletter',
  events: 'Wydarzenia',
  wydarzenia: 'Wydarzenia',
  szkolenia: 'Szkolenia',
  edukacja: 'Edukacja',
  dziekanat: 'Dziekanat',
  rektorat: 'Rektorat',
  biblioteka: 'Biblioteka',
  rejestracja: 'Rejestracja',
  pacjent: 'Obsługa pacjenta',
  gmina: 'Urząd Gminy',
  urzad: 'Urząd',
  um: 'Urząd Miasta',
  ug: 'Urząd Gminy',
};

const ROLE_KEYWORDS = [
  'dyrektor',
  'kierownik',
  'prezes',
  'wiceprezes',
  'członek zarządu',
  'czlonek zarzadu',
  'manager',
  'menedżer',
  'menedzer',
  'specjalista',
  'konsultant',
  'doradca',
  'koordynator',
  'asystent',
  'asystentka',
  'sekretarz',
  'redaktor',
  'dziennikarz',
  'adwokat',
  'radca prawny',
  'notariusz',
  'księgowy',
  'księgowa',
  'analityk',
  'programista',
  'architekt',
  'projektant',
  'inżynier',
  'inzynier',
  'lekarz',
  'doktor',
  'profesor',
  'dziekan',
  'prodziekan',
  'rektor',
  'rzecznik',
  'inspektor',
  'naczelnik',
  'wójt',
  'burmistrz',
  'prezydent',
  'starosta',
  'ceo',
  'cto',
  'cfo',
  'coo',
  'cmo',
  'founder',
  'co-founder',
  'partner',
  'director',
  'head of',
  'lead',
  'chief',
  'vp',
  'officer',
  'engineer',
  'designer',
  'developer',
  'specialist',
  'coordinator',
  'consultant',
  'assistant',
  'editor',
  'dzial',
  'dział',
  'biuro',
  'wydział',
  'wydzial',
  'referat',
  'zespół',
  'zespol',
  'department',
  'division',
];

const SUBPAGE_KEYWORDS: Array<{ pattern: RegExp; score: number }> = [
  { pattern: /\/(kontakt|contact|contact-us|kontakt-z-nami|dane-kontaktowe)(\/|$|\.)/i, score: 100 },
  { pattern: /\/(zespol|zespół|team|nasz-zespol|our-team|ludzie|people|kadra|pracownicy|staff)(\/|$|\.)/i, score: 95 },
  { pattern: /\/(redakcja|dyrekcja|zarzad|zarząd|wladze|kierownictwo|leadership|management)(\/|$|\.)/i, score: 90 },
  { pattern: /\/(biuro|oddzialy|oddziały|placowki|placówki|dzialy|działy|wydzialy|wydziały|departments)(\/|$|\.)/i, score: 85 },
  { pattern: /\/(o-nas|onas|o-firmie|about|about-us|firma|company)(\/|$|\.)/i, score: 70 },
  { pattern: /\/(press|media|biuro-prasowe|dla-mediow|newsroom)(\/|$|\.)/i, score: 65 },
  { pattern: /\/(impressum|imprint|rodo|polityka-prywatnosci|privacy)(\/|$|\.)/i, score: 50 },
  { pattern: /(kontakt|contact|zespol|team|pracownicy|kadra|redakcja|dyrekcja|biuro)/i, score: 45 },
];

const SKIP_SUBPAGE_EXTENSIONS =
  /\.(pdf|jpg|jpeg|png|gif|svg|webp|zip|rar|7z|doc|docx|xls|xlsx|ppt|pptx|mp4|mp3|avi|mov|xml|json|rss|atom|css|js)$/i;

function decodeCfEmail(encoded: string): string | null {
  if (!/^[0-9a-fA-F]{4,}$/.test(encoded) || encoded.length % 2 !== 0) return null;
  const key = parseInt(encoded.slice(0, 2), 16);
  let out = '';
  for (let i = 2; i < encoded.length; i += 2) {
    out += String.fromCharCode(parseInt(encoded.slice(i, i + 2), 16) ^ key);
  }
  return out;
}

function cleanWhitespace(text: string): string {
  return text.replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Extracts readable text from an HTML subtree while preserving newlines across
 * block elements and spaces between sibling elements so adjacent tags never glue together.
 */
function getSpacedText(node: HtmlNode, preserveNewlines = false): string {
  const parts: string[] = [];

  const visit = (n: HtmlNode): void => {
    if (n.nodeType === NodeType.TEXT_NODE) {
      const t = n.text;
      if (t) parts.push(t);
      return;
    }
    if (n.nodeType !== NodeType.ELEMENT_NODE) return;

    const el = n as HTMLElement;
    const tag = (el.tagName || '').toUpperCase();
    if (SKIP_TAGS.has(tag)) return;

    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) parts.push('\n');
    else parts.push(' ');

    for (const child of el.childNodes) {
      visit(child);
    }

    if (isBlock) parts.push('\n');
    else parts.push(' ');
  };

  visit(node);
  const raw = parts.join('').replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ');

  if (preserveNewlines) {
    return raw
      .split('\n')
      .map((line) => line.replace(/[ \t\r]+/g, ' ').trim())
      .filter(Boolean)
      .join('\n');
  }
  return raw.replace(/\s+/g, ' ').trim();
}

function getDirectText(el: HTMLElement): string {
  const chunks: string[] = [];
  for (const child of el.childNodes) {
    if (child.nodeType === NodeType.TEXT_NODE) {
      const t = child.text.trim();
      if (t) chunks.push(t);
    }
  }
  return cleanWhitespace(chunks.join(' '));
}

function normalizeEmail(raw: string): string | null {
  let cleaned = raw.trim().toLowerCase();
  cleaned = cleaned.replace(/^mailto:/i, '');
  const queryIdx = cleaned.indexOf('?');
  if (queryIdx !== -1) cleaned = cleaned.slice(0, queryIdx);
  try {
    cleaned = decodeURIComponent(cleaned).trim();
  } catch {
    // keep cleaned
  }
  cleaned = cleaned.replace(/^[<("'`.,;:[\]]+|[>)"'`.,;:[\]]+$/g, '');

  const match = cleaned.match(EMAIL_REGEX);
  if (!match || match[0] !== cleaned) return null;

  const atIdx = cleaned.indexOf('@');
  const local = cleaned.slice(0, atIdx);
  const domain = cleaned.slice(atIdx + 1);
  if (!local || !domain || domain.length > 253) return null;

  const tld = domain.split('.').pop() || '';
  if (IGNORED_EXTENSIONS.has(tld)) return null;
  if (IGNORED_DOMAINS.has(domain)) return null;
  if (/^[0-9a-f]{24,}$/.test(local)) return null;

  return cleaned;
}

function extractEmailsFromText(text: string): string[] {
  const found = new Set<string>();

  const direct = text.match(EMAIL_REGEX) || [];
  for (const raw of direct) {
    const email = normalizeEmail(raw);
    if (email) found.add(email);
  }

  OBFUSCATED_EMAIL_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = OBFUSCATED_EMAIL_REGEX.exec(text)) !== null) {
    const local = m[1].trim();
    const domainRaw = m[2]
      .replace(/\s*(?:\[dot\]|\(dot\)|\[kropka\]|\(kropka\))\s*/gi, '.')
      .replace(/\s+/g, '');
    const email = normalizeEmail(`${local}@${domainRaw}`);
    if (email) found.add(email);
  }

  return Array.from(found);
}

function cleanCandidateName(raw: string, email: string): string {
  let text = cleanWhitespace(raw);
  if (!text) return '';

  // Remove both direct and obfuscated email occurrences
  const escapedEmail = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  text = text.replace(new RegExp(escapedEmail, 'gi'), ' ');
  text = text.replace(OBFUSCATED_EMAIL_REGEX, ' ');

  // Remove common prefixes
  text = text
    .replace(
      /^(?:wyślij\s+e-?mail\s+do|napisz\s+do|e-?mail\s+do|kontakt\s+z|kontakt\s*[:–—-]|mail\s*[:–—-]|e-?mail\s*[:–—-]|send\s+e-?mail\s+to|email\s+to|contact\s*[:–—-]|osoba\s+kontaktowa\s*[:–—-])\s*/i,
      ''
    )
    .replace(/\b(?:tel\.?|telefon|kom\.?|phone|fax|mob\.?)\s*[:.]?\s*[+\d\s()/-]{6,}/gi, ' ')
    .replace(/https?:\/\/\S+/gi, ' ');

  text = cleanWhitespace(text)
    .replace(/^[:–—\-|•·,.;/\\()[\]]+|[:–—\-|•·,.;/\\()[\]]+$/g, '')
    .trim();

  if (text.length < 2 || text.length > 90) return '';

  const letters = (text.match(/\p{L}/gu) || []).length;
  const digits = (text.match(/\d/g) || []).length;
  if (letters < 2 || digits > letters) return '';
  if (text.includes('@')) return '';

  const words = text.split(/\s+/);
  if (words.length > 9) return '';
  if (/[?!]/.test(text)) return '';
  // Reject broken parenthetical fragments or lowercase sentence clauses
  if ((text.includes('(') && !text.includes(')')) || (!text.includes('(') && text.includes(')'))) {
    return '';
  }
  if (words.length >= 4 && /^[a-ząćęłńóśźż]/.test(text)) return '';

  const lower = text.toLowerCase();
  if (GENERIC_NON_NAMES.has(lower)) return '';

  return text;
}

function looksLikeRole(text: string): boolean {
  const lower = text.toLowerCase();
  return ROLE_KEYWORDS.some((kw) => lower.includes(kw));
}

const NON_PERSON_WORDS = new Set([
  'press',
  'media',
  'information',
  'inquiries',
  'inquiry',
  'questions',
  'general',
  'support',
  'service',
  'services',
  'office',
  'secretariat',
  'contact',
  'contacts',
  'help',
  'security',
  'privacy',
  'legal',
  'billing',
  'sales',
  'marketing',
  'team',
  'group',
  'center',
  'centre',
  'committee',
  'board',
  'foundation',
  'association',
  'consortium',
  'biuro',
  'kontakt',
  'obsługa',
  'obsluga',
  'informacja',
  'informacje',
  'sekretariat',
  'zarząd',
  'zarzad',
  'redakcja',
  'rekrutacja',
  'sprzedaż',
  'sprzedaz',
  'wsparcie',
  'pomoc',
  'dział',
  'dzial',
  'urząd',
  'urzad',
]);

function looksLikePersonName(text: string): boolean {
  const cleaned = text
    .replace(
      /\b(prof\.?|dr\.?|hab\.?|inż\.?|inz\.?|mgr\.?|mec\.?|adw\.?|lek\.?|ks\.?|mr\.?|ms\.?|mrs\.?|phd)\b/gi,
      ''
    )
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 4) return false;
  if (looksLikeRole(cleaned)) return false;
  if (words.some((w) => NON_PERSON_WORDS.has(w.toLowerCase().replace(/[.,:;]+$/, '')))) {
    return false;
  }

  const capitalized = words.filter((w) => /^\p{Lu}[\p{L}'’-]*\.?$/u.test(w)).length;
  return capitalized === words.length;
}

function classifyRecipient(name: string, role: string, email: string): RecipientCategory {
  const local = email.split('@')[0].toLowerCase().replace(/\d+$/, '');
  const baseLocal = local.split(/[._-]/)[0];

  if (DEPARTMENT_LOCAL_PARTS[local] || DEPARTMENT_LOCAL_PARTS[baseLocal]) {
    return name && looksLikePersonName(name) ? 'person' : 'department';
  }

  if (name) {
    if (looksLikePersonName(name)) return 'person';
    if (looksLikeRole(name)) return 'department';
    const parts = local.split(/[._-]/).filter(Boolean);
    if (parts.length === 2 && parts[0].length >= 1 && parts[1].length >= 2) {
      return 'person';
    }
    return role ? 'person' : 'department';
  }

  return 'unknown';
}

function capitalizeWord(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function inferFromEmail(
  email: string,
  siteName: string
): {
  name: string;
  role: string;
  category: RecipientCategory;
  source: NameSource;
  confidence: number;
} {
  const local = email.split('@')[0].toLowerCase();
  const strippedLocal = local.replace(/\d+$/, '');

  if (DEPARTMENT_LOCAL_PARTS[strippedLocal]) {
    const dept = DEPARTMENT_LOCAL_PARTS[strippedLocal];
    const label = siteName ? `${dept} – ${siteName}` : dept;
    return {
      name: label,
      role: dept,
      category: 'department',
      source: 'inferred_from_email',
      confidence: 45,
    };
  }

  const tokens = local.split(/[._-]+/).filter((t) => t.length > 0 && !/^\d+$/.test(t));
  if (tokens.length >= 2) {
    const deptToken = tokens.find((t) => DEPARTMENT_LOCAL_PARTS[t]);
    if (deptToken) {
      const dept = DEPARTMENT_LOCAL_PARTS[deptToken];
      const label = siteName ? `${dept} – ${siteName}` : dept;
      return {
        name: label,
        role: dept,
        category: 'department',
        source: 'inferred_from_email',
        confidence: 42,
      };
    }

    if (tokens.length <= 3 && tokens.every((t) => /^[a-zA-ZąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+$/.test(t))) {
      const formatted = tokens
        .map((t, idx) => (t.length === 1 && idx === 0 ? `${t.toUpperCase()}.` : capitalizeWord(t)))
        .join(' ');
      return {
        name: formatted,
        role: '',
        category: 'person',
        source: 'inferred_from_email',
        confidence: 52,
      };
    }
  }

  if (siteName) {
    return {
      name: siteName,
      role: 'Kontakt ogólny',
      category: 'department',
      source: 'inferred_from_email',
      confidence: 25,
    };
  }

  return {
    name: '',
    role: '',
    category: 'unknown',
    source: 'none',
    confidence: 10,
  };
}

function splitNameAndRole(raw: string): { name: string; role: string } {
  const sepMatch = raw.match(/^(.{3,50}?)\s*(?:[–—|]| - |,\s+)(.{3,60})$/);
  if (sepMatch) {
    const left = sepMatch[1].trim();
    const right = sepMatch[2].trim();
    if (looksLikePersonName(left) && looksLikeRole(right)) {
      return { name: left, role: right };
    }
    if (looksLikeRole(left) && looksLikePersonName(right)) {
      return { name: right, role: left };
    }
    if (looksLikePersonName(left)) {
      return { name: left, role: right };
    }
  }
  return { name: raw, role: '' };
}

interface CandidateEntry {
  email: string;
  recipientName: string;
  role: string;
  category: RecipientCategory;
  nameSource: NameSource;
  confidence: number;
  sourceUrl: string;
  sourcePageTitle: string;
  contextSnippet: string;
}

function mergeCandidate(map: Map<string, CandidateEntry>, next: CandidateEntry): void {
  const existing = map.get(next.email);
  if (!existing) {
    map.set(next.email, next);
    return;
  }

  const nextWins =
    next.confidence > existing.confidence ||
    (next.confidence === existing.confidence &&
      next.recipientName.length > 0 &&
      existing.recipientName.length === 0);

  if (nextWins) {
    map.set(next.email, {
      ...next,
      role: next.role || existing.role,
      contextSnippet: next.contextSnippet || existing.contextSnippet,
    });
  } else if (!existing.role && next.role) {
    existing.role = next.role;
  }
}

function extractSiteName(root: HTMLElement, fallbackHost: string): string {
  const ogSite = cleanWhitespace(
    root.querySelector('meta[property="og:site_name"]')?.getAttribute('content') || ''
  );
  if (ogSite && ogSite.length <= 60) return ogSite;

  const appName = cleanWhitespace(
    root.querySelector('meta[name="application-name"]')?.getAttribute('content') || ''
  );
  if (appName && appName.length <= 60) return appName;

  const title = cleanWhitespace(root.querySelector('title')?.text || '');
  if (title) {
    const parts = title.split(/\s*[|–—•·]\s*|\s+-\s+/);
    const candidate = parts.length > 1 ? parts[parts.length - 1] : parts[0];
    if (candidate && candidate.length >= 2 && candidate.length <= 55) {
      return candidate.trim();
    }
  }

  return fallbackHost.replace(/^www\./i, '');
}

function extractFromJsonLd(
  root: HTMLElement,
  sourceUrl: string,
  pageTitle: string,
  contacts: Map<string, CandidateEntry>
): string {
  let orgNameFromSchema = '';

  const walk = (node: unknown, parentOrgName: string): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, parentOrgName);
      return;
    }

    const obj = node as Record<string, unknown>;
    const typeVal = Array.isArray(obj['@type'])
      ? obj['@type'].map(String).join(' ')
      : String(obj['@type'] || '');

    const rawName =
      typeof obj.name === 'string'
        ? cleanWhitespace(obj.name)
        : typeof obj.givenName === 'string' || typeof obj.familyName === 'string'
          ? cleanWhitespace(`${obj.givenName || ''} ${obj.familyName || ''}`)
          : '';

    let currentOrgName = parentOrgName;
    if (
      /Organization|Corporation|LocalBusiness|EducationalOrganization|GovernmentOrganization/i.test(
        typeVal
      ) &&
      rawName
    ) {
      currentOrgName = rawName;
      if (!orgNameFromSchema) orgNameFromSchema = rawName;
    }

    const jobTitle =
      typeof obj.jobTitle === 'string'
        ? cleanWhitespace(obj.jobTitle)
        : typeof obj.contactType === 'string'
          ? cleanWhitespace(obj.contactType)
          : '';

    if (obj.email) {
      const emailList = Array.isArray(obj.email) ? obj.email : [obj.email];
      for (const rawEmail of emailList) {
        if (typeof rawEmail !== 'string') continue;
        const email = normalizeEmail(rawEmail);
        if (!email) continue;

        const chosenName = cleanCandidateName(rawName || jobTitle || currentOrgName, email);
        const category: RecipientCategory = /Person/i.test(typeVal)
          ? 'person'
          : classifyRecipient(chosenName, jobTitle, email);

        mergeCandidate(contacts, {
          email,
          recipientName: chosenName,
          role: chosenName !== jobTitle ? jobTitle : '',
          category,
          nameSource: chosenName ? 'structured_data' : 'none',
          confidence: chosenName ? 96 : 20,
          sourceUrl,
          sourcePageTitle: pageTitle,
          contextSnippet: [chosenName, jobTitle].filter(Boolean).join(' – ') || email,
        });
      }
    }

    for (const [key, value] of Object.entries(obj)) {
      if (key === '@context' || key === 'email') continue;
      if (value && typeof value === 'object') {
        walk(value, currentOrgName);
      }
    }
  };

  for (const script of root.querySelectorAll('script[type="application/ld+json"]')) {
    const raw = script.text;
    if (!raw) continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      walk(parsed, '');
    } catch {
      // ignore invalid JSON-LD blocks
    }
  }

  return orgNameFromSchema;
}

function getPreviousElementSibling(el: HTMLElement): HTMLElement | null {
  const parent = el.parentNode;
  if (!parent) return null;
  let prev: HTMLElement | null = null;
  for (const child of parent.childNodes) {
    if (child === el) return prev;
    if (child.nodeType === NodeType.ELEMENT_NODE) {
      prev = child as HTMLElement;
    }
  }
  return null;
}

function findIsolatedContainer(startEl: HTMLElement, targetEmail: string): HTMLElement {
  let current: HTMLElement = startEl;
  let best: HTMLElement = startEl;

  for (let depth = 0; depth < 6; depth++) {
    const parent = current.parentNode;
    if (!parent || parent.nodeType !== NodeType.ELEMENT_NODE) break;
    const parentEl = parent as HTMLElement;
    const tag = (parentEl.tagName || '').toLowerCase();
    if (!tag || ['body', 'html', 'main'].includes(tag)) break;

    const spacedText = getSpacedText(parentEl);
    if (spacedText.length > 700) break;

    // Collect all emails inside parentEl using properly spaced text + mailto hrefs
    const emailsInParent = new Set(extractEmailsFromText(spacedText));
    for (const anchor of parentEl.querySelectorAll('a[href]')) {
      const href = anchor.getAttribute('href') || '';
      if (/^mailto:/i.test(href)) {
        const e = normalizeEmail(href);
        if (e) emailsInParent.add(e);
      }
    }

    const otherEmails = Array.from(emailsInParent).filter((e) => e !== targetEmail);
    if (otherEmails.length > 0) {
      break;
    }

    best = parentEl;
    current = parentEl;

    if (['tr', 'li', 'article', 'figure', 'blockquote'].includes(tag)) {
      break;
    }
  }

  return best;
}

function matchesAttrKeyword(el: HTMLElement, keywords: string[]): boolean {
  const cls = (el.getAttribute('class') || '').toLowerCase();
  const prop = (el.getAttribute('itemprop') || '').toLowerCase();
  return keywords.some((kw) => cls.includes(kw) || prop === kw);
}

function extractNameFromContainer(
  container: HTMLElement,
  email: string
): { name: string; role: string; snippet: string; confidence: number } {
  const multilineText = getSpacedText(container, true);
  const fullText = cleanWhitespace(multilineText);
  const snippet = fullText.length > 180 ? `${fullText.slice(0, 177)}...` : fullText;
  const tagName = (container.tagName || '').toLowerCase();

  // 1. Table row strategy: inspect sibling cells in the same <tr>
  if (tagName === 'tr') {
    const cells = container.childNodes
      .filter(
        (n): n is HTMLElement =>
          n.nodeType === NodeType.ELEMENT_NODE &&
          ['td', 'th'].includes(((n as HTMLElement).tagName || '').toLowerCase())
      )
      .map((td) => getSpacedText(td))
      .filter((t) => t && !t.toLowerCase().includes(email));

    let bestName = '';
    let bestRole = '';
    for (const cellText of cells) {
      const cleaned = cleanCandidateName(cellText, email);
      if (!cleaned) continue;
      if (!bestName && looksLikePersonName(cleaned)) {
        bestName = cleaned;
      } else if (!bestName && !looksLikeRole(cleaned)) {
        bestName = cleaned;
      } else if (!bestRole && cleaned !== bestName) {
        bestRole = cleaned;
      }
    }

    if (!bestName && bestRole) {
      bestName = bestRole;
      bestRole = '';
    }
    if (bestName) {
      const split = splitNameAndRole(bestName);
      return {
        name: split.name,
        role: bestRole || split.role,
        snippet,
        confidence: looksLikePersonName(split.name) ? 92 : 80,
      };
    }
  }

  // 2. Semantic elements inside isolated container
  const descendants = container.querySelectorAll('*');
  let foundName = '';
  let foundConfidence = 0;

  const tiers: Array<{ match: (el: HTMLElement) => boolean; score: number }> = [
    {
      match: (el) =>
        (el.getAttribute('itemprop') || '').toLowerCase() === 'name' ||
        /\b(p-name|fn)\b/i.test(el.getAttribute('class') || ''),
      score: 92,
    },
    {
      match: (el) => ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes((el.tagName || '').toLowerCase()),
      score: 90,
    },
    {
      match: (el) =>
        matchesAttrKeyword(el, ['name', 'person', 'author', 'member', 'osoba', 'imie', 'nazwisko']),
      score: 84,
    },
    {
      match: (el) => ['strong', 'b', 'dt', 'figcaption'].includes((el.tagName || '').toLowerCase()),
      score: 80,
    },
  ];

  for (const tier of tiers) {
    for (const el of descendants) {
      if (!tier.match(el)) continue;
      const text = cleanCandidateName(getSpacedText(el), email);
      if (!text) continue;
      foundName = text;
      foundConfidence = tier.score;
      break;
    }
    if (foundName) break;
  }

  // 3. Look for role/position inside the same container
  let foundRole = '';
  for (const el of descendants) {
    const tag = (el.tagName || '').toLowerCase();
    const isExplicitRoleAttr =
      (el.getAttribute('itemprop') || '').toLowerCase() === 'jobtitle' ||
      matchesAttrKeyword(el, [
        'role',
        'position',
        'job',
        'stanowisko',
        'dzial',
        'department',
        'function',
        'title',
      ]);
    const isInlineEmphasis = tag === 'small' || tag === 'em';

    if (!isExplicitRoleAttr && !isInlineEmphasis) continue;
    const text = cleanCandidateName(getSpacedText(el), email);
    if (!text || text.toLowerCase() === foundName.toLowerCase()) continue;
    if (isInlineEmphasis && !looksLikeRole(text) && !/^\p{Lu}/u.test(text)) continue;

    foundRole = text;
    break;
  }

  // 4. Image alt text fallback (common on team cards)
  if (!foundName) {
    for (const img of container.querySelectorAll('img[alt]')) {
      const alt = cleanCandidateName(img.getAttribute('alt') || '', email);
      if (alt && looksLikePersonName(alt)) {
        foundName = alt;
        foundConfidence = 74;
        break;
      }
    }
  }

  // 5. Text lines immediately preceding the email inside the container
  if (!foundName) {
    const lines = multilineText
      .split('\n')
      .map((l) => cleanCandidateName(l, email))
      .filter(Boolean);

    if (lines.length > 0) {
      const personLine = lines.find((l) => looksLikePersonName(l));
      if (personLine) {
        foundName = personLine;
        foundConfidence = 82;
        if (!foundRole) {
          const roleLine = lines.find((l) => l !== personLine && looksLikeRole(l));
          if (roleLine) foundRole = roleLine;
        }
      } else {
        foundName = lines[0];
        foundConfidence = 70;
      }
    }
  }

  // 6. Preceding sibling heading / <dt> before container
  if (!foundName) {
    const prev = getPreviousElementSibling(container);
    if (prev) {
      const prevTag = (prev.tagName || '').toLowerCase();
      if (['h2', 'h3', 'h4', 'h5', 'h6', 'dt', 'strong', 'p'].includes(prevTag)) {
        const prevText = cleanCandidateName(getSpacedText(prev), email);
        if (prevText) {
          foundName = prevText;
          foundConfidence = looksLikePersonName(prevText) ? 76 : 64;
        }
      }
    }
  }

  if (foundName) {
    const split = splitNameAndRole(foundName);
    return {
      name: split.name,
      role: foundRole || split.role,
      snippet,
      confidence: foundConfidence,
    };
  }

  return { name: '', role: foundRole, snippet, confidence: 0 };
}

export function extractContactsFromHtml(
  html: string,
  sourceUrl: string,
  fallbackHost = ''
): {
  pageTitle: string;
  siteName: string;
  contacts: CandidateEntry[];
  discoveredLinks: Array<{ url: string; score: number }>;
  discoveredApiLinks: string[];
} {
  const root = parse(html, {
    comment: false,
    blockTextElements: {
      script: true,
      noscript: true,
      style: true,
      pre: true,
    },
  });

  // Decode Cloudflare email protection elements in place
  for (const el of root.querySelectorAll('[data-cfemail]')) {
    const encoded = el.getAttribute('data-cfemail') || '';
    const decoded = decodeCfEmail(encoded);
    if (decoded) {
      el.set_content(decoded);
    }
  }

  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href') || '';
    if (href.includes('/cdn-cgi/l/email-protection#')) {
      const hash = href.split('#')[1] || '';
      const decoded = decodeCfEmail(hash);
      if (decoded) {
        anchor.setAttribute('href', `mailto:${decoded}`);
        if (/email\s+protected/i.test(anchor.text)) {
          anchor.set_content(decoded);
        }
      }
    }
  }

  const pageTitle =
    cleanWhitespace(root.querySelector('title')?.text || '') || fallbackHost || sourceUrl;
  const contactsMap = new Map<string, CandidateEntry>();

  // 1. JSON-LD extraction before removing scripts
  const schemaOrgName = extractFromJsonLd(root, sourceUrl, pageTitle, contactsMap);
  const siteName = schemaOrgName || extractSiteName(root, fallbackHost);

  // Discover same-site links and advertised public JSON/REST API links
  const discoveredLinks: Array<{ url: string; score: number }> = [];
  const discoveredApiLinks: string[] = [];
  if (sourceUrl && /^https?:\/\//i.test(sourceUrl)) {
    try {
      const base = new URL(sourceUrl);
      const seenLinks = new Set<string>([base.origin + base.pathname.replace(/\/$/, '')]);

      // Check <link> tags for official JSON/WP REST API endpoints
      for (const linkEl of root.querySelectorAll('link[href]')) {
        const rel = (linkEl.getAttribute('rel') || '').toLowerCase();
        const type = (linkEl.getAttribute('type') || '').toLowerCase();
        const href = (linkEl.getAttribute('href') || '').trim();
        if (!href) continue;
        try {
          const resolved = new URL(href, base);
          if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
          if (!isSameSiteHostname(base, resolved)) continue;
          if (rel.includes('api.w.org')) {
            const usersEndpoint = new URL('wp/v2/users?per_page=50', resolved.toString().endsWith('/') ? resolved : `${resolved}/`);
            discoveredApiLinks.push(usersEndpoint.toString());
          } else if (rel.includes('alternate') && type.includes('application/json')) {
            discoveredApiLinks.push(resolved.toString());
          }
        } catch {
          // ignore invalid link href
        }
      }

      for (const a of root.querySelectorAll('a[href]')) {
        const rawHref = (a.getAttribute('href') || '').trim();
        if (
          !rawHref ||
          rawHref.startsWith('#') ||
          /^mailto:/i.test(rawHref) ||
          /^tel:/i.test(rawHref) ||
          /^javascript:/i.test(rawHref)
        ) {
          continue;
        }
        try {
          const resolved = new URL(rawHref, base);
          if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
          if (!isSameSiteHostname(base, resolved)) continue;
          if (SKIP_SUBPAGE_EXTENSIONS.test(resolved.pathname)) continue;
          if (
            /\/(wp-json|wp-admin|wp-login|feed|cart|checkout|koszyk|logowanie|login|signin|register|search|szukaj)(\/|$)/i.test(
              resolved.pathname
            )
          ) {
            continue;
          }

          resolved.hash = '';
          for (const key of Array.from(resolved.searchParams.keys())) {
            if (/^(utm_|fbclid|gclid|mc_cid|mc_eid|ref|source)/i.test(key)) {
              resolved.searchParams.delete(key);
            }
          }
          if (Array.from(resolved.searchParams.keys()).length > 2) continue;

          const canonical =
            resolved.origin + resolved.pathname.replace(/\/$/, '') + resolved.search;
          if (seenLinks.has(canonical)) continue;

          const linkText = getSpacedText(a);
          const combined = `${resolved.pathname} ${linkText}`;
          let bestScore = 0;

          for (const rule of SUBPAGE_KEYWORDS) {
            if (rule.pattern.test(resolved.pathname)) {
              bestScore = Math.max(bestScore, rule.score);
            } else if (rule.pattern.test(combined)) {
              bestScore = Math.max(bestScore, Math.round(rule.score * 0.75));
            }
          }

          if (bestScore === 0) {
            const depth = resolved.pathname.split('/').filter(Boolean).length;
            bestScore = depth <= 1 ? 22 : depth === 2 ? 15 : 8;
            if (resolved.search) bestScore = Math.max(4, bestScore - 6);
          }

          seenLinks.add(canonical);
          discoveredLinks.push({ url: resolved.toString(), score: bestScore });
        } catch {
          // ignore invalid href
        }
      }
    } catch {
      // ignore invalid base url
    }
  }

  // Strip non-visible noise nodes
  for (const noise of root.querySelectorAll('script, style, noscript, svg, template, iframe')) {
    noise.remove();
  }

  // 2. Process all mailto: links
  for (const anchor of root.querySelectorAll('a[href]')) {
    const href = anchor.getAttribute('href') || '';
    if (!/^mailto:/i.test(href)) continue;

    const rawPart = href.replace(/^mailto:/i, '').split('?')[0];
    const parts = rawPart.split(/[,;]+/);

    for (const part of parts) {
      const email = normalizeEmail(part);
      if (!email) continue;

      const anchorText = cleanCandidateName(getSpacedText(anchor), email);
      const ariaOrTitle = cleanCandidateName(
        anchor.getAttribute('aria-label') || anchor.getAttribute('title') || '',
        email
      );

      const container = findIsolatedContainer(anchor, email);
      const fromContainer = extractNameFromContainer(container, email);

      let chosenName = '';
      let chosenRole = fromContainer.role;
      let nameSource: NameSource = 'none';
      let confidence = 0;

      if (anchorText && looksLikePersonName(anchorText)) {
        const split = splitNameAndRole(anchorText);
        chosenName = split.name;
        chosenRole = chosenRole || split.role;
        nameSource = 'link_text';
        confidence = 92;
      } else if (fromContainer.name && fromContainer.confidence >= 74) {
        chosenName = fromContainer.name;
        nameSource = 'page_context';
        confidence = fromContainer.confidence;
      } else if (anchorText) {
        const split = splitNameAndRole(anchorText);
        chosenName = split.name;
        chosenRole = chosenRole || split.role;
        nameSource = 'link_text';
        confidence = 82;
      } else if (ariaOrTitle) {
        const split = splitNameAndRole(ariaOrTitle);
        chosenName = split.name;
        chosenRole = chosenRole || split.role;
        nameSource = 'link_text';
        confidence = 76;
      } else if (fromContainer.name) {
        chosenName = fromContainer.name;
        nameSource = 'page_context';
        confidence = fromContainer.confidence;
      }

      if (chosenName) {
        mergeCandidate(contactsMap, {
          email,
          recipientName: chosenName,
          role: chosenRole,
          category: classifyRecipient(chosenName, chosenRole, email),
          nameSource,
          confidence,
          sourceUrl,
          sourcePageTitle: pageTitle,
          contextSnippet: fromContainer.snippet || anchorText || email,
        });
      } else {
        const inferred = inferFromEmail(email, siteName);
        mergeCandidate(contactsMap, {
          email,
          recipientName: inferred.name,
          role: chosenRole || inferred.role,
          category: inferred.category,
          nameSource: inferred.source,
          confidence: inferred.confidence,
          sourceUrl,
          sourcePageTitle: pageTitle,
          contextSnippet: fromContainer.snippet || email,
        });
      }
    }
  }

  // 3. Scan visible elements whose direct text contains an email or obfuscated pattern
  for (const el of root.querySelectorAll(
    'p, li, td, th, dd, div, span, address, footer, section, article, a'
  )) {
    const ownText = getDirectText(el);
    if (!ownText || (!ownText.includes('@') && !/\b(?:at|małpa|malpa)\b/i.test(ownText))) {
      continue;
    }

    const foundEmails = extractEmailsFromText(ownText);
    for (const email of foundEmails) {
      const container = findIsolatedContainer(el, email);
      const fromContainer = extractNameFromContainer(container, email);

      if (fromContainer.name) {
        mergeCandidate(contactsMap, {
          email,
          recipientName: fromContainer.name,
          role: fromContainer.role,
          category: classifyRecipient(fromContainer.name, fromContainer.role, email),
          nameSource: 'page_context',
          confidence: fromContainer.confidence,
          sourceUrl,
          sourcePageTitle: pageTitle,
          contextSnippet: fromContainer.snippet || ownText.slice(0, 180),
        });
      } else {
        const inferred = inferFromEmail(email, siteName);
        mergeCandidate(contactsMap, {
          email,
          recipientName: inferred.name,
          role: fromContainer.role || inferred.role,
          category: inferred.category,
          nameSource: inferred.source,
          confidence: inferred.confidence,
          sourceUrl,
          sourcePageTitle: pageTitle,
          contextSnippet: fromContainer.snippet || ownText.slice(0, 180),
        });
      }
    }
  }

  // 4. Final sweep on properly block-spaced body text (never concatenating adjacent elements)
  const bodyNode = root.querySelector('body') || root;
  const spacedBody = getSpacedText(bodyNode, true);
  for (const email of extractEmailsFromText(spacedBody)) {
    if (contactsMap.has(email)) continue;
    const inferred = inferFromEmail(email, siteName);
    const lines = spacedBody.split('\n');
    const matchingLine = lines.find((l) => l.toLowerCase().includes(email)) || email;
    mergeCandidate(contactsMap, {
      email,
      recipientName: inferred.name,
      role: inferred.role,
      category: inferred.category,
      nameSource: inferred.source,
      confidence: inferred.confidence,
      sourceUrl,
      sourcePageTitle: pageTitle,
      contextSnippet: matchingLine.slice(0, 180),
    });
  }

  discoveredLinks.sort((a, b) => b.score - a.score);

  return {
    pageTitle,
    siteName,
    contacts: Array.from(contactsMap.values()),
    discoveredLinks,
    discoveredApiLinks: Array.from(new Set(discoveredApiLinks)),
  };
}

export const MAX_ALLOWED_SUBPAGES = 1000;
export const MAX_ALLOWED_CT_SUBDOMAINS = 100;
export const DEFAULT_CT_SUBDOMAINS = 20;
const MAX_QUEUE_SIZE = 5000;
const MAX_PENDING_RETURN = 2500;
const MAX_TOTAL_CRAWL_MS = 360_000; // 6-minute upper bound for large 1000-page runs

const NON_WEB_SUBDOMAIN_LABEL =
  /^(?:mail|smtp|pop|pop3|imap|webmail|mx\d*|ns\d*|dns\d*|autodiscover|autoconfig|cpanel|whm|webdisk|cpcontacts|cpcalendars|ftp|sftp|ssh|vpn|sip|lyncdiscover|msoid|enterpriseregistration|enterpriseenrollment|_dmarc|_domainkey|dkim|spf|cdn\d*|static\d*|img\d*|images\d*|assets\d*|files\d*|s3|ws\d*|staging|dev\d*|test\d*|qa\d*|uat|sandbox|localhost)$/i;

const PRIORITY_WEB_SUBDOMAIN_LABEL =
  /^(?:kontakt|contact|biuro|office|sklep|shop|store|blog|info|o-nas|about|kariera|praca|hr|rekrutacja|pomoc|help|support|press|media|news|aktualnosci|portal|edu|akademia|fundacja|b2b|oferta|serwis|cert|csirt|pl|en|app)$/i;

const VALID_SUBDOMAIN_HOST_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

function prioritizeSubdomainsForEmailScan(
  rawSubdomains: string[],
  primaryHost: string,
  apexDomain: string,
  maxCount: number
): string[] {
  const normApex = apexDomain.toLowerCase().replace(/^www\./, '');
  const normPrimary = primaryHost.toLowerCase().replace(/^www\./, '');
  const deduped = new Map<string, { host: string; score: number }>();

  for (const raw of rawSubdomains) {
    const cleaned = raw.trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '');
    if (!cleaned || cleaned.length > 253 || !VALID_SUBDOMAIN_HOST_RE.test(cleaned)) continue;
    if (cleaned !== normApex && !cleaned.endsWith(`.${normApex}`)) continue;

    const canonical = cleaned.replace(/^www\./, '');
    if (canonical === normPrimary) continue;

    const prefix = canonical === normApex ? '' : canonical.slice(0, -(normApex.length + 1));
    if (prefix) {
      const labels = prefix.split('.');
      if (labels.some((lbl) => NON_WEB_SUBDOMAIN_LABEL.test(lbl))) continue;
    }

    const labels = prefix ? prefix.split('.') : [];
    let score = 30;
    if (canonical === normApex) {
      score = 95;
    } else if (labels.length === 1) {
      score += 20;
      if (PRIORITY_WEB_SUBDOMAIN_LABEL.test(labels[0])) score += 40;
      if (/^[a-z]{2,16}$/.test(labels[0])) score += 10;
    } else {
      score -= Math.min(20, (labels.length - 1) * 10);
      if (labels.some((lbl) => PRIORITY_WEB_SUBDOMAIN_LABEL.test(lbl))) score += 20;
    }
    if (labels.some((lbl) => /\d{3,}|^[0-9a-f]{8,}$/.test(lbl))) score -= 25;

    const existing = deduped.get(canonical);
    if (!existing || score > existing.score || (!cleaned.startsWith('www.') && existing.host.startsWith('www.'))) {
      deduped.set(canonical, { host: canonical, score });
    }
  }

  return Array.from(deduped.values())
    .sort((a, b) => b.score - a.score || a.host.localeCompare(b.host))
    .slice(0, maxCount)
    .map((entry) => entry.host);
}

export function sanitizeCrawlerConfig(raw?: Partial<CrawlerConfig>): CrawlerConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const bool = (val: unknown, fallback: boolean) => (typeof val === 'boolean' ? val : fallback);
  const num = (val: unknown, fallback: number, min: number, max: number) => {
    const parsed = typeof val === 'number' ? val : typeof val === 'string' ? Number(val) : NaN;
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(min, Math.min(max, Math.floor(parsed)));
  };

  return {
    respectRobotsTxt: bool(src.respectRobotsTxt, DEFAULT_CRAWLER_CONFIG.respectRobotsTxt),
    rateLimitEnabled: bool(src.rateLimitEnabled, DEFAULT_CRAWLER_CONFIG.rateLimitEnabled),
    requestDelayMs: num(src.requestDelayMs, DEFAULT_CRAWLER_CONFIG.requestDelayMs, 150, 5000),
    concurrency: num(src.concurrency, DEFAULT_CRAWLER_CONFIG.concurrency, 1, 5),
    retryBackoffEnabled: bool(src.retryBackoffEnabled, DEFAULT_CRAWLER_CONFIG.retryBackoffEnabled),
    circuitBreakerEnabled: bool(
      src.circuitBreakerEnabled,
      DEFAULT_CRAWLER_CONFIG.circuitBreakerEnabled
    ),
    customUserAgentEnabled: bool(
      src.customUserAgentEnabled,
      DEFAULT_CRAWLER_CONFIG.customUserAgentEnabled
    ),
    userAgent:
      typeof src.userAgent === 'string' && src.userAgent.trim()
        ? sanitizeUserAgent(src.userAgent)
        : DEFAULT_CRAWLER_CONFIG.userAgent,
    compressionEnabled: bool(src.compressionEnabled, DEFAULT_CRAWLER_CONFIG.compressionEnabled),
    cookieJarEnabled: bool(src.cookieJarEnabled, DEFAULT_CRAWLER_CONFIG.cookieJarEnabled),
    followRedirects: bool(src.followRedirects, DEFAULT_CRAWLER_CONFIG.followRedirects),
    maxRedirects: num(src.maxRedirects, DEFAULT_CRAWLER_CONFIG.maxRedirects, 0, 10),
    urlNormalizationEnabled: bool(
      src.urlNormalizationEnabled,
      DEFAULT_CRAWLER_CONFIG.urlNormalizationEnabled
    ),
    timeoutsEnabled: bool(src.timeoutsEnabled, DEFAULT_CRAWLER_CONFIG.timeoutsEnabled),
    connectTimeoutMs: num(src.connectTimeoutMs, DEFAULT_CRAWLER_CONFIG.connectTimeoutMs, 3000, 15000),
    readTimeoutMs: num(src.readTimeoutMs, DEFAULT_CRAWLER_CONFIG.readTimeoutMs, 3000, 20000),
    apiDiscoveryEnabled: bool(src.apiDiscoveryEnabled, DEFAULT_CRAWLER_CONFIG.apiDiscoveryEnabled),
  };
}

export interface ExtractionRunOptions {
  signal?: AbortSignal;
  excludeUrls?: string[];
  seedUrls?: string[];
  scanCtSubdomains?: boolean;
  maxCtSubdomains?: number;
  crawlerConfig?: Partial<CrawlerConfig>;
  onProgress?: (progress: ExtractionProgress, partialResult?: ExtractionResult) => void;
}

function canonicalizeUrl(rawUrl: string, normalizeTracking: boolean): string {
  try {
    const u = new URL(rawUrl);
    u.hash = '';
    if (normalizeTracking) {
      for (const key of Array.from(u.searchParams.keys())) {
        if (/^(utm_|fbclid|gclid|mc_cid|mc_eid|ref|source)/i.test(key)) {
          u.searchParams.delete(key);
        }
      }
      u.searchParams.sort();
      return u.origin.toLowerCase() + u.pathname.replace(/\/$/, '') + u.search;
    }
    return u.origin.toLowerCase() + u.pathname + u.search;
  } catch {
    return rawUrl;
  }
}

function sortContacts(map: Map<string, CandidateEntry>): ExtractedContact[] {
  return Array.from(map.values()).sort((a, b) => {
    if (a.category === 'person' && b.category !== 'person') return -1;
    if (a.category !== 'person' && b.category === 'person') return 1;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return a.email.localeCompare(b.email, 'pl');
  });
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function getPendingUrlsSnapshot(
  queueMap: Map<string, { url: string; score: number }>
): string[] {
  return Array.from(queueMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_PENDING_RETURN)
    .map((item) => item.url);
}

function extractContactsFromJsonPayload(
  payload: unknown,
  sourceUrl: string,
  siteName: string,
  contactsMap: Map<string, CandidateEntry>
): number {
  let added = 0;
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const rawName =
      typeof obj.name === 'string'
        ? cleanWhitespace(obj.name)
        : typeof obj.display_name === 'string'
          ? cleanWhitespace(obj.display_name)
          : '';
    const rawRole =
      typeof obj.jobTitle === 'string'
        ? cleanWhitespace(obj.jobTitle)
        : typeof obj.role === 'string'
          ? cleanWhitespace(obj.role)
          : typeof obj.description === 'string' && obj.description.length <= 80
            ? cleanWhitespace(obj.description)
            : '';

    for (const [key, val] of Object.entries(obj)) {
      if (typeof val === 'string') {
        const emails = extractEmailsFromText(val);
        for (const email of emails) {
          const had = contactsMap.has(email);
          const candidateName = cleanCandidateName(rawName, email) || inferFromEmail(email, siteName).name;
          mergeCandidate(contactsMap, {
            email,
            recipientName: candidateName,
            role: cleanCandidateName(rawRole, email),
            category: classifyRecipient(candidateName, rawRole, email),
            nameSource: 'api_endpoint',
            confidence: rawName ? 94 : 65,
            sourceUrl,
            sourcePageTitle: `API (${new URL(sourceUrl).pathname})`,
            contextSnippet: `${key}: ${val}`.slice(0, 180),
          });
          if (!had) added += 1;
        }
      } else if (val && typeof val === 'object') {
        walk(val);
      }
    }
  };

  walk(payload);
  return added;
}

function extractContactsFromSecurityTxt(
  rawText: string,
  sourceUrl: string,
  siteName: string,
  contactsMap: Map<string, CandidateEntry>
): number {
  let added = 0;
  for (const line of rawText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!/^contact\s*:/i.test(trimmed)) continue;
    const emails = extractEmailsFromText(trimmed);
    for (const email of emails) {
      const had = contactsMap.has(email);
      const label = siteName
        ? `Zespół bezpieczeństwa (security.txt) – ${siteName}`
        : 'Zespół bezpieczeństwa (security.txt)';
      mergeCandidate(contactsMap, {
        email,
        recipientName: label,
        role: 'Bezpieczeństwo / Security',
        category: 'department',
        nameSource: 'api_endpoint',
        confidence: 88,
        sourceUrl,
        sourcePageTitle: 'security.txt',
        contextSnippet: trimmed.slice(0, 180),
      });
      if (!had) added += 1;
    }
  }
  return added;
}

export async function runWebsiteExtraction(
  rawUrl: string,
  crawlSubpages: boolean,
  maxSubpages: number,
  options?: ExtractionRunOptions
): Promise<ExtractionResult> {
  const startedAt = Date.now();
  const config = sanitizeCrawlerConfig(options?.crawlerConfig);
  const normalizedTarget = normalizeUrlInput(rawUrl);
  const clampedSubpages = crawlSubpages
    ? Math.max(
        0,
        Math.min(
          MAX_ALLOWED_SUBPAGES,
          Math.floor(Number.isFinite(maxSubpages) ? maxSubpages : 30)
        )
      )
    : 0;

  const signal = options?.signal;
  const onProgress = options?.onProgress;

  const effectiveUserAgent = config.customUserAgentEnabled
    ? config.userAgent
    : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

  const cookieJar = config.cookieJarEnabled ? new SessionCookieJar() : null;

  const diagnostics: CrawlDiagnostics = {
    robotsChecked: false,
    robotsFound: false,
    robotsCrawlDelayMs: null,
    robotsBlockedCount: 0,
    retriesPerformed: 0,
    circuitBreakerTripped: false,
    cookiesStored: 0,
    apiEndpointsChecked: 0,
    apiEmailsFound: 0,
    ctSubdomainsFound: 0,
    ctSubdomainsScanned: 0,
    ctSubdomainsActive: 0,
    ctSubdomainEmailsFound: 0,
  };
  let ctSubdomainsDiscovered: string[] = [];

  const makeFetchOptions = (
    expectMode: 'html' | 'json' | 'text' = 'html'
  ): SafeFetchOptions => ({
    signal,
    userAgent: effectiveUserAgent,
    compressionEnabled: config.compressionEnabled,
    cookieJar,
    followRedirects: config.followRedirects,
    maxRedirects: config.maxRedirects,
    connectTimeoutMs: config.timeoutsEnabled ? config.connectTimeoutMs : 15_000,
    readTimeoutMs: config.timeoutsEnabled ? config.readTimeoutMs : 20_000,
    retryBackoffEnabled: config.retryBackoffEnabled,
    expectMode,
    onRetry: () => {
      diagnostics.retriesPerformed += 1;
    },
  });

  const warnings: string[] = [];
  const pagesScanned: ScannedPageInfo[] = [];
  const mergedContacts = new Map<string, CandidateEntry>();

  // 1. robots.txt fetch & cache (RFC 9309)
  let robotsPolicy: ParsedRobotsPolicy | null = null;
  if (config.respectRobotsTxt) {
    diagnostics.robotsChecked = true;
    const origin = normalizedTarget.origin;
    const cached = getCachedRobotsPolicy(origin, effectiveUserAgent);
    if (cached) {
      robotsPolicy = cached;
      diagnostics.robotsFound = cached.found;
      diagnostics.robotsCrawlDelayMs = cached.crawlDelayMs;
    } else {
      onProgress?.({
        scannedPages: 0,
        targetPages: Math.max(1, 1 + clampedSubpages),
        discoveredQueue: 0,
        batchIndex: 0,
        batchSize: config.concurrency,
        emailsFound: 0,
        namedFound: 0,
        currentUrls: [`${origin}/robots.txt`],
        elapsedMs: Date.now() - startedAt,
        phase: 'robots',
        statusNote: 'Sprawdzanie reguł robots.txt...',
      });
      try {
        const robotsRes = await safeFetchHtml(`${origin}/robots.txt`, {
          ...makeFetchOptions('text'),
          connectTimeoutMs: Math.min(5_000, config.connectTimeoutMs),
          readTimeoutMs: Math.min(5_000, config.readTimeoutMs),
          retryBackoffEnabled: false,
        });
        robotsPolicy = parseRobotsTxt(robotsRes.html, origin, effectiveUserAgent);
        diagnostics.robotsFound = true;
        diagnostics.robotsCrawlDelayMs = robotsPolicy.crawlDelayMs;
        setCachedRobotsPolicy(origin, effectiveUserAgent, robotsPolicy);
      } catch {
        robotsPolicy = {
          origin,
          found: false,
          fetchedAt: Date.now(),
          rules: [],
          crawlDelayMs: null,
          sitemaps: [],
        };
        setCachedRobotsPolicy(origin, effectiveUserAgent, robotsPolicy);
      }
    }

    if (!isUrlAllowedByRobots(robotsPolicy, normalizedTarget)) {
      diagnostics.robotsBlockedCount += 1;
      warnings.push(
        `Plik robots.txt tej witryny zabrania automatycznego skanowania ścieżki „${normalizedTarget.pathname}”. Możesz ręcznie skopiować zawartość strony i użyć zakładki „Wklej tekst / HTML”.`
      );
      return {
        targetUrl: normalizedTarget.toString(),
        finalUrl: normalizedTarget.toString(),
        siteName: normalizedTarget.hostname.replace(/^www\./i, ''),
        scannedAt: new Date().toISOString(),
        durationMs: Date.now() - startedAt,
        pagesScanned: [],
        contacts: [],
        warnings,
        pendingUrls: [],
        skippedAlreadyScanned: 0,
        diagnostics,
      };
    }
  }

  // Compute effective per-domain Rate Limiter delay & concurrency
  const robotsDelayMs = robotsPolicy?.crawlDelayMs ?? 0;
  const effectiveDelayMs = config.rateLimitEnabled
    ? Math.max(config.requestDelayMs, robotsDelayMs)
    : Math.max(140, robotsDelayMs);
  const effectiveBatchSize =
    robotsDelayMs > 0 || (config.rateLimitEnabled && config.requestDelayMs >= 1000)
      ? 1
      : config.rateLimitEnabled
        ? config.concurrency
        : 5;

  // Pre-populate visited set with previously scanned URLs
  const visited = new Set<string>();
  let skippedAlreadyScanned = 0;
  if (Array.isArray(options?.excludeUrls)) {
    for (const rawEx of options.excludeUrls.slice(0, 5000)) {
      if (typeof rawEx === 'string' && rawEx.length <= 2048) {
        visited.add(canonicalizeUrl(rawEx, config.urlNormalizationEnabled));
      }
    }
  }

  const queueMap = new Map<string, { url: string; score: number }>();
  const enqueueLinks = (links: Array<{ url: string; score: number }>, baseForCheck: URL) => {
    for (const link of links) {
      if (queueMap.size >= MAX_QUEUE_SIZE) break;
      let parsed: URL;
      try {
        parsed = new URL(link.url);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
        if (!isSameSiteHostname(baseForCheck, parsed)) continue;
        if (SKIP_SUBPAGE_EXTENSIONS.test(parsed.pathname)) continue;
      } catch {
        continue;
      }

      if (config.respectRobotsTxt && !isUrlAllowedByRobots(robotsPolicy, parsed)) {
        diagnostics.robotsBlockedCount += 1;
        continue;
      }

      const canon = canonicalizeUrl(link.url, config.urlNormalizationEnabled);
      if (visited.has(canon)) {
        skippedAlreadyScanned += 1;
        continue;
      }
      const existing = queueMap.get(canon);
      if (!existing || link.score > existing.score) {
        queueMap.set(canon, { url: link.url, score: link.score });
      }
    }
  };

  if (crawlSubpages && Array.isArray(options?.seedUrls)) {
    const validatedSeeds: Array<{ url: string; score: number }> = [];
    for (let i = 0; i < Math.min(options.seedUrls.length, MAX_PENDING_RETURN); i++) {
      const candidate = options.seedUrls[i];
      if (typeof candidate !== 'string' || candidate.length > 2048) continue;
      validatedSeeds.push({ url: candidate, score: Math.max(10, 90 - Math.floor(i / 20)) });
    }
    enqueueLinks(validatedSeeds, normalizedTarget);
  }

  const targetCanon = canonicalizeUrl(normalizedTarget.toString(), config.urlNormalizationEnabled);
  const targetAlreadyVisited = visited.has(targetCanon);
  let finalUrlStr = normalizedTarget.toString();
  let finalParsed = normalizedTarget;
  let siteName = normalizedTarget.hostname.replace(/^www\./i, '');
  const discoveredApiUrls = new Set<string>();

  const skipEntryFetch = targetAlreadyVisited && crawlSubpages && queueMap.size > 0;

  if (targetAlreadyVisited && !crawlSubpages) {
    warnings.push(
      'Ten adres został już wcześniej przeskanowany. Włącz opcję przeszukiwania podstron lub odznacz pomijanie odwiedzonych adresów, aby przeskanować ponownie.'
    );
    diagnostics.cookiesStored = cookieJar?.size ?? 0;
    return {
      targetUrl: normalizedTarget.toString(),
      finalUrl: finalUrlStr,
      siteName,
      scannedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      pagesScanned: [],
      contacts: [],
      warnings,
      pendingUrls: getPendingUrlsSnapshot(queueMap),
      skippedAlreadyScanned: visited.size,
      diagnostics,
    };
  }

  if (!skipEntryFetch) {
    onProgress?.({
      scannedPages: 0,
      targetPages: Math.max(1, 1 + clampedSubpages),
      discoveredQueue: queueMap.size,
      batchIndex: 0,
      batchSize: effectiveBatchSize,
      emailsFound: 0,
      namedFound: 0,
      currentUrls: [normalizedTarget.toString()],
      elapsedMs: Date.now() - startedAt,
      phase: 'entry',
      statusNote: 'Pobieranie strony głównej...',
    });

    const primaryFetch = await safeFetchHtml(
      normalizedTarget.toString(),
      makeFetchOptions('html')
    );
    finalUrlStr = primaryFetch.finalUrl;
    finalParsed = new URL(primaryFetch.finalUrl);
    const primaryParsed = extractContactsFromHtml(
      primaryFetch.html,
      primaryFetch.finalUrl,
      finalParsed.hostname
    );
    siteName = primaryParsed.siteName;

    visited.add(targetCanon);
    visited.add(canonicalizeUrl(primaryFetch.finalUrl, config.urlNormalizationEnabled));

    for (const apiUrl of primaryParsed.discoveredApiLinks) {
      discoveredApiUrls.add(apiUrl);
    }

    if (!targetAlreadyVisited) {
      for (const contact of primaryParsed.contacts) {
        mergeCandidate(mergedContacts, contact);
      }

      pagesScanned.push({
        url: primaryFetch.finalUrl,
        title: primaryParsed.pageTitle,
        status: 'ok',
        emailsFound: primaryParsed.contacts.length,
      });
    } else {
      skippedAlreadyScanned += 1;
    }

    if (clampedSubpages > 0) {
      enqueueLinks(primaryParsed.discoveredLinks, finalParsed);
    }
  } else {
    skippedAlreadyScanned += 1;
  }

  // 2. Public API Discovery Layer (security.txt + advertised JSON/WP-REST endpoints)
  if (config.apiDiscoveryEnabled && !signal?.aborted) {
    const securityTxtUrl = `${finalParsed.origin}/.well-known/security.txt`;
    const apiCandidates: Array<{ url: string; kind: 'security' | 'json' }> = [];

    try {
      const secParsed = new URL(securityTxtUrl);
      if (!config.respectRobotsTxt || isUrlAllowedByRobots(robotsPolicy, secParsed)) {
        apiCandidates.push({ url: securityTxtUrl, kind: 'security' });
      }
    } catch {
      // ignore
    }

    for (const apiUrl of Array.from(discoveredApiUrls).slice(0, 3)) {
      try {
        const parsedApi = new URL(apiUrl);
        if (!isSameSiteHostname(finalParsed, parsedApi)) continue;
        if (config.respectRobotsTxt && !isUrlAllowedByRobots(robotsPolicy, parsedApi)) {
          diagnostics.robotsBlockedCount += 1;
          continue;
        }
        apiCandidates.push({ url: apiUrl, kind: 'json' });
      } catch {
        // ignore
      }
    }

    if (apiCandidates.length > 0) {
      onProgress?.({
        scannedPages: pagesScanned.length,
        targetPages: Math.max(pagesScanned.length, pagesScanned.length + Math.min(clampedSubpages, queueMap.size)),
        discoveredQueue: queueMap.size,
        batchIndex: 0,
        batchSize: effectiveBatchSize,
        emailsFound: mergedContacts.size,
        namedFound: Array.from(mergedContacts.values()).filter((c) => c.recipientName.trim()).length,
        currentUrls: apiCandidates.map((c) => c.url),
        elapsedMs: Date.now() - startedAt,
        phase: 'api',
        statusNote: 'Sprawdzanie publicznych endpointów API / security.txt...',
      });

      for (const candidate of apiCandidates) {
        if (signal?.aborted) break;
        diagnostics.apiEndpointsChecked += 1;
        try {
          const res = await safeFetchHtml(candidate.url, {
            ...makeFetchOptions(candidate.kind === 'json' ? 'json' : 'text'),
            connectTimeoutMs: Math.min(5_000, config.connectTimeoutMs),
            readTimeoutMs: Math.min(5_000, config.readTimeoutMs),
            retryBackoffEnabled: false,
          });

          if (candidate.kind === 'security') {
            diagnostics.apiEmailsFound += extractContactsFromSecurityTxt(
              res.html,
              res.finalUrl,
              siteName,
              mergedContacts
            );
          } else {
            try {
              const parsedJson: unknown = JSON.parse(res.html);
              diagnostics.apiEmailsFound += extractContactsFromJsonPayload(
                parsedJson,
                res.finalUrl,
                siteName,
                mergedContacts
              );
            } catch {
              // ignore non-JSON payload
            }
          }
        } catch {
          // Public endpoint not present (404 etc.) — expected for most sites
        }
      }
    }
  }

  const buildSnapshot = (stoppedEarly = false): ExtractionResult => {
    diagnostics.cookiesStored = cookieJar?.size ?? 0;
    const contacts = sortContacts(mergedContacts);
    return {
      targetUrl: normalizedTarget.toString(),
      finalUrl: finalUrlStr,
      siteName,
      scannedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      pagesScanned: [...pagesScanned],
      contacts,
      warnings: [...warnings],
      stoppedEarly,
      pendingUrls: getPendingUrlsSnapshot(queueMap),
      skippedAlreadyScanned,
      diagnostics: { ...diagnostics },
      ctSubdomainsDiscovered: ctSubdomainsDiscovered.length > 0 ? [...ctSubdomainsDiscovered] : undefined,
    };
  };

  const countNamed = () => {
    let n = 0;
    for (const c of mergedContacts.values()) {
      if (c.recipientName.trim()) n++;
    }
    return n;
  };

  // 2B. Certificate Transparency (crt.sh) Subdomain Email Discovery
  const scanCtSubdomains = options?.scanCtSubdomains === true;
  const maxCtSubdomains = Math.max(
    0,
    Math.min(
      MAX_ALLOWED_CT_SUBDOMAINS,
      Math.floor(
        typeof options?.maxCtSubdomains === 'number' && Number.isFinite(options.maxCtSubdomains)
          ? options.maxCtSubdomains
          : DEFAULT_CT_SUBDOMAINS
      )
    )
  );

  if (scanCtSubdomains && maxCtSubdomains > 0 && !signal?.aborted) {
    const apexDomain = deriveApexDomain(finalParsed.hostname);
    if (apexDomain && apexDomain.includes('.')) {
      onProgress?.(
        {
          scannedPages: pagesScanned.length,
          targetPages: Math.max(pagesScanned.length + 1, pagesScanned.length + clampedSubpages),
          discoveredQueue: queueMap.size,
          batchIndex: 0,
          batchSize: effectiveBatchSize,
          emailsFound: mergedContacts.size,
          namedFound: countNamed(),
          currentUrls: [`crt.sh: *.${apexDomain}`],
          elapsedMs: Date.now() - startedAt,
          phase: 'subdomains',
          statusNote: `Wyszukiwanie subdomen *.${apexDomain} w crt.sh...`,
        },
        pagesScanned.length > 0 ? buildSnapshot(false) : undefined
      );

      try {
        const ctInfo = await inspectCtSubdomains(apexDomain, signal);
        if (ctInfo.available && ctInfo.subdomains.length > 0 && !signal?.aborted) {
          ctSubdomainsDiscovered = ctInfo.subdomains.slice(0, 150);
          diagnostics.ctSubdomainsFound = ctInfo.totalUniqueSubdomains;

          const prioritizedSubs = prioritizeSubdomainsForEmailScan(
            ctInfo.subdomains,
            finalParsed.hostname,
            apexDomain,
            maxCtSubdomains
          ).filter((sub) => {
            const subCanon = canonicalizeUrl(`https://${sub}/`, config.urlNormalizationEnabled);
            return !visited.has(subCanon);
          });

          const subBatchSize = Math.min(5, Math.max(3, config.concurrency));
          for (let offset = 0; offset < prioritizedSubs.length; offset += subBatchSize) {
            if (signal?.aborted) break;
            if (Date.now() - startedAt > MAX_TOTAL_CRAWL_MS) break;

            const slice = prioritizedSubs.slice(offset, offset + subBatchSize);
            onProgress?.(
              {
                scannedPages: pagesScanned.length,
                targetPages: Math.max(
                  pagesScanned.length + slice.length,
                  pagesScanned.length + clampedSubpages
                ),
                discoveredQueue: queueMap.size,
                batchIndex: 0,
                batchSize: slice.length,
                emailsFound: mergedContacts.size,
                namedFound: countNamed(),
                currentUrls: slice.map((s) => `https://${s}`),
                elapsedMs: Date.now() - startedAt,
                phase: 'subdomains',
                statusNote: `Pobieranie e-maili z subdomen crt.sh (${Math.min(offset + slice.length, prioritizedSubs.length)}/${prioritizedSubs.length})...`,
              },
              pagesScanned.length > 0 ? buildSnapshot(false) : undefined
            );

            const subOutcomes = await Promise.allSettled(
              slice.map(async (subHost) => {
                const subRootUrl = `https://${subHost}/`;
                const subCanon = canonicalizeUrl(subRootUrl, config.urlNormalizationEnabled);
                visited.add(subCanon);
                diagnostics.ctSubdomainsScanned = (diagnostics.ctSubdomainsScanned ?? 0) + 1;

                // Respect robots.txt per subdomain when enabled
                let subRobots: ParsedRobotsPolicy | null = null;
                if (config.respectRobotsTxt) {
                  const cachedSubRobots = getCachedRobotsPolicy(`https://${subHost}`, effectiveUserAgent);
                  if (cachedSubRobots) {
                    subRobots = cachedSubRobots;
                  } else {
                    try {
                      const rRes = await safeFetchHtml(`https://${subHost}/robots.txt`, {
                        ...makeFetchOptions('text'),
                        connectTimeoutMs: 2500,
                        readTimeoutMs: 2500,
                        retryBackoffEnabled: false,
                      });
                      subRobots = parseRobotsTxt(rRes.html, `https://${subHost}`, effectiveUserAgent);
                      setCachedRobotsPolicy(`https://${subHost}`, effectiveUserAgent, subRobots);
                    } catch {
                      subRobots = {
                        origin: `https://${subHost}`,
                        found: false,
                        fetchedAt: Date.now(),
                        rules: [],
                        crawlDelayMs: null,
                        sitemaps: [],
                      };
                      setCachedRobotsPolicy(`https://${subHost}`, effectiveUserAgent, subRobots);
                    }
                  }
                  if (!isUrlAllowedByRobots(subRobots, new URL(subRootUrl))) {
                    diagnostics.robotsBlockedCount += 1;
                    return null;
                  }
                }

                const fetched = await safeFetchHtml(subRootUrl, {
                  ...makeFetchOptions('html'),
                  connectTimeoutMs: Math.min(4500, config.connectTimeoutMs),
                  readTimeoutMs: Math.min(6000, config.readTimeoutMs),
                  retryBackoffEnabled: false,
                });

                const finalSubParsed = new URL(fetched.finalUrl);
                // Ensure redirect stayed within the same apex domain
                const finalSubApex = deriveApexDomain(finalSubParsed.hostname);
                if (finalSubApex !== apexDomain) {
                  return null;
                }

                const finalSubCanon = canonicalizeUrl(fetched.finalUrl, config.urlNormalizationEnabled);
                visited.add(finalSubCanon);

                const parsed = extractContactsFromHtml(
                  fetched.html,
                  fetched.finalUrl,
                  finalSubParsed.hostname
                );

                // Also inspect up to 2 high-priority contact/team pages on this active subdomain
                const extraContactPages: Array<{
                  url: string;
                  title: string;
                  contacts: CandidateEntry[];
                }> = [];

                const topContactLinks = parsed.discoveredLinks
                  .filter((lnk) => lnk.score >= 70)
                  .slice(0, 2);

                for (const contactLink of topContactLinks) {
                  if (signal?.aborted) break;
                  try {
                    const linkParsed = new URL(contactLink.url);
                    if (!isSameSiteHostname(finalSubParsed, linkParsed)) continue;
                    const linkCanon = canonicalizeUrl(contactLink.url, config.urlNormalizationEnabled);
                    if (visited.has(linkCanon)) continue;
                    if (config.respectRobotsTxt && subRobots && !isUrlAllowedByRobots(subRobots, linkParsed)) {
                      diagnostics.robotsBlockedCount += 1;
                      continue;
                    }
                    visited.add(linkCanon);

                    const cFetch = await safeFetchHtml(contactLink.url, {
                      ...makeFetchOptions('html'),
                      connectTimeoutMs: Math.min(4500, config.connectTimeoutMs),
                      readTimeoutMs: Math.min(6000, config.readTimeoutMs),
                      retryBackoffEnabled: false,
                    });
                    const cFinalParsed = new URL(cFetch.finalUrl);
                    if (deriveApexDomain(cFinalParsed.hostname) !== apexDomain) continue;
                    visited.add(canonicalizeUrl(cFetch.finalUrl, config.urlNormalizationEnabled));

                    const cParsed = extractContactsFromHtml(
                      cFetch.html,
                      cFetch.finalUrl,
                      cFinalParsed.hostname
                    );
                    extraContactPages.push({
                      url: cFetch.finalUrl,
                      title: cParsed.pageTitle,
                      contacts: cParsed.contacts,
                    });
                  } catch {
                    // ignore unreachable contact subpage on subdomain
                  }
                }

                return {
                  url: fetched.finalUrl,
                  title: parsed.pageTitle,
                  contacts: parsed.contacts,
                  extraContactPages,
                };
              })
            );

            for (const outcome of subOutcomes) {
              if (outcome.status !== 'fulfilled' || !outcome.value) continue;
              const entry = outcome.value;
              diagnostics.ctSubdomainsActive = (diagnostics.ctSubdomainsActive ?? 0) + 1;

              let newlyAdded = 0;
              for (const contact of entry.contacts) {
                if (!mergedContacts.has(contact.email)) newlyAdded += 1;
                mergeCandidate(mergedContacts, contact);
              }
              pagesScanned.push({
                url: entry.url,
                title: entry.title,
                status: 'ok',
                emailsFound: entry.contacts.length,
              });

              for (const extra of entry.extraContactPages) {
                for (const contact of extra.contacts) {
                  if (!mergedContacts.has(contact.email)) newlyAdded += 1;
                  mergeCandidate(mergedContacts, contact);
                }
                pagesScanned.push({
                  url: extra.url,
                  title: extra.title,
                  status: 'ok',
                  emailsFound: extra.contacts.length,
                });
              }

              diagnostics.ctSubdomainEmailsFound =
                (diagnostics.ctSubdomainEmailsFound ?? 0) + newlyAdded;
            }
          }
        }
      } catch {
        // CT lookup unavailable — proceed cleanly with main domain crawl
      }
    }
  }

  let subpagesFetched = 0;
  let batchIndex = 0;
  let stoppedEarly = false;
  let consecutiveBreakerErrors = 0;

  if (clampedSubpages > 0) {
    const estimatedTotal = Math.min(
      pagesScanned.length + clampedSubpages,
      pagesScanned.length + queueMap.size
    );
    onProgress?.(
      {
        scannedPages: pagesScanned.length,
        targetPages: Math.max(pagesScanned.length, estimatedTotal),
        discoveredQueue: queueMap.size,
        batchIndex: 0,
        batchSize: effectiveBatchSize,
        emailsFound: mergedContacts.size,
        namedFound: countNamed(),
        currentUrls: [],
        elapsedMs: Date.now() - startedAt,
        phase: 'batch',
      },
      pagesScanned.length > 0 ? buildSnapshot(false) : undefined
    );
  }

  while (subpagesFetched < clampedSubpages && queueMap.size > 0) {
    if (signal?.aborted) {
      stoppedEarly = true;
      break;
    }
    if (Date.now() - startedAt > MAX_TOTAL_CRAWL_MS) {
      stoppedEarly = true;
      warnings.push(
        'Osiągnięto maksymalny czas pojedynczego skanowania (6 min). Zapisano zebrane adresy oraz kolejkę kolejnych podstron — możesz kontynuować skanowanie.'
      );
      break;
    }

    const remaining = clampedSubpages - subpagesFetched;
    const batchCount = Math.min(effectiveBatchSize, remaining, queueMap.size);

    const sortedQueue = Array.from(queueMap.entries()).sort((a, b) => b[1].score - a[1].score);
    const batchItems = sortedQueue.slice(0, batchCount);

    for (const [canon] of batchItems) {
      queueMap.delete(canon);
      visited.add(canon);
    }

    batchIndex += 1;
    const currentUrls = batchItems.map(([, item]) => item.url);
    const currentTargetTotal = Math.min(
      pagesScanned.length + remaining,
      pagesScanned.length + batchItems.length + queueMap.size
    );

    onProgress?.({
      scannedPages: pagesScanned.length,
      targetPages: Math.max(pagesScanned.length + batchItems.length, currentTargetTotal),
      discoveredQueue: queueMap.size,
      batchIndex,
      batchSize: batchItems.length,
      emailsFound: mergedContacts.size,
      namedFound: countNamed(),
      currentUrls,
      elapsedMs: Date.now() - startedAt,
      phase: 'batch',
    });

    const subResults = await Promise.allSettled(
      batchItems.map(async ([, item]) => {
        const fetched = await safeFetchHtml(item.url, makeFetchOptions('html'));
        const parsed = extractContactsFromHtml(
          fetched.html,
          fetched.finalUrl,
          finalParsed.hostname
        );
        return { url: fetched.finalUrl, parsed };
      })
    );

    for (let i = 0; i < subResults.length; i++) {
      const outcome = subResults[i];
      const candidateUrl = batchItems[i][1].url;
      subpagesFetched += 1;

      if (outcome.status === 'fulfilled') {
        consecutiveBreakerErrors = 0;
        visited.add(canonicalizeUrl(outcome.value.url, config.urlNormalizationEnabled));
        for (const contact of outcome.value.parsed.contacts) {
          mergeCandidate(mergedContacts, contact);
        }
        if (subpagesFetched < clampedSubpages || queueMap.size < MAX_PENDING_RETURN) {
          enqueueLinks(outcome.value.parsed.discoveredLinks, finalParsed);
        }
        pagesScanned.push({
          url: outcome.value.url,
          title: outcome.value.parsed.pageTitle,
          status: 'ok',
          emailsFound: outcome.value.parsed.contacts.length,
        });
      } else if (!signal?.aborted) {
        const reason = outcome.reason;
        const statusCode = reason instanceof SafeFetchError ? reason.statusCode : 0;
        const errMsg =
          reason instanceof Error ? reason.message : 'Nie udało się odczytać podstrony';

        if (statusCode === 403 || statusCode === 429 || statusCode === 503) {
          consecutiveBreakerErrors += 1;
        } else {
          consecutiveBreakerErrors = 0;
        }

        pagesScanned.push({
          url: candidateUrl,
          title: new URL(candidateUrl).pathname,
          status: 'error',
          emailsFound: 0,
          errorMessage: errMsg,
        });
      }
    }

    const updatedTargetTotal = Math.min(
      pagesScanned.length + (clampedSubpages - subpagesFetched),
      pagesScanned.length + queueMap.size
    );

    onProgress?.(
      {
        scannedPages: pagesScanned.length,
        targetPages: Math.max(pagesScanned.length, updatedTargetTotal),
        discoveredQueue: queueMap.size,
        batchIndex,
        batchSize: batchItems.length,
        emailsFound: mergedContacts.size,
        namedFound: countNamed(),
        currentUrls: [],
        elapsedMs: Date.now() - startedAt,
        phase: 'batch',
      },
      buildSnapshot(Boolean(signal?.aborted))
    );

    if (signal?.aborted) {
      stoppedEarly = true;
      break;
    }

    // Circuit Breaker trips after 5 consecutive 403/429/503 responses
    if (config.circuitBreakerEnabled && consecutiveBreakerErrors >= 5) {
      diagnostics.circuitBreakerTripped = true;
      stoppedEarly = true;
      warnings.push(
        'Automatyczny wyłącznik (Circuit Breaker) wstrzymał skanowanie po serii odpowiedzi 403/429/503 ze strony docelowej. Wszystkie dotychczas zebrane adresy zostały zachowane.'
      );
      break;
    }

    if (subpagesFetched < clampedSubpages && queueMap.size > 0) {
      await abortableDelay(effectiveDelayMs, signal);
    }
  }

  diagnostics.cookiesStored = cookieJar?.size ?? 0;
  const contacts = sortContacts(mergedContacts);

  if (pagesScanned.length === 0 && targetAlreadyVisited && queueMap.size === 0) {
    warnings.push(
      'Wszystkie dotychczas wykryte podstrony tej witryny zostały już wcześniej przeskanowane. Odznacz opcję pomijania odwiedzonych podstron, aby uruchomić skanowanie od zera.'
    );
  } else if (stoppedEarly && warnings.length === 0) {
    warnings.push(
      `Skanowanie zostało zatrzymane wcześniej po analizie ${pagesScanned.length} nowych stron. Poniżej znajdują się wszystkie zebrane dotąd adresy.`
    );
  } else if (contacts.length === 0 && pagesScanned.length > 0) {
    warnings.push(
      'Na nowo przeskanowanych stronach nie znaleziono publicznych adresów e-mail. Strona może ładować kontakty dynamicznie przez JavaScript lub ukrywać je za formularzem kontaktowym.'
    );
  }

  return {
    targetUrl: normalizedTarget.toString(),
    finalUrl: finalUrlStr,
    siteName,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    pagesScanned,
    contacts,
    warnings,
    stoppedEarly,
    pendingUrls: getPendingUrlsSnapshot(queueMap),
    skippedAlreadyScanned,
    diagnostics,
    ctSubdomainsDiscovered: ctSubdomainsDiscovered.length > 0 ? ctSubdomainsDiscovered : undefined,
  };
}

export function runManualContentExtraction(
  rawContent: string,
  sourceLabel = 'Wklejony tekst / HTML'
): ExtractionResult {
  const startedAt = Date.now();
  const isLikelyHtml = /<[a-z][\s\S]*>/i.test(rawContent);
  const html = isLikelyHtml
    ? rawContent
    : `<html><body>${rawContent
        .split(/\r?\n/)
        .map(
          (line) =>
            `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`
        )
        .join('')}</body></html>`;

  const parsed = extractContactsFromHtml(html, '', '');

  const contacts = parsed.contacts.sort((a, b) => {
    if (a.category === 'person' && b.category !== 'person') return -1;
    if (a.category !== 'person' && b.category === 'person') return 1;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return a.email.localeCompare(b.email, 'pl');
  });

  return {
    targetUrl: sourceLabel,
    finalUrl: '',
    siteName: sourceLabel,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    pagesScanned: [
      {
        url: '',
        title: sourceLabel,
        status: 'ok',
        emailsFound: contacts.length,
      },
    ],
    contacts,
    warnings:
      contacts.length === 0
        ? ['We wklejonej treści nie znaleziono żadnego poprawnego adresu e-mail.']
        : [],
  };
}
