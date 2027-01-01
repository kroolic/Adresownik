import type { ReconThumbnailInfo } from '../types.ts';
import { assertPublicHost, normalizeUrlInput } from './safeFetch.ts';

const MAX_THUMBNAIL_BYTES = 2_200_000; // 2.2 MB safety cap
const MIN_THUMBNAIL_BYTES = 3_500; // reject tiny broken placeholders
const MAX_IMAGE_REDIRECTS = 3;

function detectImageMimeFromMagic(buf: Buffer): 'image/png' | 'image/jpeg' | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  return null;
}

async function readBoundedBuffer(
  res: Response,
  maxBytes: number,
  timeoutController: AbortController
): Promise<Buffer | null> {
  const contentLength = Number(res.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return null;
  }

  const reader = res.body?.getReader();
  if (!reader) {
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) return null;
    return Buffer.from(ab);
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        timeoutController.abort();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

async function fetchValidatedImage(
  rawUrl: string,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ buffer: Buffer; mimeType: 'image/png' | 'image/jpeg' } | null> {
  let currentUrl: URL;
  try {
    currentUrl = normalizeUrlInput(rawUrl);
  } catch {
    return null;
  }

  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
  const onParentAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    for (let hop = 0; hop <= MAX_IMAGE_REDIRECTS; hop += 1) {
      if (timeoutController.signal.aborted) return null;
      await assertPublicHost(currentUrl);

      const res = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: timeoutController.signal,
        headers: {
          Accept: 'image/png,image/jpeg,image/*;q=0.8',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || hop === MAX_IMAGE_REDIRECTS) return null;
        try {
          const next = new URL(location, currentUrl);
          if (next.protocol !== 'http:' && next.protocol !== 'https:') return null;
          currentUrl = next;
          continue;
        } catch {
          return null;
        }
      }

      if (!res.ok) return null;

      const buffer = await readBoundedBuffer(res, MAX_THUMBNAIL_BYTES, timeoutController);
      if (!buffer || buffer.length < MIN_THUMBNAIL_BYTES) return null;

      const mimeType = detectImageMimeFromMagic(buffer);
      if (!mimeType) return null;

      return { buffer, mimeType };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onParentAbort);
  }
}

export function emptyThumbnail(targetUrl = ''): ReconThumbnailInfo {
  return {
    available: false,
    dataUrl: '',
    mimeType: '',
    source: 'none',
    provider: '',
    capturedUrl: targetUrl,
    capturedAt: '',
  };
}

export async function captureHomepageThumbnail(
  targetUrl: string,
  options?: {
    ogImageUrl?: string;
    signal?: AbortSignal;
  }
): Promise<ReconThumbnailInfo> {
  const capturedAt = new Date().toISOString();
  let parsedTarget: URL;
  try {
    parsedTarget = normalizeUrlInput(targetUrl);
    await assertPublicHost(parsedTarget);
  } catch {
    return {
      ...emptyThumbnail(targetUrl),
      capturedAt,
      note: 'Nieprawidłowy lub niedostępny adres publiczny do wygenerowania miniaturki.',
    };
  }

  const canonicalTarget = parsedTarget.toString();

  // Provider 1: thum.io (fast, compact ~70–150 KB PNG screenshot 1200x750)
  const thumUrl = `https://image.thum.io/get/width/1200/crop/750/noanimate/${canonicalTarget}`;
  const thumImg = await fetchValidatedImage(thumUrl, 11_000, options?.signal);
  if (thumImg) {
    return {
      available: true,
      dataUrl: `data:${thumImg.mimeType};base64,${thumImg.buffer.toString('base64')}`,
      mimeType: thumImg.mimeType,
      source: 'screenshot',
      provider: 'thum.io',
      capturedUrl: canonicalTarget,
      capturedAt,
    };
  }

  // Provider 2: Microlink screenshot endpoint (JPEG 1280x800 fallback)
  if (!options?.signal?.aborted) {
    const microlinkUrl = `https://api.microlink.io/?url=${encodeURIComponent(
      canonicalTarget
    )}&screenshot=true&screenshot.type=jpeg&viewport.width=1280&viewport.height=800&meta=false&embed=screenshot.url`;
    const microImg = await fetchValidatedImage(microlinkUrl, 12_000, options?.signal);
    if (microImg) {
      return {
        available: true,
        dataUrl: `data:${microImg.mimeType};base64,${microImg.buffer.toString('base64')}`,
        mimeType: microImg.mimeType,
        source: 'screenshot',
        provider: 'Microlink',
        capturedUrl: canonicalTarget,
        capturedAt,
      };
    }
  }

  // Provider 3: OpenGraph image fallback from the homepage itself
  if (options?.ogImageUrl && !options?.signal?.aborted) {
    try {
      const resolvedOg = new URL(options.ogImageUrl, canonicalTarget).toString();
      const ogImg = await fetchValidatedImage(resolvedOg, 8_000, options?.signal);
      if (ogImg) {
        return {
          available: true,
          dataUrl: `data:${ogImg.mimeType};base64,${ogImg.buffer.toString('base64')}`,
          mimeType: ogImg.mimeType,
          source: 'og_image',
          provider: 'OpenGraph (og:image)',
          capturedUrl: canonicalTarget,
          capturedAt,
          note: 'Zrzut ekranu był niedostępny — użyto grafiki podglądu og:image ze strony.',
        };
      }
    } catch {
      // ignore invalid og:image URL
    }
  }

  return {
    ...emptyThumbnail(canonicalTarget),
    capturedAt,
    note: 'Nie udało się pobrać miniaturki strony głównej (przekroczony limit czasu lub blokada renderowania).',
  };
}
