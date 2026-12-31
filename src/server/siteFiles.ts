import type { SiteFileInspectionResult, SiteFileKind } from '../types.ts';
import { normalizeUrlInput, SafeFetchError, safeFetchHtml, sanitizeUserAgent } from './safeFetch.ts';

const MAX_INSPECT_CONTENT_CHARS = 150_000;

function looksLikeHtmlDocument(content: string, contentType: string): boolean {
  const ct = contentType.toLowerCase();
  const trimmed = content.trimStart().slice(0, 512).toLowerCase();
  if (
    trimmed.startsWith('<!doctype html') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<head') ||
    trimmed.startsWith('<body') ||
    trimmed.includes('<title>')
  ) {
    return true;
  }
  if (ct.includes('text/html') || ct.includes('application/xhtml+xml')) {
    return trimmed.startsWith('<');
  }
  return false;
}

export async function inspectSiteWellKnownFile(
  rawUrl: string,
  file: SiteFileKind,
  options?: { userAgent?: string; signal?: AbortSignal }
): Promise<SiteFileInspectionResult> {
  const parsed = normalizeUrlInput(rawUrl);
  const origin = parsed.origin;
  const fileName = file === 'robots' ? 'robots.txt' : 'security.txt';
  const candidates =
    file === 'robots'
      ? [`${origin}/robots.txt`]
      : [`${origin}/.well-known/security.txt`, `${origin}/security.txt`];

  const userAgent = sanitizeUserAgent(options?.userAgent);
  const checkedUrls: string[] = [];
  let lastStatus: number | null = null;
  let lastNote = `Serwer nie udostępnia pliku ${fileName}.`;
  let lastUrl = candidates[0];

  for (const candidateUrl of candidates) {
    checkedUrls.push(candidateUrl);
    lastUrl = candidateUrl;

    try {
      const res = await safeFetchHtml(candidateUrl, {
        signal: options?.signal,
        userAgent,
        expectMode: 'text',
        followRedirects: true,
        maxRedirects: 5,
        connectTimeoutMs: 8000,
        readTimeoutMs: 8000,
        retryBackoffEnabled: false,
        compressionEnabled: true,
      });

      if (looksLikeHtmlDocument(res.html, res.contentType)) {
        lastStatus = res.statusCode;
        lastUrl = res.finalUrl;
        lastNote = `Pod adresem ${candidateUrl} serwer zwrócił stronę HTML zamiast pliku tekstowego ${fileName} (brak pliku lub przekierowanie na stronę błędu).`;
        continue;
      }

      const truncated = res.html.length > MAX_INSPECT_CONTENT_CHARS;
      const content = truncated ? res.html.slice(0, MAX_INSPECT_CONTENT_CHARS) : res.html;

      return {
        file,
        fileName,
        origin,
        checkedUrls,
        finalUrl: res.finalUrl,
        found: true,
        statusCode: res.statusCode,
        contentType: res.contentType,
        content,
        truncated,
        fetchedAt: new Date().toISOString(),
        note: truncated
          ? `Plik był bardzo duży — wyświetlono pierwsze ${MAX_INSPECT_CONTENT_CHARS.toLocaleString('pl-PL')} znaków.`
          : undefined,
      };
    } catch (err) {
      if (err instanceof SafeFetchError) {
        // Propagate validation / SSRF errors immediately
        if (err.statusCode === 400 || err.statusCode === 422) {
          throw err;
        }
        lastStatus = err.statusCode;
        if (err.statusCode === 404 || err.statusCode === 410) {
          lastNote = `Plik ${fileName} nie istnieje na tym serwerze (HTTP ${err.statusCode}).`;
          continue;
        }
        lastNote = err.message;
        continue;
      }
      lastStatus = null;
      lastNote = `Nie udało się pobrać pliku ${fileName} z serwera ${parsed.hostname}.`;
    }
  }

  return {
    file,
    fileName,
    origin,
    checkedUrls,
    finalUrl: lastUrl,
    found: false,
    statusCode: lastStatus,
    contentType: '',
    content: '',
    truncated: false,
    fetchedAt: new Date().toISOString(),
    note: lastNote,
  };
}
