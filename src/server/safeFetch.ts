import dns from 'node:dns/promises';
import net from 'node:net';
import type { SessionCookieJar } from './cookieJar.ts';

const MAX_RESPONSE_BYTES = 3 * 1024 * 1024; // 3 MB per page
const DEFAULT_CONNECT_TIMEOUT_MS = 8_000;
const DEFAULT_READ_TIMEOUT_MS = 10_000;
const HARD_MAX_CONNECT_TIMEOUT_MS = 15_000;
const HARD_MAX_READ_TIMEOUT_MS = 20_000;
const MAX_RETRY_WAIT_MS = 15_000;
const MAX_BACKOFF_RETRIES = 2;

const DEFAULT_FALLBACK_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
  'ip6-localhost',
  'ip6-loopback',
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.localdomain',
];

const ALLOWED_HTML_CONTENT_TYPES = [
  'text/html',
  'application/xhtml+xml',
  'text/plain',
  'application/xml',
  'text/xml',
];

const ALLOWED_JSON_CONTENT_TYPES = [
  'application/json',
  'application/ld+json',
  'application/problem+json',
  'text/plain',
];

export class SafeFetchError extends Error {
  statusCode: number;
  retryAfterMs?: number;
  constructor(message: string, statusCode = 400, retryAfterMs?: number) {
    super(message);
    this.name = 'SafeFetchError';
    this.statusCode = statusCode;
    this.retryAfterMs = retryAfterMs;
  }
}

export interface SafeFetchOptions {
  signal?: AbortSignal;
  userAgent?: string;
  compressionEnabled?: boolean;
  cookieJar?: SessionCookieJar | null;
  followRedirects?: boolean;
  maxRedirects?: number;
  connectTimeoutMs?: number;
  readTimeoutMs?: number;
  retryBackoffEnabled?: boolean;
  expectMode?: 'html' | 'json' | 'text';
  onRetry?: (attempt: number, statusCode: number, waitMs: number, url: string) => void;
}

export interface SafeFetchResult {
  finalUrl: string;
  html: string;
  contentType: string;
  statusCode: number;
  retriesUsed: number;
}

export function sanitizeUserAgent(raw?: string): string {
  if (!raw) return DEFAULT_FALLBACK_UA;
  const cleaned = raw.replace(/[\r\n\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  return cleaned || DEFAULT_FALLBACK_UA;
}

function isPublicIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;

  const [a, b, c] = nums;
  if (a === 0) return false;
  if (a === 10) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 0 && c === 0) return false;
  if (a === 192 && b === 0 && c === 2) return false;
  if (a === 192 && b === 88 && c === 99) return false;
  if (a === 192 && b === 168) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a >= 224) return false;
  return true;
}

function expandIpv6(rawIp: string): number[] | null {
  const ip = rawIp.split('%')[0].toLowerCase();
  let working = ip;

  const lastColon = working.lastIndexOf(':');
  if (lastColon !== -1 && working.slice(lastColon + 1).includes('.')) {
    const ipv4Part = working.slice(lastColon + 1);
    if (!net.isIPv4(ipv4Part)) return null;
    const octets = ipv4Part.split('.').map(Number);
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    working = `${working.slice(0, lastColon)}:${high}:${low}`;
  }

  const halves = working.split('::');
  if (halves.length > 2) return null;

  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];

  const totalGroups = left.length + right.length;
  if (halves.length === 1 && totalGroups !== 8) return null;
  if (halves.length === 2 && totalGroups > 7) return null;

  const missing = halves.length === 2 ? 8 - totalGroups : 0;
  const full = [...left, ...Array<string>(missing).fill('0'), ...right];
  if (full.length !== 8) return null;

  const parsed: number[] = [];
  for (const hex of full) {
    if (!/^[0-9a-f]{1,4}$/.test(hex)) return null;
    parsed.push(parseInt(hex, 16));
  }
  return parsed;
}

