import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_ALLOWED_SUBPAGES,
  runManualContentExtraction,
  runWebsiteExtraction,
  sanitizeCrawlerConfig,
} from './src/server/extractor.ts';
import { runDomainRecon } from './src/server/recon.ts';
import { SafeFetchError } from './src/server/safeFetch.ts';
import { inspectSiteWellKnownFile } from './src/server/siteFiles.ts';
import type {
  CrawlerConfig,
  ExtractionStreamEvent,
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.post('/api/extract', async (req, res) => {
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

  app.post('/api/extract-stream', async (req, res) => {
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
    const excludeUrls = parseUrlList(body?.excludeUrls, 5000);
    const seedUrls = parseUrlList(body?.seedUrls, 2500);
    const crawlerConfig = sanitizeCrawlerConfig(
      body?.crawlerConfig as Partial<CrawlerConfig> | undefined
    );

    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'Wpisz adres WWW strony do przeskanowania.' });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const controller = new AbortController();
    let clientDisconnected = false;

    res.on('close', () => {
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
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/extract-manual', (req, res) => {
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

  app.post('/api/inspect-site-file', async (req, res) => {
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

  app.post('/api/recon', async (req, res) => {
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

  app.post('/api/recon-stream', async (req, res) => {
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

    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'Wpisz adres WWW strony do rekonesansu.' });
      return;
    }

    res.status(200);
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const controller = new AbortController();
    let clientDisconnected = false;

    res.on('close', () => {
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
        signal: controller.signal,
        onProgress: (progress) => {
          writeEvent({ type: 'progress', progress });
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
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
