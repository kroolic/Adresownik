import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyEmailsBatch } from './src/server/emailVerify.ts';
import {
  DEFAULT_CT_SUBDOMAINS,
  MAX_ALLOWED_CT_SUBDOMAINS,
  MAX_ALLOWED_SUBPAGES,
  runManualContentExtraction,
  runWebsiteExtraction,
  sanitizeCrawlerConfig,
} from './src/server/extractor.ts';
import { generateManualPdfBuffer } from './src/server/manualPdf.ts';
import { runDomainRecon, runManualRecon, sanitizeReconConfig } from './src/server/recon.ts';
import { generateReconPdfBuffer, sanitizePdfFilenameHost } from './src/server/reconPdf.ts';
import { SafeFetchError } from './src/server/safeFetch.ts';
import { inspectSiteWellKnownFile } from './src/server/siteFiles.ts';
import { APP_VERSION } from './src/version.ts';
import type {
  CrawlerConfig,
  DomainReconResult,
  ExtractedContact,
  ExtractionStreamEvent,
  ReconConfig,
  ReconStreamEvent,
  SiteFileKind,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 25;

const requestLog = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (requestLog.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    requestLog.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  requestLog.set(ip, timestamps);
  if (requestLog.size > 500) {
    for (const [key, vals] of requestLog.entries()) {
      const fresh = vals.filter((t) => now - t < RATE_WINDOW_MS);
      if (fresh.length === 0) requestLog.delete(key);
      else requestLog.set(key, fresh);
    }
  }
  return false;
}

function parseMaxSubpages(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : 30;
  if (!Number.isFinite(num)) return 30;
  return Math.max(0, Math.min(MAX_ALLOWED_SUBPAGES, Math.floor(num)));
}

function parseMaxCtSubdomains(raw: unknown): number {
  const num =
    typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : DEFAULT_CT_SUBDOMAINS;
  if (!Number.isFinite(num)) return DEFAULT_CT_SUBDOMAINS;
  return Math.max(0, Math.min(MAX_ALLOWED_CT_SUBDOMAINS, Math.floor(num)));
}

function normalizeBasePath(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === '/') return '';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const cleaned = withLead.replace(/\/+$/, '');
  return /^\/[a-zA-Z0-9/_-]+$/.test(cleaned) ? cleaned : '';
}

function parseUrlList(raw: unknown, maxItems: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (out.length >= maxItems) break;
    if (typeof item === 'string' && item.length > 0 && item.length <= 2048) {
      out.push(item);
    }
  }
  return out;
}