function isPublicIpv6(ip: string): boolean {
  const groups = expandIpv6(ip);
  if (!groups) return false;

  const allZeroExceptLast =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0;

  if (allZeroExceptLast) return false;

  if (
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0xffff
  ) {
    const mappedIpv4 = [
      (groups[6] >> 8) & 0xff,
      groups[6] & 0xff,
      (groups[7] >> 8) & 0xff,
      groups[7] & 0xff,
    ].join('.');
    return isPublicIpv4(mappedIpv4);
  }

  if (
    groups[0] === 0x0064 &&
    groups[1] === 0xff9b &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    groups[5] === 0
  ) {
    const embeddedIpv4 = [
      (groups[6] >> 8) & 0xff,
      groups[6] & 0xff,
      (groups[7] >> 8) & 0xff,
      groups[7] & 0xff,
    ].join('.');
    return isPublicIpv4(embeddedIpv4);
  }

  if ((groups[0] & 0xfe00) === 0xfc00) return false;
  if ((groups[0] & 0xffc0) === 0xfe80) return false;
  if ((groups[0] & 0xffc0) === 0xfec0) return false;
  if ((groups[0] & 0xff00) === 0xff00) return false;
  if (groups[0] === 0x2001 && groups[1] === 0x0db8) return false;
  if ((groups[0] & 0xe000) !== 0x2000) return false;

  return true;
}

export function isPublicIp(ip: string): boolean {
  if (net.isIPv4(ip)) return isPublicIpv4(ip);
  if (net.isIPv6(ip)) return isPublicIpv6(ip);
  return false;
}

export function normalizeUrlInput(rawInput: string): URL {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new SafeFetchError(
      'Podaj poprawny adres strony internetowej (np. https://firma.pl).',
      400
    );
  }

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new SafeFetchError('Nieprawidłowy format adresu WWW. Sprawdź wpisany adres.', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SafeFetchError('Dozwolone są wyłącznie adresy HTTP oraz HTTPS.', 400);
  }

  if (parsed.username || parsed.password) {
    throw new SafeFetchError('Adresy z danymi logowania w URL nie są obsługiwane.', 400);
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.')) {
    throw new SafeFetchError('Podaj pełną domenę publiczną (np. https://przyklad.pl).', 400);
  }

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    throw new SafeFetchError('Nie można skanować adresów lokalnych ani wewnętrznych.', 400);
  }

  return parsed;
}

export async function assertPublicHost(url: URL): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();

  if (
    BLOCKED_HOSTNAMES.has(host) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => host.endsWith(suffix))
  ) {
    throw new SafeFetchError('Dostęp do adresów wewnętrznych i lokalnych jest zablokowany.', 400);
  }

  if (net.isIP(host)) {
    if (!isPublicIp(host)) {
      throw new SafeFetchError(
        'Dostęp do prywatnych i lokalnych adresów IP jest zablokowany.',
        400
      );
    }
    return;
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new SafeFetchError(
      `Nie udało się odnaleźć domeny „${host}”. Sprawdź, czy adres jest poprawny.`,
      422
    );
  }

  if (!addresses || addresses.length === 0) {
    throw new SafeFetchError(`Brak rekordów DNS dla domeny „${host}”.`, 422);
  }

  for (const entry of addresses) {
    if (!isPublicIp(entry.address)) {
      throw new SafeFetchError(
        'Domena wskazuje na adres sieci lokalnej lub prywatnej i nie może zostać przeskanowana.',
        400
      );
    }
  }
}

