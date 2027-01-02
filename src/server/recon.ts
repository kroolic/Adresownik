import dns from 'node:dns/promises';
import net from 'node:net';
import tls from 'node:tls';
import { parse } from 'node-html-parser';
import {
  DEFAULT_RECON_CONFIG,
  type CrawlDiagnostics,
  type CrawlerConfig,
  type DomainReconResult,
  type ReconActiveSubdomainsInfo,
  type ReconBusinessInfo,
  type ReconConfig,
  type ReconCookieInfo,
  type ReconCtSubdomainsInfo,
  type ReconDnsInfo,
  type ReconDocumentMetaInfo,
  type ReconDpoPrivacyInfo,
  type ReconEcosystemInfo,
  type ReconEmailIntelInfo,
  type ReconFeedLink,
  type ReconGithubIntelInfo,
  type ReconHttpAndTech,
  type ReconNetworkInfo,
  type ReconProgress,
  type ReconPublicFile,
  type ReconPublicRegistriesInfo,
  type ReconRdapDomainInfo,
  type ReconReputationInfo,
  type ReconSaasAndTrackingInfo,
  type ReconSchemaEntity,
  type ReconSecurityHeader,
  type ReconSocialLink,
  type ReconTechItem,
  type ReconThumbnailInfo,
  type ReconTlsInfo,
  type ReconTrackingId,
  type ReconWaybackInfo,
  type ScannedPageInfo,
} from '../types.ts';
import { SessionCookieJar } from './cookieJar.ts';
import { MAX_ALLOWED_SUBPAGES, sanitizeCrawlerConfig } from './extractor.ts';
import {
  emptyActiveSubdomains,
  emptyDpoPrivacy,
  emptyGithubIntel,
  inspectActiveSubdomains,
  inspectDpoAndPrivacy,
  inspectGithubIntelligence,
} from './reconAdvancedOsint.ts';
import {
  emptyBankingAndLegal,
  emptyCommsAndTeam,
  inspectBankingAndLegal,
  inspectCommsAndTeam,
} from './reconBusinessIntel.ts';
import {
  emptyDocumentMeta,
  emptyEmailIntel,
  emptyReputation,
  emptySaasAndTracking,
  extractEmailsFromHtml,
  extractPdfLinksFromHtml,
  extractTrackingIdsFromHtml,
  inspectEmailIntelligence,
  inspectPublicDocuments,
  inspectReputationAndGleif,
  inspectSaasAndTracking,
} from './reconDeepOsint.ts';
import {
  computeSecurityScorecard,
  inspectExposureAndSecrets,
  inspectExtendedDns,
  inspectLinksAndHygiene,
} from './reconSecurityAudit.ts';
import {
  emptyCloudAndCms,
  emptyOfficeAndExif,
  emptyReverseOsint,
  emptyTlsAndMailAudit,
  inspectCloudAndCms,
  inspectOfficeAndExif,
  inspectReverseOsint,
  inspectTlsAndMailAudit,
} from './reconTechnicalIntel.ts';
import { captureHomepageThumbnail, emptyThumbnail } from './reconThumbnail.ts';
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
  getCachedRobotsPolicy,
  isUrlAllowedByRobots,
  parseRobotsTxt,
  setCachedRobotsPolicy,
  type ParsedRobotsPolicy,
} from './robots.ts';
import {
  isPublicIp,
  isSameSiteHostname,
  normalizeUrlInput,
  SafeFetchError,
  safeFetchHtml,
  sanitizeUserAgent,
  type SafeFetchOptions,
} from './safeFetch.ts';

const MAX_FILE_PREVIEW_CHARS = 60_000;
const MAX_SAN_RETURNED = 200;
const RECON_MAX_QUEUE_SIZE = 3000;
const RECON_MAX_PENDING_RETURN = 1500;
const RECON_MAX_TOTAL_CRAWL_MS = 6 * 60 * 1000;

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

// Valid 2-digit prefixes for Polish 9-digit numbers (mobile, landline area codes, VoIP, helplines)
const VALID_PL_PHONE_PREFIXES = new Set([
  // Mobile
  '45', '50', '51', '53', '57', '60', '66', '69', '72', '73', '78', '79', '88',
  // Landline area codes
  '12', '13', '14', '15', '16', '17', '18',
  '22', '23', '24', '25', '29',
  '32', '33', '34',
  '41', '42', '43', '44', '46', '48',
  '52', '54', '55', '56', '58', '59',
  '61', '62', '63', '65', '67', '68',
  '71', '74', '75', '76', '77',
  '81', '82', '83', '84', '85', '86', '87', '89',
  '91', '94', '95',
  // VoIP / Helplines / Special
  '39', '70', '80',
]);

function isLikelyPolishNineDigitPhone(digits: string): boolean {
  if (!/^\d{9}$/.test(digits)) return false;
  if (!VALID_PL_PHONE_PREFIXES.has(digits.slice(0, 2))) return false;
  if (/^(\d)\1{6,}$/.test(digits)) return false;
  if (digits === '123456789' || digits === '987654321' || digits === '500000000' || digits === '600000000') {
    return false;
  }
  return true;
}

function getCanonicalPhoneKey(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00') && digits.length >= 11) {
    digits = digits.slice(2);
  }
  // Treat +48XXXXXXXXX / 48XXXXXXXXX and XXXXXXXXX as the same canonical Polish number
  if (digits.length === 11 && digits.startsWith('48')) {
    return digits.slice(2);
  }
  return digits;
}

function normalizePhoneCandidate(raw: string, allowSequential = false): string | null {
  const unified = raw
    .replace(/[\u00A0\u202F\u2009]/g, ' ')
    .replace(/[–—−‑]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const cleaned = unified.replace(/[^\d+]/g, '');
  const digitsOnly = cleaned.replace(/\D/g, '');
  if (digitsOnly.length < 7 || digitsOnly.length > 15) return null;
  // Filter obvious years/dates or all-same fake numbers (e.g. 000-000-000)
  if (/^(\d)\1{6,}$/.test(digitsOnly)) return null;
  if (/^(19|20)\d{6}$/.test(digitsOnly)) return null;
  if (
    !allowSequential &&
    (digitsOnly === '123456789' || digitsOnly === '1234567890' || digitsOnly === '987654321')
  ) {
    return null;
  }
  return unified;
}

function extractVisibleTextWithSpacing(dom: ReturnType<typeof parse>): string {
  // Insert spaces around HTML tags before parsing text so adjacent elements like
  // <td>NIP</td><td>526-10-40-828</td> or <p>Firma</p><p>NIP: ...</p> never glue words together.
  const spacedHtml = dom.innerHTML
    .replace(/<(?:br|hr)\s*\/?>/gi, ' ')
    .replace(/<\/(?:p|div|li|tr|td|th|h[1-6]|section|article|header|footer|aside|dt|dd|span|a|strong|b|em|i|label)>/gi, ' ')
    .replace(/<(?:p|div|li|tr|td|th|h[1-6]|section|article|header|footer|aside|dt|dd)\b[^>]*>/gi, ' ');
  return parse(spacedHtml)
    .text.replace(/[\u00A0\u202F\u2009]/g, ' ')
    .replace(/[–—−‑]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function addNipCandidate(
  raw: string,
  out: { nip: Set<string>; regon: Set<string>; krs: Set<string>; vatEu: Set<string> },
  asVatEu = false
): void {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && isValidPolishNip(digits)) {
    out.nip.add(formatNip(digits));
    if (asVatEu) {
      out.vatEu.add(`PL${digits}`);
    }
  }
}

function extractIdentifiersFromText(
  rawText: string,
  out: { nip: Set<string>; regon: Set<string>; krs: Set<string>; vatEu: Set<string> }
): void {
  const text = rawText
    .replace(/[\u00A0\u202F\u2009]/g, ' ')
    .replace(/[–—−‑]/g, '-');

  // 1) NIP with label (handles "NIP: 526-10-40-828", "(NIP) 5261040828", "NIP/VAT: PL-526-10-40-828",
  //    "nr NIP 526 10 40 828", "NIP-u: 526.10.40.828", "NIP. 5261040828", "identyfikacji podatkowej 526-10-40-828")
  const nipRegex =
    /(?:\bNIP(?:-[a-z]{1,3})?|\bnumer(?:ze|em|u)?\s+identyfikacji\s+podatkowej|\bidentyfikator(?:ze|em)?\s+podatkow(?:y|ym))(?:\s*\/\s*(?:VAT(?:-?EU)?|UE))?\s*\)?(?:\s*[:\-–.]|\s+nr\.?)?\s*(?:PL[\s-]*)?(\d[\d\s.-]{8,15}\d)\b/gi;
  for (const m of text.matchAll(nipRegex)) {
    const rawNum = m[1];
    const hasPlPrefix = /\bPL[\s-]*$/i.test(m[0].slice(0, m[0].length - rawNum.length));
    addNipCandidate(rawNum, out, hasPlPrefix);
  }

  // 2) Polish VAT-EU with optional spaces/hyphens (PL5261040828, PL 526-10-40-828, PL-526-10-40-828)
  const plVatRegex = /\bPL[\s-]*(\d[\d\s.-]{8,14}\d)\b/g;
  for (const m of text.matchAll(plVatRegex)) {
    addNipCandidate(m[1], out, true);
  }

  // 3) Other EU VAT numbers
  const vatRegex =
    /\b(?:VAT[\s-]*EU|EU[\s-]*VAT|NIP[\s-]*UE|VAT\s*ID)?\s*:?\s*\b(PL\d{10}|(?:DE|FR|NL|BE|ES|IT|CZ|SK|AT|SE|DK|FI|IE|LT|LV|EE|HU|RO|BG|HR|SI|PT|EL|GR|CY|MT|LU|GB)[A-Z0-9]{8,12})\b/g;
  for (const m of text.matchAll(vatRegex)) {
    const code = m[1].toUpperCase();
    if (code.startsWith('PL')) {
      addNipCandidate(code.slice(2), out, true);
    } else if (/\d{5,}/.test(code)) {
      out.vatEu.add(code);
    }
  }

  // 4) REGON (9 or 14 digits with explicit label)
  const regonRegex = /\bREGON(?:\s*\))?(?:\s*[:\-–]|\s+nr\.?)?\s*(\d[\d\s.-]{7,16}\d)\b/gi;
  for (const m of text.matchAll(regonRegex)) {
    const digits = m[1].replace(/\D/g, '');
    if (digits.length === 9 || digits.length === 14) {
      out.regon.add(digits);
    }
  }

  // 5) KRS (10 digits with explicit label)
  const krsRegex = /\bKRS(?:\s*\))?(?:\s*[:\-–]|\s+nr\.?)?\s*(\d[\d\s.-]{8,14}\d)\b/gi;
  for (const m of text.matchAll(krsRegex)) {
    const digits = m[1].replace(/\D/g, '');
    if (digits.length === 10) {
      out.krs.add(digits);
    }
  }
}