function sanitizeAttachedContacts(raw: unknown): ExtractedContact[] {
  if (!Array.isArray(raw)) return [];
  const validCategories = new Set(['person', 'department', 'unknown']);
  const validSources = new Set([
    'structured_data',
    'api_endpoint',
    'link_text',
    'page_context',
    'inferred_from_email',
    'none',
  ]);
  const validVerifStatus = new Set(['valid', 'risky', 'invalid']);
  const out: ExtractedContact[] = [];

  for (const item of raw) {
    if (out.length >= 500) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const email = typeof rec.email === 'string' ? rec.email.trim().slice(0, 254) : '';
    if (!email || !email.includes('@')) continue;

    let verification: ExtractedContact['verification'];
    if (rec.verification && typeof rec.verification === 'object') {
      const v = rec.verification as Record<string, unknown>;
      if (typeof v.status === 'string' && validVerifStatus.has(v.status)) {
        const score =
          typeof v.score === 'number' && Number.isFinite(v.score)
            ? Math.max(0, Math.min(100, Math.round(v.score)))
            : 0;
        verification = {
          status: v.status as NonNullable<ExtractedContact['verification']>['status'],
          score,
          syntaxValid: Boolean(v.syntaxValid),
          hasMx: Boolean(v.hasMx),
          hasFallbackA: Boolean(v.hasFallbackA),
          mxHosts: Array.isArray(v.mxHosts)
            ? v.mxHosts.filter((h): h is string => typeof h === 'string').slice(0, 6)
            : [],
          isDisposable: Boolean(v.isDisposable),
          isRoleBased: Boolean(v.isRoleBased),
          isFreeProvider: Boolean(v.isFreeProvider),
          isNoReply: Boolean(v.isNoReply),
          reasons: Array.isArray(v.reasons)
            ? v.reasons.filter((r): r is string => typeof r === 'string').slice(0, 8)
            : [],
          checkedAt: typeof v.checkedAt === 'string' ? v.checkedAt.slice(0, 40) : '',
        };
      }
    }

    out.push({
      email,
      recipientName: typeof rec.recipientName === 'string' ? rec.recipientName.slice(0, 180) : '',
      role: typeof rec.role === 'string' ? rec.role.slice(0, 180) : '',
      category:
        typeof rec.category === 'string' && validCategories.has(rec.category)
          ? (rec.category as ExtractedContact['category'])
          : 'unknown',
      nameSource:
        typeof rec.nameSource === 'string' && validSources.has(rec.nameSource)
          ? (rec.nameSource as ExtractedContact['nameSource'])
          : 'none',
      sourceUrl: typeof rec.sourceUrl === 'string' ? rec.sourceUrl.slice(0, 1024) : '',
      sourcePageTitle:
        typeof rec.sourcePageTitle === 'string' ? rec.sourcePageTitle.slice(0, 240) : '',
      contextSnippet:
        typeof rec.contextSnippet === 'string' ? rec.contextSnippet.slice(0, 320) : '',
      confidence:
        typeof rec.confidence === 'number' && Number.isFinite(rec.confidence)
          ? Math.max(0, Math.min(100, Math.round(rec.confidence)))
          : 0,
      verification,
    });
  }
  return out;
}