function decodeHtmlBuffer(buffer: Uint8Array, contentType: string): string {
  const charsetMatch = contentType.match(/charset=([^\s;]+)/i);
  let charset = charsetMatch ? charsetMatch[1].replace(/['"]/g, '').toLowerCase() : '';

  if (!charset) {
    const head = new TextDecoder('latin1').decode(buffer.subarray(0, 2048));
    const metaMatch =
      head.match(/<meta[^>]+charset=["']?\s*([a-z0-9_-]+)/i) ||
      head.match(/content=["'][^"']*charset=([a-z0-9_-]+)/i);
    if (metaMatch) {
      charset = metaMatch[1].toLowerCase();
    }
  }

  const normalized =
    charset === 'iso-8859-2' || charset === 'latin2'
      ? 'iso-8859-2'
      : charset === 'windows-1250' || charset === 'cp1250'
        ? 'windows-1250'
        : charset === 'iso-8859-1' || charset === 'windows-1252'
          ? 'windows-1252'
          : 'utf-8';

  try {
    return new TextDecoder(normalized, { fatal: false }).decode(buffer);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  }
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.min(MAX_RETRY_WAIT_MS, Math.max(500, Math.round(asSeconds * 1000)));
  }
  const asDate = Date.parse(trimmed);
  if (!Number.isNaN(asDate)) {
    const diff = asDate - Date.now();
    if (diff > 0) return Math.min(MAX_RETRY_WAIT_MS, Math.max(500, diff));
  }
  return null;
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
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

function extractSetCookies(headers: Headers): string[] {
  const withGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof withGetSetCookie.getSetCookie === 'function') {
    return withGetSetCookie.getSetCookie();
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

export async function safeFetchHtml(
  rawUrl: string,
  options: SafeFetchOptions = {}
): Promise<SafeFetchResult> {
  const externalSignal = options.signal;
  if (externalSignal?.aborted) {
    throw new SafeFetchError('Skanowanie zostało zatrzymane.', 499);
  }

  const userAgent = sanitizeUserAgent(options.userAgent);
  const compressionEnabled = options.compressionEnabled !== false;
  const cookieJar = options.cookieJar ?? null;
  const followRedirects = options.followRedirects !== false;
  const maxRedirects = followRedirects
    ? Math.max(0, Math.min(10, Math.floor(options.maxRedirects ?? 5)))
    : 0;
  const connectTimeoutMs = Math.max(
    2000,
    Math.min(HARD_MAX_CONNECT_TIMEOUT_MS, Math.floor(options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS))
  );
  const readTimeoutMs = Math.max(
    2000,
    Math.min(HARD_MAX_READ_TIMEOUT_MS, Math.floor(options.readTimeoutMs ?? DEFAULT_READ_TIMEOUT_MS))
  );
  const retryBackoffEnabled = options.retryBackoffEnabled !== false;
  const expectMode = options.expectMode ?? 'html';

  let currentUrl = normalizeUrlInput(rawUrl);
  let retriesUsed = 0;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (externalSignal?.aborted) {
      throw new SafeFetchError('Skanowanie zostało zatrzymane.', 499);
    }
    await assertPublicHost(currentUrl);

    // Retry loop for transient 429 / 503 with Retry-After or Exponential Backoff
    let response: Response | null = null;
    let bodyController: AbortController | null = null;
    let cleanupAbortListener: (() => void) | null = null;

    for (let attempt = 0; attempt <= (retryBackoffEnabled ? MAX_BACKOFF_RETRIES : 0); attempt++) {
      if (externalSignal?.aborted) {
        throw new SafeFetchError('Skanowanie zostało zatrzymane.', 499);
      }

      const controller = new AbortController();
      let timedOutPhase: 'connect' | 'read' | null = null;
      const connectTimer = setTimeout(() => {
        timedOutPhase = 'connect';
        controller.abort();
      }, connectTimeoutMs);

      const onExternalAbort = () => controller.abort();
      externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

      const cleanupConnect = () => {
        clearTimeout(connectTimer);
        externalSignal?.removeEventListener('abort', onExternalAbort);
      };

      const headers: Record<string, string> = {
        'User-Agent': userAgent,
        'Cache-Control': 'no-cache',
      };

      if (expectMode === 'json') {
        headers.Accept = 'application/json, text/plain;q=0.8';
      } else if (expectMode === 'text') {
        headers.Accept = 'text/plain, text/html;q=0.5, */*;q=0.1';
      } else {
        headers.Accept =
          'text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.1';
      }

      if (compressionEnabled) {
        headers['Accept-Language'] = 'pl-PL,pl;q=0.9,en-US;q=0.8,en;q=0.7';
        headers['Accept-Encoding'] = 'gzip, deflate, br';
      } else {
        headers['Accept-Encoding'] = 'identity';
      }

      if (cookieJar) {
        const cookieHeader = cookieJar.getCookieHeader(currentUrl);
        if (cookieHeader) {
          headers.Cookie = cookieHeader;
        }
      }

      let res: Response;
      try {
        res = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers,
        });
      } catch (err) {
        cleanupConnect();
        if (externalSignal?.aborted) {
          throw new SafeFetchError('Skanowanie zostało zatrzymane.', 499);
        }
        if (err instanceof Error && err.name === 'AbortError' && timedOutPhase === 'connect') {
          throw new SafeFetchError(
            `Przekroczono limit czasu połączenia (${Math.round(connectTimeoutMs / 1000)} s).`,
            504
          );
        }
        throw new SafeFetchError(
          `Nie udało się połączyć ze stroną ${currentUrl.hostname}. Serwer może być niedostępny lub blokować połączenia.`,
          502
        );
      }

      clearTimeout(connectTimer);

      // Persist cookies returned by this response for this domain session
      if (cookieJar) {
        cookieJar.storeFromHeaders(extractSetCookies(res.headers), currentUrl);
      }

      // Handle 429 Too Many Requests and 503 Service Unavailable with Retry-After / Exponential Backoff
      if ((res.status === 429 || res.status === 503) && retryBackoffEnabled && attempt < MAX_BACKOFF_RETRIES) {
        const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
        const waitMs = retryAfterMs ?? Math.min(MAX_RETRY_WAIT_MS, 1000 * Math.pow(2.5, attempt));
        // Cancel unused response body cleanly before sleeping
        try {
          await res.body?.cancel();
        } catch {
          // ignore
        }
        externalSignal?.removeEventListener('abort', onExternalAbort);
        retriesUsed += 1;
        options.onRetry?.(attempt + 1, res.status, waitMs, currentUrl.toString());
        await abortableSleep(waitMs, externalSignal);
        continue;
      }

      response = res;
      bodyController = controller;
      cleanupAbortListener = () => externalSignal?.removeEventListener('abort', onExternalAbort);
      break;
    }

    if (!response || !bodyController || !cleanupAbortListener) {
      throw new SafeFetchError('Nie udało się uzyskać odpowiedzi z serwera.', 502);
    }

    if (response.status >= 300 && response.status < 400) {
      cleanupAbortListener();
      try {
        await response.body?.cancel();
      } catch {
        // ignore
      }
      if (!followRedirects) {
        throw new SafeFetchError(
          `Strona zwróciła przekierowanie HTTP ${response.status} (śledzenie przekierowań jest wyłączone).`,
          response.status
        );
      }
      const location = response.headers.get('location');
      if (!location) {
        throw new SafeFetchError('Strona zwróciła puste przekierowanie.', 502);
      }
      if (hop === maxRedirects) {
        throw new SafeFetchError(
          `Przekroczono limit przekierowań (maks. ${maxRedirects} przeskoków).`,
          502
        );
      }
      try {
        const nextUrl = new URL(location, currentUrl);
        currentUrl = normalizeUrlInput(nextUrl.toString());
      } catch {
        throw new SafeFetchError('Strona przekierowała na nieprawidłowy adres.', 502);
      }
      continue;
    }

    if (!response.ok) {
      cleanupAbortListener();
      const retryAfter = parseRetryAfterMs(response.headers.get('retry-after')) ?? undefined;
      try {
        await response.body?.cancel();
      } catch {
        // ignore
      }
      if (response.status === 403 || response.status === 429 || response.status === 503) {
        throw new SafeFetchError(
          `Strona ograniczyła lub zablokowała odczyt (HTTP ${response.status}). Możesz skopiować treść strony i użyć zakładki „Wklej tekst lub HTML”.`,
          response.status,
          retryAfter
        );
      }
      throw new SafeFetchError(`Strona zwróciła błąd HTTP ${response.status}.`, response.status);
    }

    const contentType = (response.headers.get('content-type') || 'text/html').toLowerCase();
    const allowedList =
      expectMode === 'json' ? ALLOWED_JSON_CONTENT_TYPES : ALLOWED_HTML_CONTENT_TYPES;
    const isAllowedType = allowedList.some((t) => contentType.includes(t));
    if (!isAllowedType) {
      cleanupAbortListener();
      try {
        await response.body?.cancel();
      } catch {
        // ignore
      }
      throw new SafeFetchError(
        expectMode === 'json'
          ? 'Endpoint nie zwrócił danych JSON.'
          : 'Podany adres nie zwraca strony HTML ani tekstu (wykryto inny typ pliku).',
        422
      );
    }

    // Separate Read Timeout for streaming the response body
    const readTimer = setTimeout(() => bodyController?.abort(), readTimeoutMs);

    try {
      const reader = response.body?.getReader();
      if (!reader) {
        const text = await response.text();
        clearTimeout(readTimer);
        cleanupAbortListener();
        return {
          finalUrl: currentUrl.toString(),
          html: text.slice(0, MAX_RESPONSE_BYTES),
          contentType,
          statusCode: response.status,
          retriesUsed,
        };
      }

      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;

        if (totalBytes + value.byteLength > MAX_RESPONSE_BYTES) {
          const remaining = MAX_RESPONSE_BYTES - totalBytes;
          if (remaining > 0) {
            chunks.push(value.subarray(0, remaining));
            totalBytes += remaining;
          }
          await reader.cancel();
          break;
        }
        chunks.push(value);
        totalBytes += value.byteLength;
      }

      clearTimeout(readTimer);
      cleanupAbortListener();
      const merged = new Uint8Array(totalBytes);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }

      return {
        finalUrl: currentUrl.toString(),
        html: decodeHtmlBuffer(merged, contentType),
        contentType,
        statusCode: response.status,
        retriesUsed,
      };
    } catch (err) {
      clearTimeout(readTimer);
      cleanupAbortListener();
      if (externalSignal?.aborted) {
        throw new SafeFetchError('Skanowanie zostało zatrzymane.', 499);
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new SafeFetchError(
          `Przekroczono limit czasu odczytu danych (${Math.round(readTimeoutMs / 1000)} s).`,
          504
        );
      }
      throw new SafeFetchError('Wystąpił błąd podczas odczytu zawartości strony.', 502);
    }
  }

  throw new SafeFetchError('Nie udało się pobrać strony.', 502);
}

export function isSameSiteHostname(baseUrl: URL, candidateUrl: URL): boolean {
  const normalize = (h: string) => h.toLowerCase().replace(/^www\./, '');
  return normalize(baseUrl.hostname) === normalize(candidateUrl.hostname);
}

export interface SafeBoundedFetchResult {
  status: number;
  finalUrl: string;
  contentType: string;
  buffer: Buffer;
}

export async function safeBoundedFetch(
  rawUrl: string,
  options: { timeoutMs?: number; maxBytes?: number; signal?: AbortSignal } = {}
): Promise<SafeBoundedFetchResult> {
  const timeoutMs = Math.min(15_000, Math.max(1_000, options.timeoutMs ?? 6_000));
  const maxBytes = Math.min(4 * 1024 * 1024, Math.max(1_024, options.maxBytes ?? 128_000));
  let currentUrl = new URL(rawUrl);
  if (currentUrl.protocol !== 'http:' && currentUrl.protocol !== 'https:') {
    throw new SafeFetchError('Obsługiwane są wyłącznie protokoły HTTP/HTTPS.', 400);
  }

  for (let hop = 0; hop <= 4; hop++) {
    await assertPublicHost(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': DEFAULT_FALLBACK_UA,
          Accept: '*/*',
        },
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get('location')
      ) {
        const nextUrl = new URL(response.headers.get('location')!, currentUrl);
        if (nextUrl.protocol !== 'http:' && nextUrl.protocol !== 'https:') {
          throw new SafeFetchError('Nieobsługiwany protokół przekierowania.', 400);
        }
        try {
          await response.body?.cancel();
        } catch {
          // ignore
        }
        currentUrl = nextUrl;
        continue;
      }

      const contentType = response.headers.get('content-type') || '';
      const chunks: Buffer[] = [];
      let total = 0;

      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          const remaining = maxBytes - total;
          if (remaining <= 0) {
            try {
              await reader.cancel();
            } catch {
              // ignore
            }
            break;
          }
          const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
          chunks.push(Buffer.from(slice));
          total += slice.byteLength;
          if (total >= maxBytes) {
            try {
              await reader.cancel();
            } catch {
              // ignore
            }
            break;
          }
        }
      }

      return {
        status: response.status,
        finalUrl: currentUrl.toString(),
        contentType,
        buffer: Buffer.concat(chunks),
      };
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw new SafeFetchError('Zbyt wiele przekierowań HTTP.', 502);
}