const NEGATIVE_PHONE_CONTEXT_REGEX =
  /\b(?:nip|regon|krs|pesel|iban|nrb|konto|konta|rachunek|rachunku|bank|swift|bic|isbn|issn|ean|gtin|sku|vat|bdo|ceidg|edg|faktura|faktury|zam[oó]wieni[ae]|order|invoice|ref|kod\s+pocztowy|id|nr\s+umowy|umowa|pkt|art\.|dz\.?\s*u\.?)\s*[:#.\-/]?\s*$/i;

const NEGATIVE_PHONE_AFTER_REGEX =
  /^\s*(?:z[łl]\b|pln\b|eur\b|usd\b|gbp\b|km\b|kg\b|cm\b|mm\b|mb\b|gb\b|tb\b|%)/i;

function maskNonPhoneNumericTokens(text: string): string {
  return text
    // Normalize unicode spaces and dashes first
    .replace(/[\u00A0\u202F\u2009]/g, ' ')
    .replace(/[–—−‑]/g, '-')
    // Mask 26-digit Polish bank account numbers (NRB / IBAN) with or without spaces/hyphens
    .replace(/(?:PL\s*)?\b\d{2}(?:[\s-]?\d{4}){6}\b/gi, ' [IBAN] ')
    // Mask long 16+ digit tracking/card/account numbers
    .replace(/\b\d{16,}\b/g, ' [NUM] ')
    // Mask ISO & European dates (YYYY-MM-DD, DD.MM.YYYY, DD-MM-YYYY)
    .replace(/\b(?:19|20)\d{2}[-./]\d{1,2}[-./]\d{1,2}\b/g, ' [DATE] ')
    .replace(/\b\d{1,2}[-./]\d{1,2}[-./](?:19|20)\d{2}\b/g, ' [DATE] ')
    // Mask IPv4 addresses and dotted software versions (e.g. 1.2.3.4)
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, ' [IP] ');
}

function hasNegativePhoneContext(text: string, matchIndex: number, matchLength: number): boolean {
  const before = text.slice(Math.max(0, matchIndex - 28), matchIndex);
  if (NEGATIVE_PHONE_CONTEXT_REGEX.test(before)) return true;
  const after = text.slice(matchIndex + matchLength, matchIndex + matchLength + 12);
  if (NEGATIVE_PHONE_AFTER_REGEX.test(after)) return true;
  return false;
}

function addPhoneToMap(
  raw: string,
  phoneMap: Map<string, string>,
  excludedIdDigits: Set<string>,
  allowSequential = false
): boolean {
  const normalized = normalizePhoneCandidate(raw, allowSequential);
  if (!normalized) return false;
  const rawDigits = normalized.replace(/\D/g, '');
  const key = getCanonicalPhoneKey(normalized);
  if (!key || excludedIdDigits.has(rawDigits) || excludedIdDigits.has(key)) return false;

  const existing = phoneMap.get(key);
  if (!existing) {
    if (phoneMap.size >= 150) return false;
    phoneMap.set(key, normalized);
    return true;
  }

  // Prefer the version with international prefix (+) or nicer formatting (spaces/hyphens)
  const existingScore =
    (existing.startsWith('+') ? 4 : 0) + (/[\s-()]/.test(existing) ? 2 : 0);
  const nextScore =
    (normalized.startsWith('+') ? 4 : 0) + (/[\s-()]/.test(normalized) ? 2 : 0);
  if (nextScore > existingScore) {
    phoneMap.set(key, normalized);
  }
  return false;
}

function extractPhonesFromHtmlAndText(
  root: ReturnType<typeof parse>,
  visibleText: string,
  phoneMap: Map<string, string>,
  excludedIdDigits: Set<string>
): number {
  let added = 0;
  const addPhone = (raw: string, allowSequential = false) => {
    if (addPhoneToMap(raw, phoneMap, excludedIdDigits, allowSequential)) {
      added += 1;
    }
  };

  // 1) Explicit tel: links and schema itemprop="telephone"
  for (const a of root.querySelectorAll('a[href^="tel:"], a[href^="TEL:"]')) {
    const href = a.getAttribute('href') || '';
    const num = decodeURIComponent(href.slice(4).split(/[?;]/)[0]).trim();
    if (num) addPhone(num, true);
  }
  for (const el of root.querySelectorAll('[itemprop="telephone"]')) {
    const content = (el.getAttribute('content') || el.text || '').trim();
    if (content) addPhone(content, true);
  }

  const maskedText = maskNonPhoneNumericTokens(visibleText);

  // 2) Context-anchored phone regex (tel./telefon/kom./phone/infolinia/biuro/fax/call)
  const labeledPhoneRegex =
    /(?:tel\.?|telefon|phone|kom\.?|kom[oó]rka|mobile|infolinia|biuro|fax|kontakt|zadzwo[nń]|call)\s*[:\-]?\s*(\+?(?:\(\d{1,4}\)\s*)?\d[\d\s()./-]{7,19}\d)/gi;
  for (const m of maskedText.matchAll(labeledPhoneRegex)) {
    addPhone(m[1], true);
  }

  // 3) Explicit international numbers with + or 00 prefix (country code always starts with 1-9)
  const intlPhoneRegex =
    /(?<![\dA-Za-z])((?:\+|00)[1-9]\d{0,2}(?:[\s.-]?\(\d{1,4}\))?(?:[\s.-]?\d{2,4}){2,4}|(?:\+|00)[1-9]\d{9,13})(?![\dA-Za-z])/g;
  for (const m of maskedText.matchAll(intlPhoneRegex)) {
    if (m.index !== undefined && hasNegativePhoneContext(maskedText, m.index, m[0].length)) continue;
    addPhone(m[1], true);
  }

  // 4) Parenthesized area code numbers: (22) 123-45-67, (22) 123 45 67, (555) 123-4567
  const parenPhoneRegex =
    /(?<![\dA-Za-z])(\(0?\d{2,4}\)\s*\d{2,4}(?:[\s.-]\d{2,4}){1,3})(?![\dA-Za-z])/g;
  for (const m of maskedText.matchAll(parenPhoneRegex)) {
    if (m.index !== undefined && hasNegativePhoneContext(maskedText, m.index, m[0].length)) continue;
    addPhone(m[1], true);
  }

  // 5) Standalone Polish 11-digit numbers with leading 48 (48-123-123-123, 48-501-234-567, 48501234567)
  const plWith48Regex =
    /(?<![\dA-Za-z+\-])(48(?:(?:\s*-\s*|\s+|\.)?\d{3}(?:\s*-\s*|\s+|\.)?\d{3}(?:\s*-\s*|\s+|\.)?\d{3}|(?:\s*-\s*|\s+|\.)?\d{2}(?:\s*-\s*|\s+|\.)?\d{3}(?:\s*-\s*|\s+|\.)?\d{2}(?:\s*-\s*|\s+|\.)?\d{2}))(?![\dA-Za-z])/g;
  for (const m of maskedText.matchAll(plWith48Regex)) {
    if (m.index !== undefined && hasNegativePhoneContext(maskedText, m.index, m[0].length)) continue;
    const rawMatch = m[1];
    const digits = rawMatch.replace(/\D/g, '');
    if (digits.length !== 11) continue;
    const hasHyphen = rawMatch.includes('-');
    if (hasHyphen || isLikelyPolishNineDigitPhone(digits.slice(2))) {
      addPhone(rawMatch, hasHyphen);
    }
  }

  // 6) Explicit hyphenated 9-digit phone patterns of ANY digit combination:
  //    123-123-123, 123 - 123 - 123, 400-500-600, 22-123-45-67, 501-23-45-67
  const explicitHyphenated9Regex =
    /(?<![\dA-Za-z+\-])(\d{3}\s*-\s*\d{3}\s*-\s*\d{3}|\d{2}\s*-\s*\d{3}\s*-\s*\d{2}\s*-\s*\d{2}|\d{3}\s*-\s*\d{2}\s*-\s*\d{2}\s*-\s*\d{2})(?![\dA-Za-z-])/g;
  for (const m of maskedText.matchAll(explicitHyphenated9Regex)) {
    if (m.index !== undefined && hasNegativePhoneContext(maskedText, m.index, m[0].length)) continue;
    addPhone(m[1], true);
  }

  // 7) Space/dot-separated or contiguous 9-digit Polish numbers (501 234 567, 501.234.567, 501234567)
  const standalonePlRegex =
    /(?<![\dA-Za-z+\-])(\d{3}[.\s]\d{3}[.\s]\d{3}|\d{2}[.\s]\d{3}[.\s]\d{2}[.\s]\d{2}|\d{3}[.\s]\d{2}[.\s]\d{2}[.\s]\d{2}|\d{9})(?![\dA-Za-z-])/g;
  for (const m of maskedText.matchAll(standalonePlRegex)) {
    if (m.index !== undefined && hasNegativePhoneContext(maskedText, m.index, m[0].length)) continue;
    const rawMatch = m[1];
    const digits = rawMatch.replace(/\D/g, '');
    if (isLikelyPolishNineDigitPhone(digits)) {
      addPhone(rawMatch, false);
    }
  }

  // 8) Standalone 10-digit hyphenated international format (e.g. 555-123-4567, 123-456-7890)
  const hyphenated10Regex =
    /(?<![\dA-Za-z+\-])(\d{3}\s*-\s*\d{3}\s*-\s*\d{4})(?![\dA-Za-z-])/g;
  for (const m of maskedText.matchAll(hyphenated10Regex)) {
    if (m.index !== undefined && hasNegativePhoneContext(maskedText, m.index, m[0].length)) continue;
    addPhone(m[1], true);
  }

  return added;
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

const NON_HTML_EXT_REGEX =
  /\.(?:pdf|jpe?g|png|gif|webp|svg|ico|bmp|avif|zip|rar|7z|tar|gz|docx?|xlsx?|pptx?|xml|json|css|js|mjs|map|mp4|mp3|avi|mov|webm|woff2?|ttf|eot)(?:$|\?)/i;

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'msclkid',
  'yclid',
  'mc_cid',
  'mc_eid',
  '_ga',
  '_gl',
  'ref',
]);