async function startServer() {
  const app = express();
  const basePath =
    process.env.BASE_PATH !== undefined
      ? normalizeBasePath(process.env.BASE_PATH)
      : '/adresownik';
  const apiRouter = express.Router();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  apiRouter.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  const defaultJsonParser = express.json({ limit: '2mb' });
  apiRouter.use((req, res, next) => {
    if (req.path === '/recon-pdf') {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  apiRouter.get('/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'adresownik-api',
      version: APP_VERSION,
      basePath: basePath || '/',
    });
  });

  apiRouter.post('/extract', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Zbyt wiele zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawUrl = typeof body?.url === 'string' ? body.url : '';
    const crawlSubpages = body?.crawlSubpages !== false;
    const maxSubpages = parseMaxSubpages(body?.maxSubpages);
    const scanCtSubdomains = body?.scanCtSubdomains !== false;
    const maxCtSubdomains = parseMaxCtSubdomains(body?.maxCtSubdomains);
    const excludeUrls = parseUrlList(body?.excludeUrls, 5000);
    const seedUrls = parseUrlList(body?.seedUrls, 2500);
    const crawlerConfig = sanitizeCrawlerConfig(
      body?.crawlerConfig as Partial<CrawlerConfig> | undefined
    );

    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'Wpisz adres WWW strony do przeskanowania.' });
      return;
    }

    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const result = await runWebsiteExtraction(rawUrl, crawlSubpages, maxSubpages, {
        signal: controller.signal,
        excludeUrls,
        seedUrls,
        scanCtSubdomains,
        maxCtSubdomains,
        crawlerConfig,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof SafeFetchError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: 'Wystąpił nieoczekiwany błąd podczas analizy strony. Spróbuj ponownie.',
      });
    }
  });

  apiRouter.post('/extract-stream', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Zbyt wiele zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawUrl = typeof body?.url === 'string' ? body.url : '';
    const crawlSubpages = body?.crawlSubpages !== false;
    const maxSubpages = parseMaxSubpages(body?.maxSubpages);
    const scanCtSubdomains = body?.scanCtSubdomains !== false;
    const maxCtSubdomains = parseMaxCtSubdomains(body?.maxCtSubdomains);
    const excludeUrls = parseUrlList(body?.excludeUrls, 5000);
    const seedUrls = parseUrlList(body?.seedUrls, 2500);
    const crawlerConfig = sanitizeCrawlerConfig(
      body?.crawlerConfig as Partial<CrawlerConfig> | undefined
    );

    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'Wpisz adres WWW strony do przeskanowania.' });
      return;
    }

    req.setTimeout(0);
    res.setTimeout(0);
    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const controller = new AbortController();
    let clientDisconnected = false;

    const keepAliveTimer = setInterval(() => {
      if (!clientDisconnected && !res.writableEnded) {
        try {
          res.write('\n');
        } catch {
          // ignore write error on closed socket
        }
      }
    }, 8_000);

    res.on('close', () => {
      clearInterval(keepAliveTimer);
      if (!res.writableEnded) {
        clientDisconnected = true;
        controller.abort();
      }
    });

    const writeEvent = (event: ExtractionStreamEvent) => {
      if (clientDisconnected || res.writableEnded) return;
      res.write(`${JSON.stringify(event)}\n`);
    };

    try {
      const result = await runWebsiteExtraction(rawUrl, crawlSubpages, maxSubpages, {
        signal: controller.signal,
        excludeUrls,
        seedUrls,
        scanCtSubdomains,
        maxCtSubdomains,
        crawlerConfig,
        onProgress: (progress, partialResult) => {
          writeEvent({ type: 'progress', progress, partialResult });
        },
      });
      writeEvent({ type: 'done', result });
    } catch (err) {
      if (!clientDisconnected) {
        const message =
          err instanceof SafeFetchError
            ? err.message
            : 'Wystąpił nieoczekiwany błąd podczas analizy strony. Spróbuj ponownie.';
        writeEvent({ type: 'error', error: message });
      }
    } finally {
      clearInterval(keepAliveTimer);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  apiRouter.post('/extract-manual', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Zbyt wiele zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const content = typeof body?.content === 'string' ? body.content : '';
    const label =
      typeof body?.label === 'string' && body.label.trim()
        ? body.label.trim().slice(0, 120)
        : 'Wklejony tekst / HTML';

    if (!content.trim()) {
      res.status(400).json({ error: 'Wklej treść strony lub kod HTML do analizy.' });
      return;
    }

    if (content.length > 900_000) {
      res.status(413).json({ error: 'Wklejona treść jest zbyt duża (maksymalnie ok. 900 KB).' });
      return;
    }

    try {
      const result = runManualContentExtraction(content, label);
      res.json(result);
    } catch {
      res.status(500).json({
        error: 'Nie udało się przeanalizować wklejonej treści.',
      });
    }
  });

  apiRouter.post('/verify-emails', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Zbyt wiele zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      });
      return;
    }

    const body = req.body as { emails?: unknown } | undefined;
    if (!Array.isArray(body?.emails) || body.emails.length === 0) {
      res.status(400).json({ error: 'Przekaż listę adresów e-mail do weryfikacji.' });
      return;
    }

    const emails = body.emails.filter((e): e is string => typeof e === 'string').slice(0, 500);
    if (emails.length === 0) {
      res.status(400).json({ error: 'Brak poprawnych adresów e-mail do sprawdzenia.' });
      return;
    }

    try {
      const results = await verifyEmailsBatch(emails);
      res.json({ results });
    } catch {
      res.status(500).json({
        error: 'Nie udało się zweryfikować adresów e-mail (błąd DNS). Spróbuj ponownie.',
      });
    }
  });

  apiRouter.post('/inspect-site-file', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Zbyt wiele zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawUrl = typeof body?.url === 'string' ? body.url : '';
    const rawFile = body?.file;
    const userAgent = typeof body?.userAgent === 'string' ? body.userAgent : undefined;

    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'Wpisz adres WWW strony, aby sprawdzić jej pliki.' });
      return;
    }

    if (rawFile !== 'robots' && rawFile !== 'security') {
      res.status(400).json({ error: 'Nieprawidłowy typ pliku (obsługiwane: robots, security).' });
      return;
    }

    const file: SiteFileKind = rawFile;
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const result = await inspectSiteWellKnownFile(rawUrl, file, {
        userAgent,
        signal: controller.signal,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof SafeFetchError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: 'Nie udało się pobrać zawartości pliku ze wskazanej domeny.',
      });
    }
  });

  apiRouter.post('/recon', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Zbyt wiele zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawUrl = typeof body?.url === 'string' ? body.url : '';
    const userAgent = typeof body?.userAgent === 'string' ? body.userAgent : undefined;
    const config = sanitizeReconConfig(body?.config as Partial<ReconConfig> | undefined);
    const crawlSubpages = body?.crawlSubpages !== false;
    const maxSubpages = parseMaxSubpages(body?.maxSubpages);
    const excludeUrls = parseUrlList(body?.excludeUrls, 5000);
    const seedUrls = parseUrlList(body?.seedUrls, 2500);
    const crawlerConfig = sanitizeCrawlerConfig(
      body?.crawlerConfig as Partial<CrawlerConfig> | undefined
    );

    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'Wpisz adres WWW strony do rekonesansu.' });
      return;
    }

    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const result = await runDomainRecon(rawUrl, {
        userAgent,
        config,
        crawlSubpages,
        maxSubpages,
        excludeUrls,
        seedUrls,
        crawlerConfig,
        signal: controller.signal,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof SafeFetchError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({
        error: 'Wystąpił błąd podczas pasywnego rekonesansu domeny. Spróbuj ponownie.',
      });
    }
  });

  apiRouter.post('/recon-stream', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Zbyt wiele zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawUrl = typeof body?.url === 'string' ? body.url : '';
    const userAgent = typeof body?.userAgent === 'string' ? body.userAgent : undefined;
    const config = sanitizeReconConfig(body?.config as Partial<ReconConfig> | undefined);
    const crawlSubpages = body?.crawlSubpages !== false;
    const maxSubpages = parseMaxSubpages(body?.maxSubpages);
    const excludeUrls = parseUrlList(body?.excludeUrls, 5000);
    const seedUrls = parseUrlList(body?.seedUrls, 2500);
    const crawlerConfig = sanitizeCrawlerConfig(
      body?.crawlerConfig as Partial<CrawlerConfig> | undefined
    );

    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'Wpisz adres WWW strony do rekonesansu.' });
      return;
    }

    req.setTimeout(0);
    res.setTimeout(0);
    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const controller = new AbortController();
    let clientDisconnected = false;

    const keepAliveTimer = setInterval(() => {
      if (!clientDisconnected && !res.writableEnded) {
        try {
          res.write('\n');
        } catch {
          // ignore write error on closed socket
        }
      }
    }, 8_000);

    res.on('close', () => {
      clearInterval(keepAliveTimer);
      if (!res.writableEnded) {
        clientDisconnected = true;
        controller.abort();
      }
    });

    const writeEvent = (event: ReconStreamEvent) => {
      if (clientDisconnected || res.writableEnded) return;
      res.write(`${JSON.stringify(event)}\n`);
    };

    try {
      const result = await runDomainRecon(rawUrl, {
        userAgent,
        config,
        crawlSubpages,
        maxSubpages,
        excludeUrls,
        seedUrls,
        crawlerConfig,
        signal: controller.signal,
        onProgress: (progress, partialResult) => {
          writeEvent({ type: 'progress', progress, partialResult });
        },
      });
      writeEvent({ type: 'done', result });
    } catch (err) {
      if (!clientDisconnected) {
        const message =
          err instanceof SafeFetchError
            ? err.message
            : 'Wystąpił błąd podczas pasywnego rekonesansu domeny. Spróbuj ponownie.';
        writeEvent({ type: 'error', error: message });
      }
    } finally {
      clearInterval(keepAliveTimer);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  apiRouter.post('/recon-manual', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Zbyt wiele zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const content = typeof body?.content === 'string' ? body.content : '';
    const label =
      typeof body?.label === 'string' && body.label.trim()
        ? body.label.trim().slice(0, 120)
        : 'Wklejona treść / HTML';
    const checkRegistries = body?.checkRegistries !== false;

    if (!content.trim()) {
      res.status(400).json({ error: 'Wklej treść strony lub kod HTML do analizy.' });
      return;
    }

    if (content.length > 900_000) {
      res.status(413).json({ error: 'Wklejona treść jest zbyt duża (maksymalnie ok. 900 KB).' });
      return;
    }

    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const result = await runManualRecon(content, {
        label,
        checkRegistries,
        signal: controller.signal,
      });
      res.json(result);
    } catch {
      res.status(500).json({
        error: 'Nie udało się przeanalizować wklejonej treści.',
      });
    }
  });

  apiRouter.post('/recon-pdf', express.json({ limit: '5mb' }), async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Zbyt wiele zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      });
      return;
    }

    const body = req.body as
      | {
          result?: DomainReconResult;
          contacts?: ExtractedContact[];
          tags?: unknown;
          notes?: unknown;
        }
      | undefined;
    const report = body?.result;
    if (!report || typeof report !== 'object' || typeof report.hostname !== 'string') {
      res.status(400).json({ error: 'Brak poprawnych danych raportu do wygenerowania pliku PDF.' });
      return;
    }

    const contacts = sanitizeAttachedContacts(body?.contacts);
    const tags = Array.isArray(body?.tags)
      ? body.tags
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().slice(0, 32))
          .filter(Boolean)
          .slice(0, 12)
      : [];
    const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 4000) : '';

    try {
      const pdfBuffer = await generateReconPdfBuffer(report, { contacts, tags, notes });
      const safeHost = sanitizePdfFilenameHost(report.hostname);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const filename =
        contacts.length > 0
          ? `raport-osint-kontakty-${safeHost}-${dateStamp}.pdf`
          : `rekonesans-${safeHost}-${dateStamp}.pdf`;

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.send(pdfBuffer);
    } catch {
      res.status(500).json({
        error: 'Nie udało się wygenerować raportu PDF. Spróbuj ponownie.',
      });
    }
  });

  apiRouter.get('/manual-pdf', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        error: 'Zbyt wiele zapytań w krótkim czasie. Odczekaj chwilę i spróbuj ponownie.',
      });
      return;
    }

    try {
      const pdfBuffer = await generateManualPdfBuffer();
      const safeVer = APP_VERSION.replace(/[^0-9.a-zA-Z-]/g, '') || 'latest';
      const filename = `adresownik-instrukcja-obslugi-v${safeVer}.pdf`;

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.send(pdfBuffer);
    } catch {
      res.status(500).json({
        error: 'Nie udało się wygenerować instrukcji obsługi PDF. Spróbuj ponownie.',
      });
    }
  });

  apiRouter.use(
    (
      err: { status?: number; statusCode?: number; type?: string },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err?.type === 'entity.too.large' || err?.status === 413 || err?.statusCode === 413) {
        res.status(413).json({
          error: 'Przekroczono maksymalny dopuszczalny rozmiar żądania.',
        });
        return;
      }
      if (err?.type === 'entity.parse.failed' || err?.status === 400 || err?.statusCode === 400) {
        res.status(400).json({
          error: 'Nieprawidłowy format danych JSON w żądaniu.',
        });
        return;
      }
      res.status(500).json({
        error: 'Wystąpił nieoczekiwany błąd serwera API.',
      });
    }
  );

  app.use('/api', apiRouter);
  if (basePath) {
    app.use(`${basePath}/api`, apiRouter);
    app.get(basePath, (_req, res) => {
      res.redirect(302, `${basePath}/`);
    });
  }
  app.use('/:subpath/api', apiRouter);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (basePath) {
      app.use(basePath, express.static(distDir));
    }
    app.use(express.static(distDir));
    app.get(/^(?!\/(?:[^/]+\/)?api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}${basePath || '/'}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