function canonicalizeReconUrl(rawUrl: string, normalize: boolean): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.hash = '';
    if (normalize) {
      parsed.hostname = parsed.hostname.toLowerCase();
      for (const key of Array.from(parsed.searchParams.keys())) {
        if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
          parsed.searchParams.delete(key);
        }
      }
      parsed.searchParams.sort();
      if (parsed.pathname.length > 1) {
        parsed.pathname = parsed.pathname.replace(/\/+$/, '');
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function getPendingUrlsSnapshot(
  queueMap: Map<string, { url: string; score: number }>
): string[] {
  return Array.from(queueMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, RECON_MAX_PENDING_RETURN)
    .map((item) => item.url);
}

function scoreReconInternalLink(resolved: URL, linkText: string): number {
  let decodedPath = resolved.pathname;
  try {
    decodedPath = decodeURIComponent(resolved.pathname);
  } catch {
    // ignore invalid percent-encoding
  }
  const pathAndText = `${decodedPath} ${linkText}`.toLowerCase();

  // Skip obvious utility/auth/cart/search traps
  if (
    /\/(?:wp-admin|wp-login|login|logout|signin|signup|register|cart|koszyk|checkout|search|szukaj|feed)\b/i.test(
      decodedPath
    )
  ) {
    return -1;
  }

  let score = 20;

  // Highest priority: privacy policy / RODO / terms / legal / imprint (primary home of NIP/REGON/KRS)
  if (
    /polityk[a-z\s-]*prywatn|prywatno[sś][cć]|privacy|rodo|gdpr|klauzul|obowi[aą]zek[-_\s]*informacyjn|dane[-_\s]*osobow|ochrona[-_\s]*danych|polityk[a-z\s-]*cookies|ciasteczk/.test(
      pathAndText
    )
  ) {
    score = /polityk[a-z\s-]*prywatn|privacy|rodo|gdpr/.test(pathAndText) ? 98 : 88;
  } else if (
    /regulamin|terms|warunki|nota[-_\s]*prawn|prawne|legal|imprint|impressum|dane[-_\s]*firm|informacje[-_\s]*prawn|dane[-_\s]*rejestrow/.test(
      pathAndText
    )
  ) {
    score = /regulamin|impressum|imprint|dane[-_\s]*firm|nota[-_\s]*prawn/.test(pathAndText)
      ? 94
      : 84;
  } else if (/kontakt|contact|biuro|siedzib|dane[-_\s]*kontakt|oddzia[lł]|plac[oó]wk/.test(pathAndText)) {
    score = /^\/(?:kontakt|contact)\/?$/i.test(resolved.pathname) ? 92 : 82;
  } else if (/o[-_\s]*nas|o[-_\s]*firm|about|company|kim[-_\s]*jeste[sś]my|firma|zesp[oó][lł]|team|zarz[aą]d|w[lł]adze/.test(pathAndText)) {
    score = 76;
  } else if (/bip|przetarg|kariera|praca|jobs|careers|redakcja|inwestor|relacje|partner|sklep|us[lł]ugi|oferta|faq|pomoc|help|support/.test(pathAndText)) {
    score = 45;
  }

  const depth = resolved.pathname.split('/').filter(Boolean).length;
  if (depth <= 2) score += 6;
  else if (depth >= 4) score -= 8;

  if (resolved.search) score -= 12;

  return Math.max(5, score);
}

function discoverReconLinksFromRoot(
  root: ReturnType<typeof parse>,
  pageUrl: string
): Array<{ url: string; score: number }> {
  let baseUrl: URL;
  try {
    baseUrl = new URL(pageUrl);
  } catch {
    return [];
  }

  const seen = new Map<string, { url: string; score: number }>();

  for (const a of root.querySelectorAll('a[href]')) {
    const href = (a.getAttribute('href') || '').trim();
    if (
      !href ||
      href.startsWith('#') ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:') ||
      href.startsWith('javascript:')
    ) {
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
    if (NON_HTML_EXT_REGEX.test(resolved.pathname)) continue;

    resolved.hash = '';
    const score = scoreReconInternalLink(resolved, a.text || '');
    if (score < 0) continue;

    const urlStr = resolved.toString();
    const existing = seen.get(urlStr);
    if (!existing || score > existing.score) {
      seen.set(urlStr, { url: urlStr, score });
    }
  }

  return Array.from(seen.values());
}

const COMMON_LEGAL_FALLBACK_PATHS = [
  '/polityka-prywatnosci',
  '/regulamin',
  '/rodo',
  '/kontakt',
  '/o-nas',
  '/dane-firmy',
  '/privacy-policy',
  '/impressum',
];

class ReconBusinessAccumulator {
  meta = {
    title: '',
    description: '',
    canonical: '',
    language: '',
    generator: '',
    ogTitle: '',
    ogDescription: '',
    ogSiteName: '',
    ogType: '',
    ogImage: '',
    twitterCard: '',
    twitterSite: '',
  };

  feeds: ReconFeedLink[] = [];
  private seenFeeds = new Set<string>();
  socialLinks: ReconSocialLink[] = [];
  private seenSocial = new Set<string>();
  schemaEntities: ReconSchemaEntity[] = [];
  addresses = new Set<string>();
  openingHours = new Set<string>();
  identifiers = {
    nip: new Set<string>(),
    regon: new Set<string>(),
    krs: new Set<string>(),
    vatEu: new Set<string>(),
  };
  private excludedIdDigits = new Set<string>();
  phoneMap = new Map<string, string>();
  extraPagesChecked: string[] = [];
  private seenExtraPages = new Set<string>();

  private addSocial(rawHref: string, baseUrl: URL): void {
    try {
      const u = new URL(rawHref, baseUrl);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      if (
        u.pathname === '/' ||
        u.pathname.includes('/sharer') ||
        u.pathname.includes('/share') ||
        u.pathname.includes('/intent/')
      ) {
        return;
      }
      for (const p of SOCIAL_PLATFORMS) {
        if (p.hostPattern.test(u.hostname)) {
          u.hash = '';
          u.search = '';
          const clean = u.toString().replace(/\/+$/, '');
          if (!this.seenSocial.has(clean) && this.socialLinks.length < 50) {
            this.seenSocial.add(clean);
            this.socialLinks.push({ platform: p.name, url: clean });
          }
          break;
        }
      }
    } catch {
      // ignore
    }
  }

  private syncExcludedIdDigits(): void {
    for (const val of [
      ...this.identifiers.nip,
      ...this.identifiers.regon,
      ...this.identifiers.krs,
      ...this.identifiers.vatEu,
    ]) {
      const digits = val.replace(/\D/g, '');
      if (digits) {
        this.excludedIdDigits.add(digits);
        // Remove any previously added phone that turned out to be a business ID
        if (this.phoneMap.has(digits)) {
          this.phoneMap.delete(digits);
        }
      }
    }
  }

  ingestPage(
    html: string,
    pageUrl: string,
    isMainPage: boolean
  ): {
    title: string;
    findingsCount: number;
    discoveredLinks: Array<{ url: string; score: number }>;
  } {
    const root = parse(html);
    let baseUrl: URL;
    try {
      baseUrl = new URL(pageUrl);
    } catch {
      return { title: pageUrl, findingsCount: 0, discoveredLinks: [] };
    }

    const pageTitle = (root.querySelector('title')?.text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200);

    if (isMainPage || !this.meta.title) {
      const getMeta = (attr: string, value: string): string => {
        const el =
          root.querySelector(`meta[${attr}="${value}"]`) ||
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

      if (isMainPage) {
        this.meta = {
          title: pageTitle,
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
      } else if (pageTitle && !this.meta.title) {
        this.meta.title = pageTitle;
      }
    }

    if (!isMainPage && !this.seenExtraPages.has(pageUrl)) {
      this.seenExtraPages.add(pageUrl);
      this.extraPagesChecked.push(pageUrl);
    }

    // Feeds (RSS / Atom)
    for (const link of root.querySelectorAll('link[rel="alternate"]')) {
      const type = (link.getAttribute('type') || '').toLowerCase();
      const href = link.getAttribute('href') || '';
      if (!href || (!type.includes('rss') && !type.includes('atom'))) continue;
      try {
        const resolved = new URL(href, baseUrl).toString();
        if (this.seenFeeds.has(resolved) || this.feeds.length >= 25) continue;
        this.seenFeeds.add(resolved);
        this.feeds.push({
          title: (link.getAttribute('title') || (type.includes('atom') ? 'Atom' : 'RSS')).trim(),
          type,
          url: resolved,
        });
      } catch {
        // ignore invalid URL
      }
    }

    // Discover internal links before stripping nodes
    const discoveredLinks = discoverReconLinksFromRoot(root, pageUrl);

    // Social links
    for (const a of root.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (href) this.addSocial(href, baseUrl);
    }

    // JSON-LD Schema.org
    const schemaPhones: string[] = [];
    const schemaTaxIds: string[] = [];

    const formatSchemaAddress = (addr: unknown): string | null => {
      if (typeof addr === 'string') {
        const trimmed = addr.replace(/\s+/g, ' ').trim();
        return trimmed.length >= 6 ? trimmed : null;
      }
      if (addr && typeof addr === 'object') {
        const obj = addr as Record<string, unknown>;
        const parts = [
          obj.streetAddress,
          [obj.postalCode, obj.addressLocality]
            .filter((x) => typeof x === 'string' && x.trim())
            .join(' '),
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

      if (
        typeStr &&
        typeof obj.name === 'string' &&
        obj.name.trim() &&
        this.schemaEntities.length < 40
      ) {
        const name = obj.name.trim().slice(0, 140);
        if (!this.schemaEntities.some((e) => e.type === typeStr && e.name === name)) {
          this.schemaEntities.push({
            type: typeStr,
            name,
            description:
              typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : undefined,
            url: typeof obj.url === 'string' ? obj.url.trim() : undefined,
          });
        }
      }

      if (typeof obj.telephone === 'string') {
        schemaPhones.push(obj.telephone);
      } else if (Array.isArray(obj.telephone)) {
        for (const t of obj.telephone) {
          if (typeof t === 'string') schemaPhones.push(t);
        }
      }

      if (obj.address) {
        const formatted = formatSchemaAddress(obj.address);
        if (formatted && this.addresses.size < 40) this.addresses.add(formatted);
      }

      if (typeof obj.openingHours === 'string' && obj.openingHours.trim()) {
        if (this.openingHours.size < 20) this.openingHours.add(obj.openingHours.trim());
      } else if (Array.isArray(obj.openingHours)) {
        for (const h of obj.openingHours) {
          if (typeof h === 'string' && h.trim() && this.openingHours.size < 20) {
            this.openingHours.add(h.trim());
          }
        }
      }

      if (obj.sameAs) {
        const list = Array.isArray(obj.sameAs) ? obj.sameAs : [obj.sameAs];
        for (const s of list) {
          if (typeof s === 'string') this.addSocial(s, baseUrl);
        }
      }

      if (typeof obj.taxID === 'string' && obj.taxID.trim()) {
        schemaTaxIds.push(obj.taxID.trim());
      }
      if (typeof obj.vatID === 'string' && obj.vatID.trim()) {
        schemaTaxIds.push(obj.vatID.trim());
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
      if (text.length >= 10 && text.length <= 240 && this.addresses.size < 40) {
        this.addresses.add(text);
      }
    }

    // Strip non-visible tags before text extraction
    for (const bad of root.querySelectorAll('script, style, noscript, svg')) {
      bad.remove();
    }

    const beforeIds = this.countIdentifiers();
    const visibleText = extractVisibleTextWithSpacing(root);
    extractIdentifiersFromText(visibleText, this.identifiers);

    for (const rawTax of schemaTaxIds) {
      const cleaned = rawTax.toUpperCase().replace(/[\s.-]/g, '');
      if (/^PL\d{10}$/.test(cleaned)) {
        addNipCandidate(cleaned.slice(2), this.identifiers, true);
      } else if (/^\d{10}$/.test(cleaned)) {
        addNipCandidate(cleaned, this.identifiers, false);
      } else {
        extractIdentifiersFromText(`NIP: ${rawTax}`, this.identifiers);
      }
    }

    this.syncExcludedIdDigits();
    const newIdsCount = this.countIdentifiers() - beforeIds;

    let newPhonesCount = 0;
    for (const sp of schemaPhones) {
      if (addPhoneToMap(sp, this.phoneMap, this.excludedIdDigits, true)) {
        newPhonesCount += 1;
      }
    }
    newPhonesCount += extractPhonesFromHtmlAndText(
      root,
      visibleText,
      this.phoneMap,
      this.excludedIdDigits
    );

    return {
      title: pageTitle || baseUrl.pathname || pageUrl,
      findingsCount: Math.max(0, newIdsCount + newPhonesCount),
      discoveredLinks,
    };
  }

  countIdentifiers(): number {
    return (
      this.identifiers.nip.size +
      this.identifiers.regon.size +
      this.identifiers.krs.size +
      this.identifiers.vatEu.size
    );
  }

  toBusinessInfo(): ReconBusinessInfo {
    return {
      phones: Array.from(this.phoneMap.values()),
      addresses: Array.from(this.addresses),
      openingHours: Array.from(this.openingHours).slice(0, 15),
      identifiers: {
        nip: Array.from(this.identifiers.nip),
        regon: Array.from(this.identifiers.regon),
        krs: Array.from(this.identifiers.krs),
        vatEu: Array.from(this.identifiers.vatEu),
      },
      socialLinks: [...this.socialLinks],
      feeds: [...this.feeds],
      meta: { ...this.meta },
      schemaEntities: [...this.schemaEntities],
      extraPagesChecked: [...this.extraPagesChecked],
    };
  }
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

export function sanitizeReconConfig(raw?: Partial<ReconConfig> | null): ReconConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_RECON_CONFIG };
  }
  const pick = (key: keyof ReconConfig): boolean =>
    typeof raw[key] === 'boolean' ? raw[key] : DEFAULT_RECON_CONFIG[key];

  return {
    screenshot: pick('screenshot'),
    securityScorecard: pick('securityScorecard'),
    exposureAndSecrets: pick('exposureAndSecrets'),
    extendedDns: pick('extendedDns'),
    linksAndHygiene: pick('linksAndHygiene'),
    business: pick('business'),
    registries: pick('registries'),
    bankingAndLegal: pick('bankingAndLegal'),
    commsAndTeam: pick('commsAndTeam'),
    dpoAndPrivacy: pick('dpoAndPrivacy'),
    githubIntel: pick('githubIntel'),
    publicFiles: pick('publicFiles'),
    httpAndTech: pick('httpAndTech'),
    dns: pick('dns'),
    tls: pick('tls'),
    rdapDomain: pick('rdapDomain'),
    network: pick('network'),
    ctSubdomains: pick('ctSubdomains'),
    activeSubdomains: pick('activeSubdomains'),
    wayback: pick('wayback'),
    ecosystem: pick('ecosystem'),
    emailIntel: pick('emailIntel'),
    tlsAndMailAudit: pick('tlsAndMailAudit'),
    saasAndTracking: pick('saasAndTracking'),
    cloudAndCms: pick('cloudAndCms'),
    documentMeta: pick('documentMeta'),
    officeAndExif: pick('officeAndExif'),
    reputation: pick('reputation'),
    reverseOsint: pick('reverseOsint'),
  };
}

function emptyBusinessInfo(): ReconBusinessInfo {
  return {
    phones: [],
    addresses: [],
    openingHours: [],
    identifiers: { nip: [], regon: [], krs: [], vatEu: [] },
    socialLinks: [],
    feeds: [],
    meta: {
      title: '',
      description: '',
      canonical: '',
      language: '',
      generator: '',
      ogTitle: '',
      ogDescription: '',
      ogSiteName: '',
      ogType: '',
      ogImage: '',
      twitterCard: '',
      twitterSite: '',
    },
    schemaEntities: [],
    extraPagesChecked: [],
  };
}

function emptyHttpAndTech(): ReconHttpAndTech {
  return {
    statusCode: 0,
    redirectChain: [],
    serverHeaders: [],
    securityHeaders: [],
    technologies: [],
    cookies: [],
  };
}

function emptyDnsInfo(hostname: string, apexDomain: string): ReconDnsInfo {
  return {
    queriedHost: hostname,
    mailDomain: apexDomain,
    a: [],
    aaaa: [],
    cname: [],
    mx: [],
    mailProviderHint: null,
    ns: [],
    txt: [],
    spf: null,
    dmarc: { record: null, policy: null, rua: null },
    caa: [],
    verificationTokens: [],
  };
}

function emptyTlsInfo(): ReconTlsInfo {
  return {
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
  };
}

function emptyRdapDomain(apexDomain: string): ReconRdapDomainInfo {
  return {
    available: false,
    domainName: apexDomain,
    registrar: '',
    organization: '',
    createdAt: '',
    updatedAt: '',
    expiresAt: '',
    statuses: [],
    nameservers: [],
    dnssecSigned: null,
    sourceUrl: '',
  };
}

function emptyNetworkInfo(primaryIp: string): ReconNetworkInfo {
  return {
    primaryIp,
    ptrRecords: [],
    asn: '',
    asnOrg: '',
    bgpPrefix: '',
    country: '',
    registry: '',
    netName: '',
    cidr: '',
  };
}

function emptyCtSubdomains(apexDomain: string): ReconCtSubdomainsInfo {
  return {
    available: false,
    queriedDomain: apexDomain,
    totalCertificates: 0,
    totalUniqueSubdomains: 0,
    subdomains: [],
    earliestCertDate: '',
    latestCertDate: '',
    sourceUrl: `https://crt.sh/?q=%25.${encodeURIComponent(apexDomain)}`,
  };
}

function emptyRegistries(): ReconPublicRegistriesInfo {
  return {
    checked: false,
    vatList: [],
    krsList: [],
    viesList: [],
    notes: [],
  };
}

function emptyWayback(apexDomain: string): ReconWaybackInfo {
  return {
    available: false,
    firstSnapshotDate: '',
    firstSnapshotUrl: '',
    latestSnapshotDate: '',
    latestSnapshotUrl: '',
    calendarUrl: `https://web.archive.org/web/*/${encodeURIComponent(apexDomain)}`,
  };
}

function emptyEcosystem(): ReconEcosystemInfo {
  return {
    iosAppIds: [],
    iosSourceUrl: '',
    androidPackages: [],
    androidSourceUrl: '',
    thirdPartyDomains: [],
    bimi: {
      found: false,
      record: '',
      logoUrl: '',
      authorityUrl: '',
    },
  };
}

export async function runDomainRecon(
  rawUrl: string,
  options?: {
    userAgent?: string;
    signal?: AbortSignal;
    config?: Partial<ReconConfig>;
    crawlSubpages?: boolean;
    maxSubpages?: number;
    excludeUrls?: string[];
    seedUrls?: string[];
    crawlerConfig?: Partial<CrawlerConfig>;
    onProgress?: (progress: ReconProgress, partialResult?: DomainReconResult) => void;
  }
): Promise<DomainReconResult> {
  const config = sanitizeReconConfig(options?.config);
  const enabledCount = Object.values(config).filter(Boolean).length;
  if (enabledCount === 0) {
    throw new SafeFetchError(
      'Wybierz przynajmniej jedną opcję rekonesansu (przełącznik TAK) przed uruchomieniem.',
      400
    );
  }

  const startedAt = Date.now();
  const signal = options?.signal;
  const crawlerConfig = sanitizeCrawlerConfig(options?.crawlerConfig);
  const userAgent = crawlerConfig.customUserAgentEnabled
    ? sanitizeUserAgent(crawlerConfig.userAgent)
    : sanitizeUserAgent(options?.userAgent);

  const crawlSubpages = options?.crawlSubpages !== false;
  const clampedSubpages = crawlSubpages
    ? Math.max(0, Math.min(MAX_ALLOWED_SUBPAGES, Math.floor(options?.maxSubpages ?? 30)))
    : 0;
  const canCrawlSubpages =
    crawlSubpages &&
    clampedSubpages > 0 &&
    (config.business ||
      config.registries ||
      config.bankingAndLegal ||
      config.commsAndTeam ||
      config.dpoAndPrivacy ||
      config.emailIntel ||
      config.cloudAndCms ||
      config.documentMeta ||
      config.officeAndExif);

  const cookieJar = crawlerConfig.cookieJarEnabled ? new SessionCookieJar() : undefined;
  const warnings: string[] = [];
  const pagesScanned: ScannedPageInfo[] = [];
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
  };

  const makeFetchOptions = (expectMode: 'html' | 'text' | 'json' = 'html'): SafeFetchOptions => ({
    signal,
    userAgent,
    expectMode,
    followRedirects: crawlerConfig.followRedirects,
    maxRedirects: crawlerConfig.maxRedirects,
    connectTimeoutMs: crawlerConfig.timeoutsEnabled ? crawlerConfig.connectTimeoutMs : 12_000,
    readTimeoutMs: crawlerConfig.timeoutsEnabled ? crawlerConfig.readTimeoutMs : 15_000,
    retryBackoffEnabled: crawlerConfig.retryBackoffEnabled,
    compressionEnabled: crawlerConfig.compressionEnabled,
    cookieJar,
    onRetry: () => {
      diagnostics.retriesPerformed += 1;
    },
  });

  // Pre-populate visited & pending seed queue for resumable multi-series crawling
  const visited = new Set<string>();
  let skippedAlreadyScanned = 0;
  if (Array.isArray(options?.excludeUrls)) {
    for (const rawEx of options.excludeUrls.slice(0, 5000)) {
      if (typeof rawEx === 'string' && rawEx.length <= 2048) {
        visited.add(canonicalizeReconUrl(rawEx, crawlerConfig.urlNormalizationEnabled));
      }
    }
  }

  const normalizedInput = normalizeUrlInput(rawUrl);
  const inputCanon = canonicalizeReconUrl(
    normalizedInput.toString(),
    crawlerConfig.urlNormalizationEnabled
  );
  const targetAlreadyVisited = visited.has(inputCanon);

  const hasValidSeeds =
    canCrawlSubpages && Array.isArray(options?.seedUrls) && options.seedUrls.length > 0;
  const skipEntryFetch =
    targetAlreadyVisited &&
    hasValidSeeds &&
    !config.httpAndTech &&
    !config.ecosystem &&
    !config.publicFiles;

  const needsMainPageFetch =
    !skipEntryFetch &&
    (config.httpAndTech ||
      config.business ||
      config.registries ||
      config.bankingAndLegal ||
      config.commsAndTeam ||
      config.dpoAndPrivacy ||
      config.githubIntel ||
      config.ecosystem ||
      config.emailIntel ||
      config.tlsAndMailAudit ||
      config.saasAndTracking ||
      config.cloudAndCms ||
      config.documentMeta ||
      config.officeAndExif ||
      config.exposureAndSecrets ||
      config.linksAndHygiene ||
      config.securityScorecard);

  // Count exact active steps so progress bar reaches 100% accurately
  const totalSteps =
    (needsMainPageFetch ? 1 : 0) +
    (config.screenshot ? 1 : 0) +
    (canCrawlSubpages || config.business ? 1 : 0) +
    (config.publicFiles ? 1 : 0) +
    (config.dns ? 1 : 0) +
    (config.extendedDns ? 1 : 0) +
    (config.tls ? 1 : 0) +
    (config.rdapDomain ? 1 : 0) +
    (config.network ? 1 : 0) +
    (config.ctSubdomains ? 1 : 0) +
    (config.activeSubdomains ? 1 : 0) +
    (config.wayback ? 1 : 0) +
    (config.ecosystem ? 1 : 0) +
    (config.registries ? 1 : 0) +
    (config.bankingAndLegal ? 1 : 0) +
    (config.commsAndTeam ? 1 : 0) +
    (config.dpoAndPrivacy ? 1 : 0) +
    (config.githubIntel ? 1 : 0) +
    (config.emailIntel ? 1 : 0) +
    (config.tlsAndMailAudit ? 1 : 0) +
    (config.saasAndTracking ? 1 : 0) +
    (config.cloudAndCms ? 1 : 0) +
    (config.documentMeta ? 1 : 0) +
    (config.officeAndExif ? 1 : 0) +
    (config.exposureAndSecrets ? 1 : 0) +
    (config.linksAndHygiene ? 1 : 0) +
    (config.reputation ? 1 : 0) +
    (config.reverseOsint ? 1 : 0) +
    (config.securityScorecard ? 1 : 0);

  const safeTotalSteps = Math.max(1, totalSteps);
  let completedSteps = 0;
  const completedLabels: string[] = [];

  const emitProgress = (
    currentStepLabel: string,
    extra?: Partial<ReconProgress>,
    partialResult?: DomainReconResult
  ) => {
    const basePercent = Math.min(99, Math.round((completedSteps / safeTotalSteps) * 100));
    options?.onProgress?.(
      {
        completedSteps,
        totalSteps: safeTotalSteps,
        percent: extra?.percent !== undefined ? extra.percent : basePercent,
        currentStepLabel,
        completedLabels: [...completedLabels],
        elapsedMs: Date.now() - startedAt,
        ...extra,
      },
      partialResult
    );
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

  let capture: RawPageCapture | null = null;
  let finalUrlStr: string = normalizedInput.toString();
  let finalUrlObj: URL = normalizedInput;

  if (needsMainPageFetch) {
    emitProgress(
      config.httpAndTech
        ? 'Pobieranie strony głównej, nagłówków HTTP i ciasteczek...'
        : 'Pobieranie strony głównej do analizy treści...'
    );
    capture = await fetchMainPageWithHeaders(rawUrl, userAgent, signal);
    finalUrlStr = capture.finalUrl;
    finalUrlObj = new URL(capture.finalUrl);
  } else {
    emitProgress('Weryfikacja adresu domeny i kolejki podstron...');
  }

  const origin = finalUrlObj.origin;
  const hostname = finalUrlObj.hostname.toLowerCase();
  const apexDomain = deriveApexDomain(hostname);
  const tlsPort =
    finalUrlObj.protocol === 'https:' && finalUrlObj.port ? Number(finalUrlObj.port) : 443;

  const publicIps = await resolvePublicAddresses(hostname);
  const primaryIp = publicIps.find((ip) => net.isIPv4(ip)) || publicIps[0];
  const httpAndTech = config.httpAndTech && capture ? buildHttpAndTech(capture) : emptyHttpAndTech();

  if (needsMainPageFetch) {
    completedSteps += 1;
    completedLabels.push(
      config.httpAndTech
        ? 'Strona główna, nagłówki HTTP i technologie'
        : 'Pobrano kod HTML strony głównej'
    );
    emitProgress('Uruchamianie wybranych modułów rekonesansu...');
  }

  // Extract optional og:image hint from captured HTML for thumbnail fallback
  let ogImageHint: string | undefined;
  if (capture?.html) {
    const ogMatch =
      capture.html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      capture.html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    if (ogMatch?.[1]) {
      ogImageHint = ogMatch[1].trim();
    }
  }

  // Stage 1: Fast passive OSINT modules in parallel
  const thumbnailPromise: Promise<ReconThumbnailInfo> = config.screenshot
    ? trackStep(
        'Miniaturka (zrzut ekranu) strony głównej',
        'Sprawdzanie pozostałych wybranych źródeł...',
        () => captureHomepageThumbnail(finalUrlStr, { ogImageUrl: ogImageHint, signal })
      )
    : Promise.resolve(emptyThumbnail(finalUrlStr));

  const publicFilesPromise: Promise<ReconPublicFile[]> = config.publicFiles
    ? trackStep(
        'Pliki publiczne (robots.txt, sitemap.xml, security.txt, manifest)',
        'Sprawdzanie pozostałych wybranych źródeł...',
        () => probeAllPublicFiles(origin, capture?.html || '', finalUrlStr, userAgent, signal)
      )
    : Promise.resolve([]);

  const dnsPromise: Promise<ReconDnsInfo> = config.dns
    ? trackStep(
        'Rekordy DNS (A, AAAA, MX, NS, TXT, SPF, DMARC, CAA)',
        'Sprawdzanie pozostałych wybranych źródeł...',
        () => inspectDnsRecords(hostname)
      )
    : Promise.resolve(emptyDnsInfo(hostname, apexDomain));

  const tlsPromise: Promise<ReconTlsInfo> = config.tls
    ? trackStep(
        'Certyfikat SSL/TLS i lista domen SAN',
        'Sprawdzanie pozostałych wybranych źródeł...',
        () => inspectTlsCertificate(hostname, tlsPort, primaryIp)
      )
    : Promise.resolve(emptyTlsInfo());

  const rdapPromise: Promise<ReconRdapDomainInfo> = config.rdapDomain
    ? trackStep(
        'RDAP / WHOIS domeny',
        'Sprawdzanie pozostałych wybranych źródeł...',
        () => inspectRdapDomain(apexDomain, signal)
      )
    : Promise.resolve(emptyRdapDomain(apexDomain));

  const networkPromise: Promise<ReconNetworkInfo> = config.network
    ? trackStep(
        'Właściciel IP, ASN i Reverse DNS (PTR)',
        'Sprawdzanie pozostałych wybranych źródeł...',
        () => inspectNetworkInfo(primaryIp, signal)
      )
    : Promise.resolve(emptyNetworkInfo(primaryIp));

  const ctPromise: Promise<ReconCtSubdomainsInfo> = config.ctSubdomains
    ? trackStep(
        'Subdomeny (Certificate Transparency / pasywny DNS)',
        'Sprawdzanie pozostałych wybranych źródeł...',
        () => inspectCtSubdomains(apexDomain, signal)
      )
    : Promise.resolve(emptyCtSubdomains(apexDomain));

  const waybackPromise: Promise<ReconWaybackInfo> = config.wayback
    ? trackStep(
        'Historia witryny (Wayback Machine)',
        'Sprawdzanie pozostałych wybranych źródeł...',
        () => inspectWaybackMachine(apexDomain, signal)
      )
    : Promise.resolve(emptyWayback(apexDomain));

  const [thumbnail, publicFiles, dnsInfo, tlsInfo, rdapDomain, network, ctSubdomains, wayback] =
    await Promise.all([
      thumbnailPromise,
      publicFilesPromise,
      dnsPromise,
      tlsPromise,
      rdapPromise,
      networkPromise,
      ctPromise,
      waybackPromise,
    ]);

  const ecosystem: ReconEcosystemInfo = config.ecosystem
    ? await trackStep(
        'Aplikacje mobilne, domeny zewnętrzne i rekord BIMI',
        canCrawlSubpages
          ? 'Przygotowanie crawlera podstron...'
          : 'Kończenie analizy...',
        () =>
          inspectEcosystem(
            origin,
            finalUrlStr,
            capture?.html || '',
            config.dns ? dnsInfo.mailDomain : apexDomain,
            userAgent,
            signal
          )
      )
    : emptyEcosystem();

  // Stage 2: Business data extraction + full resumable batched subpage crawler (up to 1000 pages)
  const accumulator = new ReconBusinessAccumulator();
  const discoveredEmailsMap = new Map<string, { email: string; sourceUrl: string }>();
  const collectedTrackingMap = new Map<string, ReconTrackingId>();
  const collectedPdfUrls = new Set<string>();
  const collectedPagesForDpo: Array<{ url: string; html: string }> = [];
  const queueMap = new Map<string, { url: string; score: number }>();
  let robotsPolicy: ParsedRobotsPolicy | null = null;
  let stoppedEarly = false;
  let wafBlockProvider: string | null = null;

  const needsCollectedPages =
    config.dpoAndPrivacy ||
    config.githubIntel ||
    config.bankingAndLegal ||
    config.commsAndTeam ||
    config.cloudAndCms ||
    config.officeAndExif;

  const collectDeepSignalsFromPage = (html: string, pageUrl: string) => {
    if (!html) return;
    if (needsCollectedPages && collectedPagesForDpo.length < 45) {
      const isHighValue =
        collectedPagesForDpo.length < 8 ||
        /polityk|prywatn|privacy|rodo|gdpr|ochrona|klauzul|kontakt|contact|regulamin|terms|nota|praw|impressum|o-nas|about|zespol|team|zarzad|platnosc|dostaw|bip|zamowien|dotacj|iod|dpo|do-pobrania|dokument|cennik|oferta/i.test(
          pageUrl
        );
      if (isHighValue) {
        collectedPagesForDpo.push({ url: pageUrl, html: html.slice(0, 260_000) });
      }
    }
    if ((config.emailIntel || config.dpoAndPrivacy) && discoveredEmailsMap.size < 80) {
      for (const em of extractEmailsFromHtml(html)) {
        if (!discoveredEmailsMap.has(em) && discoveredEmailsMap.size < 80) {
          discoveredEmailsMap.set(em, { email: em, sourceUrl: pageUrl });
        }
      }
    }
    if (config.saasAndTracking && collectedTrackingMap.size < 40) {
      for (const tr of extractTrackingIdsFromHtml(html)) {
        const key = `${tr.provider}|${tr.id}`;
        if (!collectedTrackingMap.has(key) && collectedTrackingMap.size < 40) {
          collectedTrackingMap.set(key, tr);
        }
      }
    }
    if (config.documentMeta && collectedPdfUrls.size < 20) {
      for (const pdfUrl of extractPdfLinksFromHtml(html, pageUrl)) {
        if (collectedPdfUrls.size >= 20) break;
        try {
          const parsedPdf = new URL(pdfUrl);
          if (isSameSiteHostname(finalUrlObj, parsedPdf)) {
            collectedPdfUrls.add(pdfUrl);
          }
        } catch {
          // ignore invalid URL
        }
      }
    }
  };

  const buildSnapshot = (
    registriesSnapshot: ReconPublicRegistriesInfo,
    isStoppedEarly: boolean
  ): DomainReconResult => {
    diagnostics.cookiesStored = cookieJar?.size ?? 0;
    return {
      targetUrl: rawUrl.trim(),
      finalUrl: finalUrlStr,
      origin,
      hostname,
      apexDomain,
      scannedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      enabledModules: config,
      thumbnail,
      business: config.business ? accumulator.toBusinessInfo() : emptyBusinessInfo(),
      publicFiles,
      httpAndTech,
      dns: dnsInfo,
      tls: tlsInfo,
      rdapDomain,
      network,
      ctSubdomains,
      registries: registriesSnapshot,
      wayback,
      ecosystem,
      emailIntel: emptyEmailIntel(),
      saasAndTracking: emptySaasAndTracking(),
      documentMeta: emptyDocumentMeta(),
      reputation: emptyReputation(),
      activeSubdomains: emptyActiveSubdomains(),
      dpoAndPrivacy: emptyDpoPrivacy(),
      githubIntel: emptyGithubIntel(),
      bankingAndLegal: emptyBankingAndLegal(),
      commsAndTeam: emptyCommsAndTeam(),
      tlsAndMailAudit: emptyTlsAndMailAudit(),
      cloudAndCms: emptyCloudAndCms(),
      officeAndExif: emptyOfficeAndExif(),
      reverseOsint: emptyReverseOsint(primaryIp),
      pagesScanned: [...pagesScanned],
      pendingUrls: getPendingUrlsSnapshot(queueMap),
      skippedAlreadyScanned,
      stoppedEarly: isStoppedEarly,
      warnings: [...warnings],
      diagnostics: { ...diagnostics },
    };
  };

  const needsPageAnalysisStage =
    config.business ||
    config.registries ||
    config.bankingAndLegal ||
    config.commsAndTeam ||
    config.dpoAndPrivacy ||
    config.githubIntel ||
    config.emailIntel ||
    config.saasAndTracking ||
    config.cloudAndCms ||
    config.documentMeta ||
    config.officeAndExif;

  if (needsPageAnalysisStage && !signal?.aborted) {
    // 2a. Check robots.txt policy if enabled in crawler settings
    if (canCrawlSubpages && crawlerConfig.respectRobotsTxt) {
      diagnostics.robotsChecked = true;
      const cached = getCachedRobotsPolicy(origin, userAgent);
      if (cached) {
        robotsPolicy = cached;
      } else {
        // Reuse robots.txt if already fetched in publicFiles
        const fetchedRobots = publicFiles.find((f) => f.id === 'robots' && f.found && f.content);
        if (fetchedRobots) {
          robotsPolicy = parseRobotsTxt(fetchedRobots.content, origin, userAgent);
          setCachedRobotsPolicy(origin, userAgent, robotsPolicy);
        } else {
          try {
            const robotsRes = await safeFetchHtml(`${origin}/robots.txt`, {
              ...makeFetchOptions('text'),
              connectTimeoutMs: Math.min(5_000, crawlerConfig.connectTimeoutMs),
              readTimeoutMs: Math.min(5_000, crawlerConfig.readTimeoutMs),
              retryBackoffEnabled: false,
            });
            robotsPolicy = parseRobotsTxt(robotsRes.html, origin, userAgent);
          } catch {
            robotsPolicy = parseRobotsTxt('', origin, userAgent);
            robotsPolicy.found = false;
          }
          setCachedRobotsPolicy(origin, userAgent, robotsPolicy);
        }
      }
      diagnostics.robotsFound = robotsPolicy.found;
      diagnostics.robotsCrawlDelayMs = robotsPolicy.crawlDelayMs;
    }

    const enqueueLinks = (links: Array<{ url: string; score: number }>, baseForCheck: URL) => {
      for (const link of links) {
        if (queueMap.size >= RECON_MAX_QUEUE_SIZE) break;
        let parsed: URL;
        try {
          parsed = new URL(link.url);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
          if (!isSameSiteHostname(baseForCheck, parsed)) continue;
          if (NON_HTML_EXT_REGEX.test(parsed.pathname)) continue;
        } catch {
          continue;
        }

        if (
          canCrawlSubpages &&
          crawlerConfig.respectRobotsTxt &&
          !isUrlAllowedByRobots(robotsPolicy, parsed)
        ) {
          diagnostics.robotsBlockedCount += 1;
          continue;
        }

        const canon = canonicalizeReconUrl(link.url, crawlerConfig.urlNormalizationEnabled);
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

    // Enqueue pending seeds from previous series if resuming
    if (canCrawlSubpages && Array.isArray(options?.seedUrls)) {
      const validatedSeeds: Array<{ url: string; score: number }> = [];
      for (let i = 0; i < Math.min(options.seedUrls.length, RECON_MAX_PENDING_RETURN); i++) {
        const candidate = options.seedUrls[i];
        if (typeof candidate !== 'string' || candidate.length > 2048) continue;
        validatedSeeds.push({ url: candidate, score: Math.max(10, 90 - Math.floor(i / 20)) });
      }
      enqueueLinks(validatedSeeds, finalUrlObj);
    }

    // Detect Cloudflare / WAF bot-protection challenge pages so we never mistake "Just a moment..." for real site content
    const detectBotProtectionChallenge = (cap: RawPageCapture | null): string | null => {
      if (!cap) return null;
      const cfMitigated = (cap.headers.get('cf-mitigated') || '').toLowerCase();
      const serverHdr = (cap.headers.get('server') || '').toLowerCase();
      const head = cap.html.slice(0, 6000).toLowerCase();
      if (cfMitigated === 'challenge') return 'Cloudflare';
      if (cap.statusCode === 403 || cap.statusCode === 503 || cap.statusCode === 429) {
        if (
          head.includes('<title>just a moment...</title>') ||
          head.includes('attention required! | cloudflare') ||
          head.includes('/cdn-cgi/challenge-platform') ||
          (serverHdr.includes('cloudflare') && cap.statusCode === 403)
        ) {
          return 'Cloudflare';
        }
        if (
          head.includes('ddos-guard') ||
          head.includes('checking your browser') ||
          head.includes('access denied') ||
          head.includes('captcha') ||
          head.includes('bot protection')
        ) {
          return 'zaporę anty-botową (WAF)';
        }
        if (cap.statusCode === 403) {
          return 'zaporę serwera (HTTP 403)';
        }
      }
      return null;
    };

    wafBlockProvider = detectBotProtectionChallenge(capture);

    if (wafBlockProvider && capture) {
      warnings.push(
        `Witryna ${hostname} jest chroniona przez ${wafBlockProvider} (HTTP ${capture.statusCode}) i blokuje automatyczne pobieranie kodu HTML. Numer telefonu, NIP, REGON i KRS nie mogą zostać odczytane automatycznie — skopiuj treść strony z przeglądarki i użyj zakładki „Wklej tekst / HTML”, aby wyciągnąć dane i sprawdzić firmę w rejestrach.`
      );
      pagesScanned.push({
        url: capture.finalUrl,
        title: `Blokada anty-botowa (${wafBlockProvider}, HTTP ${capture.statusCode})`,
        status: 'error',
        emailsFound: 0,
        errorMessage: `Strona zwróciła blokadę ${wafBlockProvider} (HTTP ${capture.statusCode}).`,
      });
    } else if (capture) {
      const mainCanon = canonicalizeReconUrl(
        capture.finalUrl,
        crawlerConfig.urlNormalizationEnabled
      );
      visited.add(inputCanon);
      visited.add(mainCanon);

      collectDeepSignalsFromPage(capture.html, capture.finalUrl);
      const mainIngest = accumulator.ingestPage(capture.html, capture.finalUrl, true);
      if (!targetAlreadyVisited) {
        pagesScanned.push({
          url: capture.finalUrl,
          title: mainIngest.title,
          status: 'ok',
          emailsFound: mainIngest.findingsCount,
        });
      } else {
        skippedAlreadyScanned += 1;
      }

      if (canCrawlSubpages) {
        enqueueLinks(mainIngest.discoveredLinks, finalUrlObj);
        // If no legal/privacy links were found on homepage, seed common fallback legal paths
        const hasHighPriorityLegal = Array.from(queueMap.values()).some((v) => v.score >= 85);
        if (!hasHighPriorityLegal && accumulator.identifiers.nip.size === 0) {
          enqueueLinks(
            COMMON_LEGAL_FALLBACK_PATHS.map((p) => ({ url: `${origin}${p}`, score: 78 })),
            finalUrlObj
          );
        }
      }
    } else if (skipEntryFetch) {
      skippedAlreadyScanned += 1;
    }

    // 2b. Batched subpage crawler loop with full safeguards (Rate Limiter, Backoff, Circuit Breaker, Cookie Jar, Robots.txt)
    if (!wafBlockProvider && canCrawlSubpages && queueMap.size > 0 && !signal?.aborted) {
      const robotsDelayMs = robotsPolicy?.crawlDelayMs ?? 0;
      const effectiveDelayMs = crawlerConfig.rateLimitEnabled
        ? Math.max(crawlerConfig.requestDelayMs, robotsDelayMs)
        : Math.max(140, robotsDelayMs);
      const effectiveBatchSize =
        robotsDelayMs > 0 || (crawlerConfig.rateLimitEnabled && crawlerConfig.requestDelayMs >= 1000)
          ? 1
          : crawlerConfig.rateLimitEnabled
            ? crawlerConfig.concurrency
            : 5;

      let subpagesFetched = 0;
      let batchIndex = 0;
      let consecutiveBreakerErrors = 0;

      const emitCrawlProgress = (currentUrls: string[], batchSize: number, targetTotal: number) => {
        const crawlFraction =
          targetTotal > 0 ? Math.min(1, pagesScanned.length / targetTotal) : 1;
        const blendedPercent = Math.min(
          99,
          Math.round(((completedSteps + crawlFraction) / safeTotalSteps) * 100)
        );
        emitProgress(
          `Przeszukiwanie podstron (${pagesScanned.length}/${targetTotal} · partia #${Math.max(1, batchIndex)})...`,
          {
            percent: blendedPercent,
            crawlScannedPages: pagesScanned.length,
            crawlTargetPages: targetTotal,
            crawlQueueSize: queueMap.size,
            crawlBatchIndex: batchIndex,
            crawlBatchSize: batchSize,
            currentUrls,
            phonesFound: accumulator.phoneMap.size,
            idsFound: accumulator.countIdentifiers(),
          },
          pagesScanned.length > 0 ? buildSnapshot(emptyRegistries(), Boolean(signal?.aborted)) : undefined
        );
      };

      while (subpagesFetched < clampedSubpages && queueMap.size > 0) {
        if (signal?.aborted) {
          stoppedEarly = true;
          break;
        }
        if (Date.now() - startedAt > RECON_MAX_TOTAL_CRAWL_MS) {
          stoppedEarly = true;
          warnings.push(
            'Osiągnięto maksymalny czas pojedynczej serii (6 min). Zapisano zebrane dane oraz kolejkę kolejnych podstron — możesz kontynuować skanowanie.'
          );
          break;
        }

        const remaining = clampedSubpages - subpagesFetched;
        const batchCount = Math.min(effectiveBatchSize, remaining, queueMap.size);

        const sortedQueue = Array.from(queueMap.entries()).sort(
          (a, b) => b[1].score - a[1].score
        );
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

        emitCrawlProgress(
          currentUrls,
          batchItems.length,
          Math.max(pagesScanned.length + batchItems.length, currentTargetTotal)
        );

        const subResults = await Promise.allSettled(
          batchItems.map(async ([, item]) => {
            const fetched = await safeFetchHtml(item.url, makeFetchOptions('html'));
            return { finalUrl: fetched.finalUrl, html: fetched.html };
          })
        );

        for (let i = 0; i < subResults.length; i++) {
          const outcome = subResults[i];
          const candidateUrl = batchItems[i][1].url;
          subpagesFetched += 1;

          if (outcome.status === 'fulfilled') {
            consecutiveBreakerErrors = 0;
            const fetchedFinalCanon = canonicalizeReconUrl(
              outcome.value.finalUrl,
              crawlerConfig.urlNormalizationEnabled
            );
            visited.add(fetchedFinalCanon);

            if (outcome.value.html && outcome.value.html.trim().length >= 40) {
              collectDeepSignalsFromPage(outcome.value.html, outcome.value.finalUrl);
              const ingested = accumulator.ingestPage(
                outcome.value.html,
                outcome.value.finalUrl,
                false
              );
              if (subpagesFetched < clampedSubpages || queueMap.size < RECON_MAX_PENDING_RETURN) {
                enqueueLinks(ingested.discoveredLinks, finalUrlObj);
              }
              pagesScanned.push({
                url: outcome.value.finalUrl,
                title: ingested.title,
                status: 'ok',
                emailsFound: ingested.findingsCount,
              });
            } else {
              pagesScanned.push({
                url: outcome.value.finalUrl,
                title: new URL(outcome.value.finalUrl).pathname,
                status: 'ok',
                emailsFound: 0,
              });
            }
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
              title: (() => {
                try {
                  return new URL(candidateUrl).pathname;
                } catch {
                  return candidateUrl;
                }
              })(),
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
        emitCrawlProgress(
          [],
          batchItems.length,
          Math.max(pagesScanned.length, updatedTargetTotal)
        );

        if (signal?.aborted) {
          stoppedEarly = true;
          break;
        }

        if (crawlerConfig.circuitBreakerEnabled && consecutiveBreakerErrors >= 5) {
          diagnostics.circuitBreakerTripped = true;
          stoppedEarly = true;
          warnings.push(
            'Automatyczny wyłącznik (Circuit Breaker) wstrzymał skanowanie po serii odpowiedzi 403/429/503 ze strony docelowej. Wszystkie dotychczas zebrane dane zostały zachowane.'
          );
          break;
        }

        if (subpagesFetched < clampedSubpages && queueMap.size > 0) {
          await abortableDelay(effectiveDelayMs, signal);
        }
      }

      if (pagesScanned.length === 0 && targetAlreadyVisited && queueMap.size === 0) {
        warnings.push(
          'Wszystkie dotychczas wykryte podstrony tej domeny zostały już wcześniej przeskanowane. Odznacz pomijanie odwiedzonych podstron lub użyj „Skanuj od zera”.'
        );
      } else if (stoppedEarly && warnings.length === 0) {
        warnings.push(
          `Przeszukiwanie podstron zostało zatrzymane wcześniej po analizie ${pagesScanned.length} stron. Zachowano wszystkie zebrane dotąd dane oraz kolejkę kolejnych podstron.`
        );
      }
    }

    if (canCrawlSubpages || config.business) {
      completedSteps += 1;
      completedLabels.push(
        canCrawlSubpages
          ? `Przeszukano podstrony (${pagesScanned.length} stron · ${accumulator.phoneMap.size} tel. · ${accumulator.countIdentifiers()} ID)`
          : 'Dane kontaktowe, identyfikatory firmowe i metadane'
      );
      emitProgress(
        config.registries
          ? 'Sprawdzanie wykrytych identyfikatorów w rejestrach publicznych...'
          : 'Finalizowanie raportu rekonesansu...'
      );
    }
  }

  // Stage 3: Public business registries (Biała Lista VAT, KRS, VIES) using ALL discovered IDs
  const finalBusiness = config.business ? accumulator.toBusinessInfo() : emptyBusinessInfo();
  const identifiersForRegistries = {
    nip: Array.from(accumulator.identifiers.nip),
    regon: Array.from(accumulator.identifiers.regon),
    krs: Array.from(accumulator.identifiers.krs),
    vatEu: Array.from(accumulator.identifiers.vatEu),
  };

  const hasDeepModules =
    config.emailIntel ||
    config.tlsAndMailAudit ||
    config.saasAndTracking ||
    config.cloudAndCms ||
    config.documentMeta ||
    config.officeAndExif ||
    config.reputation ||
    config.reverseOsint ||
    config.activeSubdomains ||
    config.dpoAndPrivacy ||
    config.githubIntel ||
    config.bankingAndLegal ||
    config.commsAndTeam;

  const registries: ReconPublicRegistriesInfo =
    config.registries && !signal?.aborted
      ? await trackStep(
          'Publiczne rejestry firmowe (Biała Lista VAT, KRS, VIES)',
          hasDeepModules
            ? 'Uruchamianie rozszerzonej analizy OSINT (IBAN, poczta, chmura, dokumenty, powiązania)...'
            : 'Finalizowanie raportu rekonesansu...',
          () => inspectPublicRegistries(identifiersForRegistries, signal)
        )
      : emptyRegistries();

  // Stage 4: Deep keyless OSINT modules in parallel
  const effectiveMailDomain = config.dns ? dnsInfo.mailDomain : apexDomain;
  const krsCandidatesForGleif = Array.from(
    new Set(
      [
        ...identifiersForRegistries.krs,
        ...registries.krsList.map((k) => k.krs),
        ...registries.vatList.map((v) => v.krs),
      ].filter((v): v is string => Boolean(v && v.trim()))
    )
  );
  const entityNamesForGleif = Array.from(
    new Set(
      [
        ...registries.krsList.map((k) => k.name),
        ...registries.vatList.map((v) => v.name),
        tlsInfo.subjectOrg,
      ].filter((v): v is string => Boolean(v && v.trim()))
    )
  );

  const emailIntelPromise: Promise<ReconEmailIntelInfo> =
    config.emailIntel && !signal?.aborted
      ? trackStep(
          'Analiza e-maili, Gravatar, OpenPGP oraz DKIM / MTA-STS / TLS-RPT',
          'Sprawdzanie pozostałych źródeł OSINT...',
          () =>
            inspectEmailIntelligence({
              discoveredEmails: Array.from(discoveredEmailsMap.values()),
              mailDomain: effectiveMailDomain,
              apexDomain,
              signal,
            })
        )
      : Promise.resolve(emptyEmailIntel());

  const saasAndTrackingPromise: Promise<ReconSaasAndTrackingInfo> =
    config.saasAndTracking && !signal?.aborted
      ? trackStep(
          'Ekosystem SaaS (SPF/TXT), ID analityczne, OpenID SSO, llms.txt i Favicon',
          'Sprawdzanie pozostałych źródeł OSINT...',
          () =>
            inspectSaasAndTracking({
              origin,
              mailDomain: effectiveMailDomain,
              dnsTxt: dnsInfo.txt,
              spfRecord: dnsInfo.spf,
              collectedTrackingIds: Array.from(collectedTrackingMap.values()),
              mainHtml: !wafBlockProvider && capture ? capture.html : '',
              signal,
            })
        )
      : Promise.resolve(emptySaasAndTracking());

  const documentMetaPromise: Promise<ReconDocumentMetaInfo> =
    config.documentMeta && !signal?.aborted
      ? trackStep(
          'Metadane publicznych dokumentów PDF',
          'Sprawdzanie pozostałych źródeł OSINT...',
          () =>
            inspectPublicDocuments({
              pdfUrls: Array.from(collectedPdfUrls),
              signal,
            })
        )
      : Promise.resolve(emptyDocumentMeta());

  const reputationPromise: Promise<ReconReputationInfo> =
    config.reputation && !signal?.aborted
      ? trackStep(
          'Reputacja DNSBL (IP i domena) oraz rejestr GLEIF (LEI)',
          'Sprawdzanie pozostałych źródeł OSINT...',
          () =>
            inspectReputationAndGleif({
              primaryIp,
              apexDomain,
              krsNumbers: krsCandidatesForGleif,
              entityNames: entityNamesForGleif,
              signal,
            })
        )
      : Promise.resolve(emptyReputation());

  const activeSubdomainsPromise: Promise<ReconActiveSubdomainsInfo> =
    config.activeSubdomains && !signal?.aborted
      ? trackStep(
          'Aktywne sprawdzenie subdomen z crt.sh (HTTP, IP, CNAME / Takeover)',
          'Sprawdzanie pozostałych źródeł OSINT...',
          async () => {
            let sourceSubs = ctSubdomains.subdomains;
            if (sourceSubs.length === 0 && !config.ctSubdomains) {
              const fallbackCt = await inspectCtSubdomains(apexDomain, signal);
              sourceSubs = fallbackCt.subdomains;
            }
            return inspectActiveSubdomains(sourceSubs, apexDomain, hostname, {
              userAgent,
              signal,
            });
          }
        )
      : Promise.resolve(emptyActiveSubdomains());

  const dpoAndPrivacyPromise: Promise<ReconDpoPrivacyInfo> =
    config.dpoAndPrivacy && !signal?.aborted
      ? trackStep(
          'Inspektor Ochrony Danych (IOD / DPO) i polityka RODO',
          'Sprawdzanie pozostałych źródeł OSINT...',
          async () =>
            inspectDpoAndPrivacy(
              collectedPagesForDpo,
              Array.from(discoveredEmailsMap.keys())
            )
        )
      : Promise.resolve(emptyDpoPrivacy());

  const githubIntelPromise: Promise<ReconGithubIntelInfo> =
    config.githubIntel && !signal?.aborted
      ? trackStep(
          'Powiązane organizacje i publiczne repozytoria GitHub',
          'Finalizowanie raportu rekonesansu...',
          () =>
            inspectGithubIntelligence(
              apexDomain,
              finalBusiness.socialLinks,
              collectedPagesForDpo.map((p) => p.html),
              { signal }
            )
        )
      : Promise.resolve(emptyGithubIntel());

  const bankingAndLegalPromise =
    config.bankingAndLegal && !signal?.aborted
      ? trackStep(
          'Rachunki IBAN, Biała Lista, BDO, e-commerce i BIP/dotacje',
          'Sprawdzanie pozostałych źródeł OSINT...',
          async () =>
            inspectBankingAndLegal({
              pages: collectedPagesForDpo,
              registries,
              identifiers: identifiersForRegistries,
              companyName: entityNamesForGleif[0] || finalBusiness.meta.ogSiteName || '',
              apexDomain,
            })
        )
      : Promise.resolve(emptyBankingAndLegal());

  const commsAndTeamPromise =
    config.commsAndTeam && !signal?.aborted
      ? trackStep(
          'Komunikatory, rezerwacje, wsparcie i struktura zespołu',
          'Sprawdzanie pozostałych źródeł OSINT...',
          async () =>
            inspectCommsAndTeam({
              pages: collectedPagesForDpo,
              schemaEntities: finalBusiness.schemaEntities,
            })
        )
      : Promise.resolve(emptyCommsAndTeam());

  const cloudAndCmsPromise =
    config.cloudAndCms && !signal?.aborted
      ? trackStep(
          'Zasoby chmurowe (S3/Azure/Firebase), API i wersje CMS / JS',
          'Sprawdzanie pozostałych źródeł OSINT...',
          () =>
            inspectCloudAndCms({
              origin,
              pages: collectedPagesForDpo,
              generator: finalBusiness.meta.generator || '',
              signal,
            })
        )
      : Promise.resolve(emptyCloudAndCms());

  const officeAndExifPromise =
    config.officeAndExif && !signal?.aborted
      ? trackStep(
          'Metadane Office (DOCX/XLSX/PPTX) i zdjęć EXIF',
          'Sprawdzanie pozostałych źródeł OSINT...',
          () =>
            inspectOfficeAndExif({
              pages: collectedPagesForDpo,
              signal,
            })
        )
      : Promise.resolve(emptyOfficeAndExif());

  const reverseOsintPromise =
    config.reverseOsint && !signal?.aborted
      ? trackStep(
          'Powiązania domen (Reverse IP / SAN) i historia zmian Wayback',
          'Finalizowanie raportu rekonesansu...',
          () =>
            inspectReverseOsint({
              apexDomain,
              hostname,
              primaryIp,
              tlsInfo,
              wayback,
              signal,
            })
        )
      : Promise.resolve(emptyReverseOsint(primaryIp));

  const exposureAndSecretsPromise =
    config.exposureAndSecrets && !signal?.aborted
      ? trackStep(
          'Higiena plików konfiguracyjnych i skan wycieków w HTML/JS',
          'Sprawdzanie pozostałych źródeł OSINT...',
          () => inspectExposureAndSecrets(origin, hostname, collectedPagesForDpo, signal)
        )
      : Promise.resolve(undefined);

  const primaryMxForTlsa = dnsInfo.mx[0]?.exchange || null;
  const extendedDnsPromise =
    config.extendedDns && !signal?.aborted
      ? trackStep(
          'Rozszerzony audyt DNS (propagacja DoH, SRV, DANE/TLSA, IPv6)',
          'Sprawdzanie pozostałych źródeł OSINT...',
          () => inspectExtendedDns(hostname, apexDomain, primaryMxForTlsa, signal)
        )
      : Promise.resolve(undefined);

  const linksAndHygienePromise =
    config.linksAndHygiene && !signal?.aborted
      ? trackStep(
          'Audyt linków (404/przekierowania), Mixed Content, TTFB i SEO',
          'Sprawdzanie pozostałych źródeł OSINT...',
          () =>
            inspectLinksAndHygiene(
              finalUrlStr,
              hostname,
              capture?.html || '',
              collectedPagesForDpo,
              signal
            )
        )
      : Promise.resolve(undefined);

  const [
    emailIntel,
    saasAndTracking,
    documentMeta,
    reputation,
    activeSubdomains,
    dpoAndPrivacy,
    githubIntel,
    bankingAndLegal,
    commsAndTeam,
    cloudAndCms,
    officeAndExif,
    reverseOsint,
    exposureAndSecrets,
    extendedDns,
    linksAndHygiene,
  ] = await Promise.all([
    emailIntelPromise,
    saasAndTrackingPromise,
    documentMetaPromise,
    reputationPromise,
    activeSubdomainsPromise,
    dpoAndPrivacyPromise,
    githubIntelPromise,
    bankingAndLegalPromise,
    commsAndTeamPromise,
    cloudAndCmsPromise,
    officeAndExifPromise,
    reverseOsintPromise,
    exposureAndSecretsPromise,
    extendedDnsPromise,
    linksAndHygienePromise,
  ]);

  const altSvcHeader = capture?.headers.get('alt-svc') || '';
  const tlsAndMailAudit =
    config.tlsAndMailAudit && !signal?.aborted
      ? await trackStep(
          'Audyt dostarczalności poczty (A–F, BIMI SVG) i protokołów TLS / HSTS Preload',
          'Wyliczanie zbiorczej oceny bezpieczeństwa...',
          () =>
            inspectTlsAndMailAudit({
              hostname,
              apexDomain,
              primaryIp,
              port: tlsPort,
              altSvcHeader,
              dnsInfo,
              emailIntel,
              saasAndTracking,
              ecosystem,
              signal,
            })
        )
      : emptyTlsAndMailAudit();

  diagnostics.cookiesStored = cookieJar?.size ?? 0;

  const assembledResult: DomainReconResult = {
    targetUrl: rawUrl.trim(),
    finalUrl: finalUrlStr,
    origin,
    hostname,
    apexDomain,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    enabledModules: config,
    thumbnail,
    business: finalBusiness,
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
    emailIntel,
    saasAndTracking,
    documentMeta,
    reputation,
    activeSubdomains,
    dpoAndPrivacy,
    githubIntel,
    bankingAndLegal,
    commsAndTeam,
    tlsAndMailAudit,
    cloudAndCms,
    officeAndExif,
    reverseOsint,
    exposureAndSecrets,
    extendedDns,
    linksAndHygiene,
    pagesScanned,
    pendingUrls: getPendingUrlsSnapshot(queueMap),
    skippedAlreadyScanned,
    stoppedEarly,
    warnings,
    diagnostics,
  };

  if (config.securityScorecard && !signal?.aborted) {
    assembledResult.securityScorecard = await trackStep(
      'Karta oceny bezpieczeństwa (Security Scorecard 0–100) i poprawki',
      'Finalizowanie raportu...',
      async () => computeSecurityScorecard(assembledResult)
    );
  }

  assembledResult.durationMs = Date.now() - startedAt;

  options?.onProgress?.({
    completedSteps: safeTotalSteps,
    totalSteps: safeTotalSteps,
    percent: 100,
    currentStepLabel: 'Zakończono zbieranie danych',
    completedLabels: [...completedLabels],
    elapsedMs: Date.now() - startedAt,
    crawlScannedPages: pagesScanned.length,
    crawlTargetPages: pagesScanned.length,
    crawlQueueSize: queueMap.size,
    phonesFound: accumulator.phoneMap.size,
    idsFound: accumulator.countIdentifiers(),
  });

  return assembledResult;
}

export async function runManualRecon(
  rawContent: string,
  options?: {
    label?: string;
    checkRegistries?: boolean;
    signal?: AbortSignal;
  }
): Promise<DomainReconResult> {
  const startedAt = Date.now();
  const label = (options?.label || '').trim().slice(0, 120) || 'Wklejona treść / HTML';
  const checkRegistries = options?.checkRegistries !== false;

  // Derive a clean hostname/origin if the user typed a domain/URL as label, otherwise use placeholder
  let baseUrl = 'https://wklejona-tresc.local/';
  let hostname = label;
  let apexDomain = label;
  let origin = 'https://wklejona-tresc.local';
  if (/^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(label) || /^https?:\/\//i.test(label)) {
    try {
      const parsed = normalizeUrlInput(label);
      baseUrl = parsed.toString();
      origin = parsed.origin;
      hostname = parsed.hostname.toLowerCase();
      apexDomain = deriveApexDomain(hostname);
    } catch {
      // keep fallback
    }
  }

  const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(rawContent);
  const html = looksLikeHtml
    ? rawContent
    : `<!doctype html><html><head><title>${label.replace(/[<>&]/g, '')}</title></head><body><pre>${rawContent
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')}</pre></body></html>`;

  const accumulator = new ReconBusinessAccumulator();
  const ingested = accumulator.ingestPage(html, baseUrl, true);
  const business = accumulator.toBusinessInfo();

  const registries: ReconPublicRegistriesInfo =
    checkRegistries && !options?.signal?.aborted
      ? await inspectPublicRegistries(business.identifiers, options?.signal)
      : emptyRegistries();

  const manualEmails = extractEmailsFromHtml(html);
  const manualPages = [{ url: baseUrl, html }];
  const dpoAndPrivacy = inspectDpoAndPrivacy(manualPages, manualEmails);
  const bankingAndLegal = inspectBankingAndLegal({
    pages: manualPages,
    registries,
    identifiers: business.identifiers,
    companyName: business.meta.ogSiteName || label,
    apexDomain,
  });
  const commsAndTeam = inspectCommsAndTeam({
    pages: manualPages,
    schemaEntities: business.schemaEntities,
  });
  const hasBankingSignals =
    bankingAndLegal.bankAccounts.length > 0 ||
    bankingAndLegal.bdoNumbers.length > 0 ||
    bankingAndLegal.paymentGateways.length > 0 ||
    bankingAndLegal.shippingProviders.length > 0 ||
    bankingAndLegal.courtMentions.length > 0 ||
    bankingAndLegal.shareCapital.length > 0 ||
    bankingAndLegal.bipAndGrants.bipUrls.length > 0 ||
    bankingAndLegal.bipAndGrants.grantMentions.length > 0;
  const hasCommsSignals =
    commsAndTeam.messengers.length > 0 ||
    commsAndTeam.bookingAndSupport.length > 0 ||
    commsAndTeam.teamMembers.length > 0;

  const enabledModules: ReconConfig = {
    screenshot: false,
    securityScorecard: false,
    exposureAndSecrets: false,
    extendedDns: false,
    linksAndHygiene: false,
    business: true,
    registries: checkRegistries,
    bankingAndLegal: hasBankingSignals,
    commsAndTeam: hasCommsSignals,
    dpoAndPrivacy: dpoAndPrivacy.found,
    githubIntel: false,
    publicFiles: false,
    httpAndTech: false,
    dns: false,
    tls: false,
    rdapDomain: false,
    network: false,
    ctSubdomains: false,
    activeSubdomains: false,
    wayback: false,
    ecosystem: false,
    emailIntel: false,
    tlsAndMailAudit: false,
    saasAndTracking: false,
    cloudAndCms: false,
    documentMeta: false,
    officeAndExif: false,
    reputation: false,
    reverseOsint: false,
  };

  return {
    targetUrl: label,
    finalUrl: baseUrl,
    origin,
    hostname,
    apexDomain,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    enabledModules,
    business,
    publicFiles: [],
    httpAndTech: emptyHttpAndTech(),
    dns: emptyDnsInfo(hostname, apexDomain),
    tls: emptyTlsInfo(),
    rdapDomain: emptyRdapDomain(apexDomain),
    network: emptyNetworkInfo(''),
    ctSubdomains: emptyCtSubdomains(apexDomain),
    registries,
    wayback: emptyWayback(apexDomain),
    ecosystem: emptyEcosystem(),
    emailIntel: emptyEmailIntel(),
    saasAndTracking: emptySaasAndTracking(),
    documentMeta: emptyDocumentMeta(),
    reputation: emptyReputation(),
    activeSubdomains: emptyActiveSubdomains(),
    dpoAndPrivacy,
    githubIntel: emptyGithubIntel(),
    bankingAndLegal,
    commsAndTeam,
    tlsAndMailAudit: emptyTlsAndMailAudit(),
    cloudAndCms: emptyCloudAndCms(),
    officeAndExif: emptyOfficeAndExif(),
    reverseOsint: emptyReverseOsint(''),
    pagesScanned: [
      {
        url: baseUrl,
        title: ingested.title || label,
        status: 'ok',
        emailsFound: ingested.findingsCount,
      },
    ],
    pendingUrls: [],
    skippedAlreadyScanned: 0,
    stoppedEarly: false,
    warnings: [],
  };
}
