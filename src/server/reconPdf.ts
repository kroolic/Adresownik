import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import type { DomainReconResult, ExtractedContact } from '../types.ts';
import { labelCategory, labelVerificationStatus } from '../utils/export.ts';
import { RECON_DESCRIPTIONS } from '../utils/reconDescriptions.ts';
import { APP_VERSION } from '../version.ts';
import { drawAdresownikLogo } from './manualPdf.ts';

const SANS_REGULAR_CANDIDATES = [
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
];
const SANS_BOLD_CANDIDATES = [
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
];
const MONO_REGULAR_CANDIDATES = [
  '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
];
const MONO_BOLD_CANDIDATES = [
  '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
];

const MAX_EMBED_IMAGE_BYTES = 2_500_000;

function pickExistingPath(candidates: string[]): string | null {
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // skip
    }
  }
  return null;
}

function safeStr(val: unknown, maxLen = 600): string {
  if (typeof val !== 'string') return '';
  return val
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function safeArr<T>(val: readonly T[] | undefined | null, maxItems = 400): T[] {
  if (!Array.isArray(val)) return [];
  return val.slice(0, maxItems) as T[];
}

function formatDatePl(raw?: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return safeStr(raw, 60) || '—';
  return d.toLocaleString('pl-PL', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDurationMs(ms?: number): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)} s`;
  const m = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${m} min ${rem} s`;
}

function decodeValidatedThumbnailBuffer(dataUrl?: string): Buffer | null {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const declaredType = match[1];
  const base64Body = match[2];
  if (base64Body.length > Math.ceil((MAX_EMBED_IMAGE_BYTES * 4) / 3) + 16) return null;
  const buf = Buffer.from(base64Body, 'base64');
  if (buf.length < 12 || buf.length > MAX_EMBED_IMAGE_BYTES) return null;

  if (declaredType === 'png') {
    const isPng =
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a;
    return isPng ? buf : null;
  }

  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  return isJpeg ? buf : null;
}

export function sanitizePdfFilenameHost(hostname?: string): string {
  const cleaned = safeStr(hostname, 80)
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/\.{2,}/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'raport';
}

export async function generateReconPdfBuffer(
  result: DomainReconResult,
  options?: { contacts?: ExtractedContact[]; tags?: string[]; notes?: string }
): Promise<Buffer> {
  const attachedContacts = safeArr(options?.contacts, 500).filter(
    (c): c is ExtractedContact =>
      Boolean(c && typeof c === 'object' && typeof c.email === 'string' && c.email.trim().length > 0)
  );
  const reportTags = safeArr(options?.tags, 12)
    .map((t) => safeStr(t, 32))
    .filter(Boolean);
  const reportNotes = typeof options?.notes === 'string' ? options.notes.trim().slice(0, 4000) : '';
  return new Promise((resolve, reject) => {
    const MARGIN_TOP = 42;
    const MARGIN_BOTTOM = 48;
    const MARGIN_X = 42;

    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: MARGIN_TOP, bottom: MARGIN_BOTTOM, left: MARGIN_X, right: MARGIN_X },
      bufferPages: true,
      autoFirstPage: true,
      info: {
        Title:
          attachedContacts.length > 0
            ? `Wspólny raport OSINT + kontakty e-mail — ${safeStr(result.hostname, 100) || 'Domena'}`
            : `Raport rekonesansu domeny — ${safeStr(result.hostname, 100) || 'Domena'}`,
        Author: 'Educational OSINT Audit Tool',
        Subject:
          attachedContacts.length > 0
            ? 'Pasywny rekonesans domeny (OSINT) i wykaz kontaktów e-mail'
            : 'Pasywny rekonesans domeny (OSINT)',
        CreationDate: new Date(),
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Register Unicode TTF fonts for full Polish diacritic support
    const sansRegPath = pickExistingPath(SANS_REGULAR_CANDIDATES);
    const sansBoldPath = pickExistingPath(SANS_BOLD_CANDIDATES);
    const monoRegPath = pickExistingPath(MONO_REGULAR_CANDIDATES);
    const monoBoldPath = pickExistingPath(MONO_BOLD_CANDIDATES);

    const FONT_SANS = sansRegPath ? 'Sans' : 'Helvetica';
    const FONT_SANS_BOLD = sansBoldPath ? 'SansBold' : 'Helvetica-Bold';
    const FONT_MONO = monoRegPath ? 'Mono' : 'Courier';
    const FONT_MONO_BOLD = monoBoldPath ? 'MonoBold' : 'Courier-Bold';

    if (sansRegPath) doc.registerFont('Sans', sansRegPath);
    if (sansBoldPath) doc.registerFont('SansBold', sansBoldPath);
    if (monoRegPath) doc.registerFont('Mono', monoRegPath);
    if (monoBoldPath) doc.registerFont('MonoBold', monoBoldPath);

    const C = {
      ink: '#0f172a',
      slate800: '#1e293b',
      slate700: '#334155',
      slate500: '#64748b',
      slate400: '#94a3b8',
      slate200: '#e2e8f0',
      slate100: '#f1f5f9',
      slate50: '#f8fafc',
      blue: '#1d4ed8',
      blueSoft: '#eff6ff',
      emerald: '#047857',
      emeraldBg: '#ecfdf5',
      red: '#b91c1c',
      redBg: '#fef2f2',
      amberBg: '#fffbeb',
      amberBorder: '#fcd34d',
      amberText: '#92400e',
      white: '#ffffff',
    };

    const pageWidth = doc.page.width - MARGIN_X * 2;
    const leftX = MARGIN_X;
    const maxContentY = doc.page.height - MARGIN_BOTTOM - 6;

    // Track cursor explicitly so PDFKit auto-pagination NEVER collides with our layout math
    let cursorY = MARGIN_TOP;
    let kvStripeIndex = 0;

    const addNewPage = () => {
      doc.addPage();
      cursorY = MARGIN_TOP;
    };

    const ensureSpace = (neededPt: number) => {
      if (cursorY + neededPt > maxContentY && cursorY > MARGIN_TOP + 4) {
        addNewPage();
      }
    };

    const measureH = (text: string, font: string, size: number, width: number): number => {
      doc.font(font).fontSize(size);
      return Math.ceil(doc.heightOfString(text, { width, lineGap: 1.5 }));
    };

    const drawTextAt = (
      text: string,
      x: number,
      y: number,
      opts: {
        font: string;
        size: number;
        color: string;
        width: number;
        align?: 'left' | 'right' | 'center';
        ellipsis?: boolean;
        height?: number;
      }
    ) => {
      // Temporarily relax bottom margin during single measured draw so PDFKit never spawns phantom pages
      const prevBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc
        .font(opts.font)
        .fontSize(opts.size)
        .fillColor(opts.color)
        .text(text, x, y, {
          width: opts.width,
          align: opts.align || 'left',
          lineGap: 1.5,
          ellipsis: opts.ellipsis,
          height: opts.height,
        });
      doc.page.margins.bottom = prevBottom;
    };

    const drawSectionHeader = (num: string, title: string, description?: string) => {
      kvStripeIndex = 0;
      const cleanDesc = description ? safeStr(description, 420) : '';
      const barH = 24;
      const descTextH = cleanDesc ? measureH(cleanDesc, FONT_SANS, 7.6, pageWidth - 18) : 0;
      const descBoxH = cleanDesc ? descTextH + 10 : 0;

      // Keep section header + description box together with at least ~46pt of following content
      ensureSpace(barH + descBoxH + 54);
      if (cursorY > MARGIN_TOP + 6) cursorY += 10;

      doc.roundedRect(leftX, cursorY, pageWidth, barH, 3).fill(C.slate100);
      doc.rect(leftX, cursorY, 3.5, barH).fill(C.blue);

      // Section number badge
      drawTextAt(num, leftX + 10, cursorY + 6.5, {
        font: FONT_MONO_BOLD,
        size: 9,
        color: C.blue,
        width: 24,
      });
      drawTextAt(title, leftX + 30, cursorY + 6, {
        font: FONT_SANS_BOLD,
        size: 10.2,
        color: C.ink,
        width: pageWidth - 38,
      });

      cursorY += barH + (cleanDesc ? 4 : 8);

      if (cleanDesc) {
        doc.roundedRect(leftX, cursorY, pageWidth, descBoxH, 2.5).fill(C.blueSoft);
        doc.rect(leftX, cursorY, 2, descBoxH).fill(C.blue);
        drawTextAt(cleanDesc, leftX + 9, cursorY + 5, {
          font: FONT_SANS,
          size: 7.6,
          color: C.slate700,
          width: pageWidth - 18,
        });
        cursorY += descBoxH + 6;
      }
    };

    const drawSubHeading = (title: string, description?: string) => {
      kvStripeIndex = 0;
      const cleanDesc = description ? safeStr(description, 360) : '';
      const descH = cleanDesc ? measureH(cleanDesc, FONT_SANS, 7.5, pageWidth - 6) + 5 : 0;
      ensureSpace(40 + descH);
      if (cursorY > MARGIN_TOP + 6) cursorY += 4;
      drawTextAt(title.toUpperCase(), leftX, cursorY, {
        font: FONT_SANS_BOLD,
        size: 7.8,
        color: C.blue,
        width: pageWidth,
      });
      cursorY += 13;
      doc
        .moveTo(leftX, cursorY - 2)
        .lineTo(leftX + pageWidth, cursorY - 2)
        .strokeColor(C.slate200)
        .lineWidth(0.6)
        .stroke();
      cursorY += 3;

      if (cleanDesc) {
        drawTextAt(cleanDesc, leftX + 2, cursorY, {
          font: FONT_SANS,
          size: 7.5,
          color: C.slate500,
          width: pageWidth - 6,
        });
        cursorY += descH;
      }
    };

    const drawKeyValue = (
      label: string,
      value: string,
      options?: {
        mono?: boolean;
        badge?: { text: string; tone: 'emerald' | 'amber' | 'red' | 'neutral' };
      }
    ) => {
      const cleanVal = safeStr(value, 520);
      if (!cleanVal && !options?.badge) return;

      const labelW = 148;
      const valX = leftX + labelW + 10;
      const valW = pageWidth - labelW - 14;
      const valFont = options?.mono ? FONT_MONO : FONT_SANS;
      const valSize = options?.mono ? 7.7 : 8.4;

      const labelH = measureH(label, FONT_SANS_BOLD, 8.2, labelW);
      const valText = cleanVal || '';
      let bw = 0;
      if (options?.badge) {
        doc.font(FONT_SANS_BOLD).fontSize(7.2);
        bw = Math.min(96, Math.ceil(doc.widthOfString(options.badge.text)) + 12);
      }

      const effectiveValX = options?.badge ? valX + bw + 8 : valX;
      const effectiveValW = options?.badge
        ? Math.max(60, leftX + pageWidth - effectiveValX - 4)
        : valW;
      const valH = valText ? measureH(valText, valFont, valSize, effectiveValW) : 11;
      const padY = 4.5;
      const rowH = Math.max(labelH, valH, 13) + padY * 2;

      ensureSpace(rowH);

      if (kvStripeIndex % 2 === 1) {
        doc.rect(leftX, cursorY, pageWidth, rowH).fill(C.slate50);
      }
      kvStripeIndex += 1;

      drawTextAt(label, leftX + 6, cursorY + padY, {
        font: FONT_SANS_BOLD,
        size: 8.2,
        color: C.slate500,
        width: labelW - 6,
      });

      if (options?.badge) {
        const badgeColors = {
          emerald: { bg: C.emeraldBg, fg: C.emerald },
          amber: { bg: C.amberBg, fg: C.amberText },
          red: { bg: C.redBg, fg: C.red },
          neutral: { bg: C.slate100, fg: C.slate700 },
        }[options.badge.tone];

        doc.roundedRect(valX, cursorY + padY - 1, bw, 13, 2.5).fill(badgeColors.bg);
        drawTextAt(options.badge.text, valX + 6, cursorY + padY + 1, {
          font: FONT_SANS_BOLD,
          size: 7.2,
          color: badgeColors.fg,
          width: bw - 10,
        });

        if (valText) {
          drawTextAt(valText, effectiveValX, cursorY + padY, {
            font: valFont,
            size: valSize,
            color: C.slate800,
            width: effectiveValW,
          });
        }
      } else {
        drawTextAt(valText, valX, cursorY + padY, {
          font: valFont,
          size: valSize,
          color: C.ink,
          width: valW,
        });
      }

      cursorY += rowH;

      doc
        .moveTo(leftX, cursorY)
        .lineTo(leftX + pageWidth, cursorY)
        .strokeColor('#eef2f6')
        .lineWidth(0.5)
        .stroke();
    };

    const drawMutedNote = (text: string) => {
      const clean = safeStr(text, 500);
      if (!clean) return;
      const h = measureH(clean, FONT_SANS, 8.2, pageWidth - 8) + 8;
      ensureSpace(h);
      drawTextAt(clean, leftX + 4, cursorY + 3, {
        font: FONT_SANS,
        size: 8.2,
        color: C.slate500,
        width: pageWidth - 8,
      });
      cursorY += h;
    };

    const drawBulletList = (items: string[], mono = false) => {
      const font = mono ? FONT_MONO : FONT_SANS;
      const size = mono ? 7.6 : 8.3;
      for (const raw of items) {
        const clean = safeStr(raw, 340);
        if (!clean) continue;
        const h = measureH(clean, font, size, pageWidth - 18) + 4;
        ensureSpace(h);
        drawTextAt('•', leftX + 6, cursorY + 1, {
          font: FONT_SANS_BOLD,
          size: 8.5,
          color: C.blue,
          width: 10,
        });
        drawTextAt(clean, leftX + 16, cursorY + 1, {
          font,
          size,
          color: C.slate700,
          width: pageWidth - 18,
        });
        cursorY += h;
      }
      cursorY += 3;
    };

    // =========================================================================
    // EXECUTIVE HEADER BANNER
    // =========================================================================
    const hostname = safeStr(result.hostname, 120) || 'Nieznana domena';
    const finalUrl = safeStr(result.finalUrl || result.targetUrl, 220);
    const scannedAtFormatted = formatDatePl(result.scannedAt);
    const durationFormatted = formatDurationMs(result.durationMs);
    const mods = result.enabledModules;

    // Top thin brand rule
    doc.rect(leftX, cursorY, pageWidth, 3).fill(C.blue);
    cursorY += 10;

    const logoSize = 36;
    const headerTextX = leftX + logoSize + 12;
    const headerTextW = pageWidth - logoSize - 12;
    drawAdresownikLogo(doc, leftX, cursorY + 1, logoSize);

    drawTextAt(
      `ADRESOWNIK v${APP_VERSION}  ·  RAPORT PASYWNEGO REKONESANSU DOMENY (OSINT)`,
      headerTextX,
      cursorY,
      {
        font: FONT_SANS_BOLD,
        size: 7.5,
        color: C.blue,
        width: headerTextW,
      }
    );
    cursorY += 13;

    const hostH = measureH(hostname, FONT_SANS_BOLD, 18, headerTextW);
    drawTextAt(hostname, headerTextX, cursorY, {
      font: FONT_SANS_BOLD,
      size: 18,
      color: C.ink,
      width: headerTextW,
    });
    cursorY += Math.max(hostH + 3, logoSize - 10);

    const subtitleLine = `${finalUrl}   |   Wygenerowano: ${scannedAtFormatted}   |   Czas analizy: ${durationFormatted}`;
    const subH = measureH(subtitleLine, FONT_MONO, 7.6, pageWidth);
    drawTextAt(subtitleLine, leftX, cursorY, {
      font: FONT_MONO,
      size: 7.6,
      color: C.slate500,
      width: pageWidth,
    });
    cursorY += subH + 10;

    // =========================================================================
    // 4-METRIC EXECUTIVE KPI STRIP
    // =========================================================================
    const pagesCount =
      safeArr(result.pagesScanned).length || safeArr(result.business?.extraPagesChecked).length || 1;
    const idCount =
      safeArr(result.business?.identifiers?.nip).length +
      safeArr(result.business?.identifiers?.regon).length +
      safeArr(result.business?.identifiers?.krs).length +
      safeArr(result.business?.identifiers?.vatEu).length;
    const phoneCount = safeArr(result.business?.phones).length;
    const secHeaders = safeArr(result.httpAndTech?.securityHeaders);
    const presentSec = secHeaders.filter((h) => h.present).length;
    const ctCount = result.ctSubdomains?.available ? result.ctSubdomains.totalUniqueSubdomains : 0;

    const kpiH = 44;
    const kpiW = pageWidth / 4;
    const kpis = [
      { label: 'Przeskanowane strony', value: String(pagesCount) },
      { label: 'Telefony / ID firmowe', value: `${phoneCount} / ${idCount}` },
      {
        label: 'Nagłówki bezp. HTTP',
        value: secHeaders.length > 0 ? `${presentSec} / ${secHeaders.length}` : '—',
      },
      {
        label: 'Subdomeny CT / TLS',
        value: `${ctCount} / ${
          result.tls?.available
            ? result.tls.isExpired
              ? 'Wygasł'
              : result.tls.daysRemaining !== null
                ? `${result.tls.daysRemaining} d.`
                : 'OK'
            : 'Brak'
        }`,
      },
    ];

    doc.roundedRect(leftX, cursorY, pageWidth, kpiH, 4).fillAndStroke(C.slate50, C.slate200);
    kpis.forEach((kpi, idx) => {
      const cellX = leftX + idx * kpiW + 10;
      if (idx > 0) {
        doc
          .moveTo(leftX + idx * kpiW, cursorY + 9)
          .lineTo(leftX + idx * kpiW, cursorY + kpiH - 9)
          .strokeColor(C.slate200)
          .lineWidth(0.7)
          .stroke();
      }
      drawTextAt(kpi.label, cellX, cursorY + 8, {
        font: FONT_SANS,
        size: 7.4,
        color: C.slate500,
        width: kpiW - 14,
      });
      drawTextAt(kpi.value, cellX, cursorY + 21, {
        font: FONT_MONO_BOLD,
        size: 11,
        color: C.ink,
        width: kpiW - 14,
      });
    });
    cursorY += kpiH + 12;

    // =========================================================================
    // HOMEPAGE THUMBNAIL (BROWSER-FRAMED SCREENSHOT)
    // =========================================================================
    const thumbBuf = result.thumbnail?.available
      ? decodeValidatedThumbnailBuffer(result.thumbnail.dataUrl)
      : null;

    if (thumbBuf) {
      const frameH = 236;
      const chromeH = 22;
      const captionH = 18;
      ensureSpace(frameH + 8);

      // Outer card
      doc.roundedRect(leftX, cursorY, pageWidth, frameH, 5).fillAndStroke(C.white, C.slate200);

      // Browser chrome top bar
      doc.roundedRect(leftX, cursorY, pageWidth, chromeH, 5).fill(C.slate100);
      doc.rect(leftX, cursorY + chromeH - 4, pageWidth, 4).fill(C.slate100);
      doc
        .moveTo(leftX, cursorY + chromeH)
        .lineTo(leftX + pageWidth, cursorY + chromeH)
        .strokeColor(C.slate200)
        .lineWidth(0.6)
        .stroke();

      // Subtle browser window dots
      doc.circle(leftX + 12, cursorY + 11, 2.5).fill('#cbd5e1');
      doc.circle(leftX + 21, cursorY + 11, 2.5).fill('#cbd5e1');
      doc.circle(leftX + 30, cursorY + 11, 2.5).fill('#cbd5e1');

      drawTextAt(safeStr(result.thumbnail?.capturedUrl || finalUrl, 90), leftX + 42, cursorY + 7, {
        font: FONT_MONO,
        size: 7.2,
        color: C.slate500,
        width: pageWidth - 130,
        ellipsis: true,
        height: 11,
      });

      const providerLabel = safeStr(result.thumbnail?.provider, 40) || 'Zrzut ekranu';
      drawTextAt(providerLabel, leftX + pageWidth - 84, cursorY + 7, {
        font: FONT_SANS_BOLD,
        size: 7,
        color: C.slate500,
        width: 76,
        align: 'right',
      });

      // Image container
      const imgAreaY = cursorY + chromeH + 6;
      const imgAreaH = frameH - chromeH - captionH - 10;
      try {
        doc.image(thumbBuf, leftX + 10, imgAreaY, {
          fit: [pageWidth - 20, imgAreaH],
          align: 'center',
          valign: 'center',
        });
      } catch {
        drawTextAt(
          'Nie udało się osadzić obrazu miniaturki w dokumencie PDF.',
          leftX + 12,
          imgAreaY + 70,
          { font: FONT_SANS, size: 8.5, color: C.slate500, width: pageWidth - 24, align: 'center' }
        );
      }

      // Caption strip
      const capY = cursorY + frameH - captionH;
      doc
        .moveTo(leftX, capY)
        .lineTo(leftX + pageWidth, capY)
        .strokeColor(C.slate200)
        .lineWidth(0.5)
        .stroke();
      drawTextAt(
        `Miniaturka strony głównej · ${safeStr(result.business?.meta?.title || hostname, 95)}`,
        leftX + 10,
        capY + 5,
        {
          font: FONT_SANS,
          size: 7.4,
          color: C.slate500,
          width: pageWidth - 20,
          ellipsis: true,
          height: 10,
        }
      );

      cursorY += frameH + 10;
    }

    // =========================================================================
    // WARNINGS (Cloudflare/WAF, Circuit Breaker, early stop)
    // =========================================================================
    const warnings = safeArr<string>(result.warnings, 12)
      .map((w) => safeStr(w, 450))
      .filter(Boolean);
    if (warnings.length > 0) {
      const warnText = warnings.map((w) => `• ${w}`).join('\n');
      const warnH = measureH(warnText, FONT_SANS, 8.1, pageWidth - 22) + 16;
      ensureSpace(warnH + 6);
      doc.roundedRect(leftX, cursorY, pageWidth, warnH, 4).fillAndStroke(C.amberBg, C.amberBorder);
      doc.rect(leftX, cursorY, 3, warnH).fill('#d97706');
      drawTextAt(warnText, leftX + 12, cursorY + 8, {
        font: FONT_SANS,
        size: 8.1,
        color: C.amberText,
        width: pageWidth - 22,
      });
      cursorY += warnH + 10;
    }

    // =========================================================================
    // AUDITOR TAGS & NOTES (USER METADATA)
    // =========================================================================
    if (reportTags.length > 0 || reportNotes.length > 0) {
      const metaLines: string[] = [];
      if (reportTags.length > 0) {
        metaLines.push(`Tagi: ${reportTags.map((t) => `[${t}]`).join('  ')}`);
      }
      if (reportNotes.length > 0) {
        metaLines.push(`Notatki audytora: ${safeStr(reportNotes, 1500)}`);
      }
      const metaText = metaLines.join('\n');
      const metaH = measureH(metaText, FONT_SANS, 8.2, pageWidth - 22) + 16;
      ensureSpace(metaH + 6);
      doc.roundedRect(leftX, cursorY, pageWidth, metaH, 4).fillAndStroke(C.blueSoft, '#bfdbfe');
      doc.rect(leftX, cursorY, 3, metaH).fill(C.blue);
      drawTextAt(metaText, leftX + 12, cursorY + 8, {
        font: FONT_SANS,
        size: 8.2,
        color: C.slate800,
        width: pageWidth - 22,
      });
      cursorY += metaH + 10;
    }

    // =========================================================================
    // SECTION 00: SECURITY SCORECARD & REMEDIATION PLAN
    // =========================================================================
    if ((!mods || mods.securityScorecard) && result.securityScorecard) {
      const sc = result.securityScorecard;
      const allFindings = safeArr(sc.findings, 30);
      const criticalCount = allFindings.filter((f) => f.severity === 'critical').length;
      const highCount = allFindings.filter((f) => f.severity === 'high').length;
      const mediumCount = allFindings.filter((f) => f.severity === 'medium').length;
      drawSectionHeader(
        '00',
        `Ocena bezpieczeństwa (Scorecard): ${sc.grade} (${sc.score}/100)`,
        RECON_DESCRIPTIONS.securityScorecardSection
      );
      const scoreTone = sc.score >= 80 ? 'emerald' : sc.score >= 60 ? 'amber' : 'red';
      drawKeyValue(
        'Wynik ogólny',
        `${sc.score} / 100 pkt · Ocena ${sc.grade} · Krytyczne: ${criticalCount}  |  Wysokie: ${highCount}  |  Średnie: ${mediumCount}`,
        {
          badge: { text: `OCENA ${sc.grade}`, tone: scoreTone },
        }
      );
      if (sc.summary) {
        drawKeyValue('Podsumowanie', safeStr(sc.summary, 240));
      }

      const pillars = safeArr(sc.categoryScores, 8);
      if (pillars.length > 0) {
        drawSubHeading('Wyniki w filarach bezpieczeństwa');
        for (const p of pillars) {
          const pct = Math.round((p.score / Math.max(1, p.maxScore)) * 100);
          const pTone = pct >= 80 ? 'emerald' : pct >= 60 ? 'amber' : 'red';
          drawKeyValue(
            safeStr(p.name, 42),
            `${p.score} / ${p.maxScore} pkt (${pct}%)`,
            {
              badge: { text: `${p.score}/${p.maxScore}`, tone: pTone },
            }
          );
        }
      }

      const findings = allFindings.filter((f) => f.severity !== 'pass').slice(0, 14);
      if (findings.length > 0) {
        drawSubHeading(`Wykryte braki i rekomendacje naprawcze (${findings.length})`);
        drawBulletList(
          findings.map(
            (f) =>
              `[${f.severity.toUpperCase()}] ${safeStr(f.title, 70)} (${safeStr(f.category, 24)}): ${safeStr(f.detail, 170)}`
          )
        );
      }

      const remList = safeArr(sc.remediations, 8);
      if (remList.length > 0) {
        drawSubHeading('Przykładowe poprawki konfiguracyjne (Nginx / Apache / DNS)');
        for (const rem of remList) {
          drawKeyValue(
            `${safeStr(rem.title, 44)} (${safeStr(rem.platform, 20)})`,
            `${safeStr(rem.description, 150)}  |  Fragment: ${safeStr(rem.code.replace(/\n/g, ' ; '), 220)}`,
            { mono: true }
          );
        }
      }
    }

    // =========================================================================
    // SECTION 1: BUSINESS, CONTACTS & METADATA
    // =========================================================================
    if (!mods || mods.business) {
      drawSectionHeader(
        '01',
        'Dane kontaktowe, firmowe i metadane strony',
        RECON_DESCRIPTIONS.businessSection
      );
      const biz = result.business;

      drawSubHeading(
        'Identyfikatory firmowe i kontakt',
        `${RECON_DESCRIPTIONS.identifiers} ${RECON_DESCRIPTIONS.phones}`
      );
      drawKeyValue('NIP', safeArr<string>(biz?.identifiers?.nip).join(', ') || 'Brak wykrytych', {
        mono: true,
      });
      drawKeyValue(
        'VAT-EU',
        safeArr<string>(biz?.identifiers?.vatEu).join(', ') || 'Brak wykrytych',
        { mono: true }
      );
      drawKeyValue(
        'REGON',
        safeArr<string>(biz?.identifiers?.regon).join(', ') || 'Brak wykrytych',
        { mono: true }
      );
      drawKeyValue('KRS', safeArr<string>(biz?.identifiers?.krs).join(', ') || 'Brak wykrytych', {
        mono: true,
      });
      drawKeyValue(
        'Numery telefonów',
        safeArr<string>(biz?.phones).join(', ') || 'Brak wykrytych',
        { mono: true }
      );
      if (safeArr<string>(biz?.addresses).length > 0) {
        drawKeyValue('Adresy fizyczne', safeArr<string>(biz.addresses).join('  |  '));
      }
      if (safeArr<string>(biz?.openingHours).length > 0) {
        drawKeyValue('Godziny otwarcia', safeArr<string>(biz.openingHours).join('; '));
      }

      if (biz?.meta) {
        const rawMetaRows: Array<[string, string, boolean]> = [
          ['Tytuł (<title>)', biz.meta.title, false],
          ['Opis (meta description)', biz.meta.description, false],
          ['Canonical URL', biz.meta.canonical, true],
          [
            'Język / Generator',
            [biz.meta.language, biz.meta.generator].filter(Boolean).join(' · '),
            false,
          ],
          [
            'OpenGraph (site / title)',
            [biz.meta.ogSiteName, biz.meta.ogTitle].filter(Boolean).join(' — '),
            false,
          ],
          [
            'Twitter Card / Site',
            [biz.meta.twitterCard, biz.meta.twitterSite].filter(Boolean).join(' · '),
            false,
          ],
        ];
        const metaRows = rawMetaRows.filter((r) => Boolean(safeStr(r[1])));
        if (metaRows.length > 0) {
          drawSubHeading('Metadane strony (HTML / OpenGraph)', RECON_DESCRIPTIONS.metaTags);
          for (const [k, v, mono] of metaRows) {
            drawKeyValue(k, v, { mono });
          }
        }
      }

      const socials = safeArr(biz?.socialLinks, 40);
      if (socials.length > 0) {
        drawSubHeading(`Profile społecznościowe (${socials.length})`, RECON_DESCRIPTIONS.socialLinks);
        drawBulletList(
          socials.map((s) => `${safeStr(s.platform, 40)}: ${safeStr(s.url, 220)}`),
          true
        );
      }

      const feeds = safeArr(biz?.feeds, 15);
      if (feeds.length > 0) {
        drawSubHeading(`Kanały RSS / Atom (${feeds.length})`, RECON_DESCRIPTIONS.feeds);
        drawBulletList(
          feeds.map((f) => `${safeStr(f.title || f.type, 50)}: ${safeStr(f.url, 220)}`),
          true
        );
      }

      const schemas = safeArr(biz?.schemaEntities, 20);
      if (schemas.length > 0) {
        drawSubHeading(
          `Dane strukturalne Schema.org (${schemas.length})`,
          RECON_DESCRIPTIONS.schemaOrg
        );
        drawBulletList(
          schemas.map(
            (e) =>
              `[${safeStr(e.type, 40)}] ${safeStr(e.name, 90)}${e.url ? ` — ${safeStr(e.url, 140)}` : ''}`
          )
        );
      }
    }

    // =========================================================================
    // SECTION 2: PUBLIC REGISTRIES (VAT MF, KRS, VIES)
    // =========================================================================
    if (!mods || mods.registries) {
      drawSectionHeader(
        '02',
        'Publiczne rejestry firmowe (Biała Lista VAT MF, KRS, EU VIES)',
        RECON_DESCRIPTIONS.registriesSection
      );
      const reg = result.registries;
      const vatList = safeArr(reg?.vatList, 15);
      const krsList = safeArr(reg?.krsList, 15);
      const viesList = safeArr(reg?.viesList, 15);
      const regNotes = safeArr<string>(reg?.notes, 10);

      if (vatList.length === 0 && krsList.length === 0 && viesList.length === 0) {
        drawMutedNote(
          regNotes.length > 0
            ? regNotes.join(' ')
            : 'Brak danych zweryfikowanych w publicznych rejestrach firmowych.'
        );
      } else {
        if (vatList.length > 0) {
          drawSubHeading(
            `Biała Lista podatników VAT MF (${vatList.length})`,
            RECON_DESCRIPTIONS.vatWhitelist
          );
          for (const v of vatList) {
            drawKeyValue('Nazwa podmiotu', v.name);
            drawKeyValue('NIP', v.nip, {
              mono: true,
              badge: {
                text: safeStr(v.statusVat, 24) || 'VAT',
                tone: /czynny/i.test(v.statusVat || '') ? 'emerald' : 'amber',
              },
            });
            drawKeyValue(
              'REGON / KRS',
              `REGON: ${safeStr(v.regon, 20) || '—'}  |  KRS: ${safeStr(v.krs, 20) || '—'}`,
              { mono: true }
            );
            drawKeyValue('Adres siedziby', v.address);
            drawKeyValue(
              'Rejestracja / Rachunki',
              `Data: ${safeStr(v.registrationDate, 30) || '—'}  |  Rachunki bankowe: ${v.accountNumbersCount ?? 0}`
            );
            const vatReps = safeArr<string>(v.representatives, 12);
            if (vatReps.length > 0) {
              drawKeyValue('Reprezentanci / wspólnicy (MF)', vatReps.join(', '));
            }
          }
        }

        if (krsList.length > 0) {
          drawSubHeading(
            `Krajowy Rejestr Sądowy — KRS (${krsList.length})`,
            RECON_DESCRIPTIONS.krsRegistry
          );
          for (const k of krsList) {
            drawKeyValue(
              'Nazwa / Forma prawna',
              `${safeStr(k.name, 180)}${k.legalForm ? ` (${safeStr(k.legalForm, 80)})` : ''}`
            );
            drawKeyValue(
              'KRS / NIP / REGON',
              `KRS: ${safeStr(k.krs, 20)}  |  NIP: ${safeStr(k.nip, 20) || '—'}  |  REGON: ${safeStr(k.regon, 20) || '—'}`,
              { mono: true }
            );
            drawKeyValue('Adres', k.address);
            if (k.shareCapital) drawKeyValue('Kapitał zakładowy', k.shareCapital);
            if (k.mainPkd) drawKeyValue('Główne PKD', k.mainPkd);
            const reps = safeArr(k.representatives, 15);
            if (reps.length > 0) {
              drawKeyValue(
                'Reprezentacja / Zarząd',
                reps.map((r) => `${safeStr(r.name, 70)} (${safeStr(r.role, 50)})`).join('; ')
              );
            }
          }
        }

        if (viesList.length > 0) {
          drawSubHeading(`EU VIES (${viesList.length})`, RECON_DESCRIPTIONS.viesRegistry);
          for (const v of viesList) {
            drawKeyValue('VAT-EU', v.vatCode, {
              mono: true,
              badge: {
                text: v.valid ? 'AKTYWNY' : 'NIEAKTYWNY',
                tone: v.valid ? 'emerald' : 'red',
              },
            });
            if (v.name) drawKeyValue('Nazwa', v.name);
            if (v.address) drawKeyValue('Adres', v.address);
          }
        }

        if (regNotes.length > 0) {
          drawMutedNote(`Uwagi rejestrów: ${regNotes.join(' ')}`);
        }
      }
    }

    // =========================================================================
    // SECTION 3: PUBLIC FILES, WAYBACK & ECOSYSTEM
    // =========================================================================
    if (!mods || mods.publicFiles || mods.wayback || mods.ecosystem) {
      drawSectionHeader(
        '03',
        'Pliki publiczne, archiwum Wayback Machine i ekosystem',
        RECON_DESCRIPTIONS.publicFilesSection
      );

      if (!mods || mods.publicFiles) {
        const files = safeArr(result.publicFiles, 15);
        if (files.length > 0) {
          drawSubHeading('Standardowe pliki publiczne');
          for (const f of files) {
            const extra = f.sitemapUrlCount ? `${f.sitemapUrlCount} URL · ` : '';
            const hint = RECON_DESCRIPTIONS.publicFileHints[f.id]
              ? ` — ${RECON_DESCRIPTIONS.publicFileHints[f.id]}`
              : '';
            drawKeyValue(safeStr(f.name, 40), `${extra}${safeStr(f.summary, 140)}${hint}`, {
              badge: {
                text: f.found
                  ? `HTTP ${f.statusCode ?? 200}`
                  : f.statusCode
                    ? `BRAK (${f.statusCode})`
                    : 'BRAK',
                tone: f.found ? 'emerald' : 'neutral',
              },
            });
          }
        }
      }

      if (!mods || mods.wayback) {
        drawSubHeading('Historia witryny (Wayback Machine)', RECON_DESCRIPTIONS.waybackSection);
        const wb = result.wayback;
        if (wb?.available) {
          drawKeyValue('Najstarsza migawka', wb.firstSnapshotDate || '—', { mono: true });
          drawKeyValue('Najnowsza migawka', wb.latestSnapshotDate || '—', { mono: true });
          drawKeyValue('Kalendarz archiwum', wb.calendarUrl, { mono: true });
        } else {
          drawMutedNote(wb?.note || 'Brak dostępnych migawek w Internet Archive.');
        }
      }

      if (!mods || mods.ecosystem) {
        const eco = result.ecosystem;
        drawSubHeading(
          'Aplikacje mobilne, BIMI i zasoby zewnętrzne',
          `${RECON_DESCRIPTIONS.mobileAndBimi} ${RECON_DESCRIPTIONS.thirdPartyDomains}`
        );
        if (safeArr<string>(eco?.iosAppIds).length > 0) {
          drawKeyValue('Aplikacje iOS (.well-known)', eco.iosAppIds.join(', '), { mono: true });
        }
        if (safeArr<string>(eco?.androidPackages).length > 0) {
          drawKeyValue('Pakiety Android (.well-known)', eco.androidPackages.join(', '), {
            mono: true,
          });
        }
        drawKeyValue(
          'Rekord DNS BIMI',
          eco?.bimi?.found ? eco.bimi.record : 'Brak opublikowanego rekordu BIMI',
          {
            mono: Boolean(eco?.bimi?.found),
            badge: {
              text: eco?.bimi?.found ? 'OBECNY' : 'BRAK',
              tone: eco?.bimi?.found ? 'emerald' : 'neutral',
            },
          }
        );
        const tp = safeArr(eco?.thirdPartyDomains, 35);
        if (tp.length > 0) {
          drawKeyValue(
            `Domeny zewnętrzne (${tp.length})`,
            tp
              .slice(0, 24)
              .map((d) => `${safeStr(d.hostname, 60)} (${safeStr(d.category, 30)}, ×${d.count})`)
              .join('; ')
          );
        }
      }
    }

    // =========================================================================
    // SECTION 4: HTTP HEADERS, TECHNOLOGIES & COOKIES
    // =========================================================================
    if (!mods || mods.httpAndTech) {
      drawSectionHeader(
        '04',
        'Nagłówki HTTP, stos technologiczny i ciasteczka',
        RECON_DESCRIPTIONS.httpSection
      );
      const ht = result.httpAndTech;

      drawKeyValue('Kod odpowiedzi HTTP', ht?.statusCode ? String(ht.statusCode) : '—', {
        mono: true,
        badge: ht?.statusCode
          ? {
              text: `HTTP ${ht.statusCode}`,
              tone: ht.statusCode < 400 ? 'emerald' : 'amber',
            }
          : undefined,
      });

      const redirects = safeArr(ht?.redirectChain, 10);
      if (redirects.length > 0) {
        drawKeyValue(
          'Łańcuch przekierowań',
          redirects
            .map((r) => `[${r.status}] ${safeStr(r.from, 90)} -> ${safeStr(r.to, 90)}`)
            .join('  |  '),
          { mono: true }
        );
      }

      const srvHeaders = safeArr(ht?.serverHeaders, 20);
      if (srvHeaders.length > 0) {
        drawSubHeading('Nagłówki serwera i odpowiedzi', RECON_DESCRIPTIONS.serverHeaders);
        for (const h of srvHeaders) {
          drawKeyValue(safeStr(h.name, 50), safeStr(h.value, 220), { mono: true });
        }
      }

      const secList = safeArr(ht?.securityHeaders, 16);
      if (secList.length > 0) {
        drawSubHeading('Audyt nagłówków bezpieczeństwa', RECON_DESCRIPTIONS.securityHeaders);
        for (const h of secList) {
          drawKeyValue(
            safeStr(h.name, 50),
            h.present ? safeStr(h.value, 200) : safeStr(h.description, 150),
            {
              mono: h.present,
              badge: {
                text: h.present ? 'OBECNY' : 'BRAK',
                tone: h.present ? 'emerald' : 'amber',
              },
            }
          );
        }
      }

      const techs = safeArr(ht?.technologies, 35);
      if (techs.length > 0) {
        drawSubHeading(`Wykryte technologie (${techs.length})`, RECON_DESCRIPTIONS.technologies);
        drawBulletList(
          techs.map(
            (t) =>
              `${safeStr(t.name, 55)} [${safeStr(t.category, 35)}]${
                t.evidence ? ` — ${safeStr(t.evidence, 110)}` : ''
              }`
          )
        );
      }

      const cookies = safeArr(ht?.cookies, 25);
      if (cookies.length > 0) {
        drawSubHeading(`Ciasteczka Set-Cookie (${cookies.length})`, RECON_DESCRIPTIONS.cookies);
        drawBulletList(
          cookies.map((c) => {
            const flags = [
              c.httpOnly ? 'HttpOnly' : 'bez HttpOnly',
              c.secure ? 'Secure' : 'bez Secure',
              c.sameSite ? `SameSite=${safeStr(c.sameSite, 20)}` : 'brak SameSite',
            ].join(', ');
            return `${safeStr(c.name, 55)} (${flags})`;
          }),
          true
        );
      }
    }

    // =========================================================================
    // SECTION 5: DNS, RDAP/WHOIS, NETWORK IP/ASN & TLS
    // =========================================================================
    if (!mods || mods.dns || mods.rdapDomain || mods.network || mods.tls) {
      drawSectionHeader(
        '05',
        'Infrastruktura: DNS, RDAP/WHOIS, IP/ASN oraz SSL/TLS',
        RECON_DESCRIPTIONS.infraSection
      );

      if (!mods || mods.dns) {
        const d = result.dns;
        drawSubHeading(
          'Rekordy DNS i zabezpieczenia poczty',
          `${RECON_DESCRIPTIONS.dnsSection} ${RECON_DESCRIPTIONS.dnsSpfDmarc}`
        );
        drawKeyValue('Rekordy A (IPv4)', safeArr<string>(d?.a).join(', ') || 'Brak', {
          mono: true,
        });
        if (safeArr<string>(d?.aaaa).length > 0) {
          drawKeyValue('Rekordy AAAA (IPv6)', d.aaaa.join(', '), { mono: true });
        }
        if (safeArr<string>(d?.cname).length > 0) {
          drawKeyValue('CNAME', d.cname.join(', '), { mono: true });
        }
        const mxList = safeArr(d?.mx, 16);
        drawKeyValue(
          'Serwery poczty (MX)',
          mxList.length > 0
            ? mxList.map((m) => `${m.priority} ${safeStr(m.exchange, 90)}`).join('; ')
            : 'Brak',
          { mono: true }
        );
        if (d?.mailProviderHint) drawKeyValue('Rozpoznany dostawca poczty', d.mailProviderHint);
        drawKeyValue('Serwery nazw (NS)', safeArr<string>(d?.ns).join(', ') || 'Brak', {
          mono: true,
        });
        drawKeyValue('SPF', d?.spf || 'Brak rekordu SPF', {
          mono: true,
          badge: { text: d?.spf ? 'OBECNY' : 'BRAK', tone: d?.spf ? 'emerald' : 'amber' },
        });
        drawKeyValue(
          'DMARC',
          d?.dmarc?.record
            ? `${d.dmarc.record} (polityka: ${d.dmarc.policy || '—'})`
            : 'Brak rekordu DMARC',
          {
            mono: true,
            badge: {
              text: d?.dmarc?.record ? 'OBECNY' : 'BRAK',
              tone: d?.dmarc?.record ? 'emerald' : 'amber',
            },
          }
        );
        if (safeArr<string>(d?.caa).length > 0) {
          drawKeyValue('CAA', d.caa.join('; '), { mono: true });
        }
        if (safeArr<string>(d?.verificationTokens).length > 0) {
          drawKeyValue(
            'Tokeny weryfikacyjne TXT',
            d.verificationTokens.slice(0, 10).join('; '),
            { mono: true }
          );
        }
      }

      if (!mods || mods.rdapDomain) {
        const rd = result.rdapDomain;
        drawSubHeading('RDAP / WHOIS domeny', RECON_DESCRIPTIONS.rdapSection);
        if (rd?.available) {
          drawKeyValue('Domena', rd.domainName, { mono: true });
          drawKeyValue('Rejestrator', rd.registrar || '—');
          if (rd.organization) drawKeyValue('Abonent / Organizacja', rd.organization);
          drawKeyValue('Data rejestracji', formatDatePl(rd.createdAt));
          drawKeyValue('Ostatnia aktualizacja', formatDatePl(rd.updatedAt));
          drawKeyValue('Data wygaśnięcia', formatDatePl(rd.expiresAt));
          drawKeyValue(
            'DNSSEC',
            rd.dnssecSigned === true
              ? 'Domena podpisana DNSSEC'
              : rd.dnssecSigned === false
                ? 'Brak podpisu DNSSEC'
                : 'Nieznany',
            {
              badge:
                rd.dnssecSigned !== null
                  ? {
                      text: rd.dnssecSigned ? 'TAK' : 'NIE',
                      tone: rd.dnssecSigned ? 'emerald' : 'neutral',
                    }
                  : undefined,
            }
          );
          if (safeArr<string>(rd.statuses).length > 0) {
            drawKeyValue('Statusy domeny', rd.statuses.join(', '), { mono: true });
          }
        } else {
          drawMutedNote(rd?.note || 'Dane RDAP niedostępne dla tej domeny.');
        }
      }

      if (!mods || mods.network) {
        const net = result.network;
        drawSubHeading('Sieć IP, ASN i Reverse DNS (PTR)', RECON_DESCRIPTIONS.networkSection);
        drawKeyValue('Główny adres IP', net?.primaryIp || '—', { mono: true });
        if (net?.asn || net?.asnOrg) {
          drawKeyValue('ASN / Operator', [net.asn, net.asnOrg].filter(Boolean).join(' — '), {
            mono: true,
          });
        }
        if (net?.bgpPrefix || net?.cidr) {
          drawKeyValue(
            'Prefiks BGP / CIDR',
            [net.bgpPrefix, net.cidr].filter(Boolean).join(' · '),
            { mono: true }
          );
        }
        if (net?.country || net?.registry) {
          drawKeyValue('Kraj / Rejestr RIR', [net.country, net.registry].filter(Boolean).join(' · '));
        }
        if (safeArr<string>(net?.ptrRecords).length > 0) {
          drawKeyValue('Reverse DNS (PTR)', net.ptrRecords.join(', '), { mono: true });
        }
      }

      if (!mods || mods.tls) {
        const t = result.tls;
        drawSubHeading(
          'Certyfikat SSL/TLS',
          `${RECON_DESCRIPTIONS.tlsSection} ${RECON_DESCRIPTIONS.tlsSan}`
        );
        if (t?.available) {
          drawKeyValue(
            'Status ważności',
            t.isExpired
              ? 'Certyfikat wygasł'
              : t.daysRemaining !== null
                ? `Pozostało ${t.daysRemaining} dni`
                : 'Certyfikat poprawny',
            {
              badge: {
                text: t.isExpired ? 'WYGASŁ' : 'AKTYWNY',
                tone: t.isExpired ? 'red' : 'emerald',
              },
            }
          );
          drawKeyValue('Podmiot (CN / Org)', [t.subjectCn, t.subjectOrg].filter(Boolean).join(' · '), {
            mono: true,
          });
          drawKeyValue('Wystawca (Issuer)', [t.issuerCn, t.issuerOrg].filter(Boolean).join(' · '));
          drawKeyValue('Okres ważności', `${formatDatePl(t.validFrom)}  —  ${formatDatePl(t.validTo)}`);
          drawKeyValue('Protokół / Szyfr', [t.protocol, t.cipher].filter(Boolean).join(' · '), {
            mono: true,
          });
          if (t.fingerprint256) drawKeyValue('Odcisk SHA-256', t.fingerprint256, { mono: true });
          const sanList = safeArr<string>(t.san, 45);
          if (sanList.length > 0) {
            drawKeyValue(
              `Domeny SAN (${t.sanTotalCount || sanList.length})`,
              sanList.slice(0, 36).join(', ') +
                (t.sanTotalCount > 36 ? ` … (+${t.sanTotalCount - 36} więcej)` : ''),
              { mono: true }
            );
          }
        } else {
          drawMutedNote(t?.error || 'Brak dostępnego certyfikatu TLS.');
        }
      }
    }

    // =========================================================================
    // SECTION 6: SUBDOMAINS (CT) — CLEAN 3-COLUMN GRID
    // =========================================================================
    if (!mods || mods.ctSubdomains) {
      const ct = result.ctSubdomains;
      const subs = safeArr<string>(ct?.subdomains, 240);
      drawSectionHeader(
        '06',
        `Subdomeny z Certificate Transparency (${ct?.totalUniqueSubdomains ?? subs.length})`,
        RECON_DESCRIPTIONS.ctSubdomainsSection
      );
      if (ct?.available && subs.length > 0) {
        if (ct.earliestCertDate || ct.latestCertDate) {
          drawKeyValue(
            'Zakres certyfikatów',
            `${formatDatePl(ct.earliestCertDate)} — ${formatDatePl(ct.latestCertDate)} (łącznie certyfikatów: ${ct.totalCertificates ?? 0})`
          );
          cursorY += 4;
        }
        const displayed = subs.slice(0, 150);
        const cols = 3;
        const colW = (pageWidth - 16) / cols;
        for (let idx = 0; idx < displayed.length; idx += cols) {
          const rowSlice = displayed.slice(idx, idx + cols);
          const rowH = 14;
          ensureSpace(rowH);
          if ((idx / cols) % 2 === 1) {
            doc.rect(leftX, cursorY, pageWidth, rowH).fill(C.slate50);
          }
          rowSlice.forEach((sub, colIdx) => {
            drawTextAt(safeStr(sub, 42), leftX + 4 + colIdx * (colW + 4), cursorY + 3, {
              font: FONT_MONO,
              size: 7.3,
              color: C.slate700,
              width: colW - 4,
              ellipsis: true,
              height: 10,
            });
          });
          cursorY += rowH;
        }
        if (subs.length > displayed.length) {
          drawMutedNote(
            `Wyświetlono ${displayed.length} z ${subs.length} unikalnych subdomen (pełna lista dostępna w eksporcie JSON).`
          );
        }
      } else {
        drawMutedNote(ct?.note || 'Nie znaleziono subdomen w logach Certificate Transparency.');
      }
    }

    // =========================================================================
    // SECTION 7: EMAIL INTEL, GRAVATAR, OPENPGP & DKIM / MTA-STS / TLS-RPT
    // =========================================================================
    if (!mods || mods.emailIntel) {
      const ei = result.emailIntel;
      drawSectionHeader(
        '07',
        'Analiza e-maili, Gravatar, OpenPGP oraz DKIM / MTA-STS / TLS-RPT',
        RECON_DESCRIPTIONS.emailIntelSection
      );
      if (ei) {
        drawSubHeading('Wzorzec adresacji i wykryte e-maile', RECON_DESCRIPTIONS.emailPattern);
        const emailsList = safeArr(ei.emails, 50);
        drawKeyValue(
          'Wykryte adresy e-mail',
          emailsList.length > 0
            ? `${emailsList.length} unikalnych (${emailsList
                .slice(0, 12)
                .map((e) => safeStr(e.email, 60))
                .join(', ')}${emailsList.length > 12 ? ` … +${emailsList.length - 12}` : ''})`
            : 'Nie wykryto adresów e-mail na badanych stronach',
          { mono: emailsList.length > 0 }
        );
        drawKeyValue(
          'Wzorzec adresacji',
          ei.namingPattern
            ? `${safeStr(ei.namingPattern, 60)} (próba: ${ei.namingPatternSampleCount})`
            : 'Brak jednoznacznego wzorca imiennego',
          { mono: Boolean(ei.namingPattern) }
        );
        const relDoms = safeArr(ei.relatedDomains, 20);
        if (relDoms.length > 0) {
          drawKeyValue(
            'Powiązane domeny e-mail',
            relDoms
              .map(
                (d) =>
                  `${safeStr(d.domain, 50)} (×${d.count}${d.isFreeProvider ? ', darmowa' : ''})`
              )
              .join('; '),
            { mono: true }
          );
        }

        const gravs = safeArr(ei.gravatars, 10);
        if (gravs.length > 0) {
          drawSubHeading(`Profile publiczne Gravatar (${gravs.length})`, RECON_DESCRIPTIONS.gravatar);
          drawBulletList(
            gravs.map(
              (g) =>
                `${safeStr(g.displayName || g.email, 60)} <${safeStr(g.email, 60)}>${
                  g.about ? ` · ${safeStr(g.about, 80)}` : ''
                }`
            )
          );
        }

        const pgps = safeArr(ei.pgpKeys, 10);
        if (pgps.length > 0) {
          drawSubHeading(`Klucze publiczne OpenPGP (${pgps.length})`, RECON_DESCRIPTIONS.openPgp);
          drawBulletList(
            pgps.map(
              (k) =>
                `${safeStr(k.email, 60)} — ${safeStr(k.source, 30)} (${safeStr(k.keyUrl, 90)})`
            ),
            true
          );
        }

        drawSubHeading(
          'Rozszerzone zabezpieczenia poczty (DKIM / MTA-STS / TLS-RPT)',
          `${RECON_DESCRIPTIONS.dkim} ${RECON_DESCRIPTIONS.mtaSts}`
        );
        const dkims = safeArr(ei.dkimSelectors, 16);
        drawKeyValue(
          'Selektory DKIM',
          dkims.length > 0
            ? dkims
                .map((d) => `${safeStr(d.selector, 24)} (${safeStr(d.providerHint, 35)})`)
                .join(', ')
            : 'Brak odpowiedzi dla 16 popularnych selektorów',
          {
            mono: dkims.length > 0,
            badge: {
              text: dkims.length > 0 ? `WYKRYTO (${dkims.length})` : 'BRAK',
              tone: dkims.length > 0 ? 'emerald' : 'neutral',
            },
          }
        );
        drawKeyValue(
          'MTA-STS (RFC 8461)',
          ei.mtaSts?.dnsFound
            ? `Tryb: ${safeStr(ei.mtaSts.mode || 'aktywny', 24)}${
                ei.mtaSts.maxAge ? ` · max_age: ${safeStr(ei.mtaSts.maxAge, 16)} s` : ''
              }`
            : 'Brak rekordu _mta-sts',
          {
            mono: Boolean(ei.mtaSts?.dnsFound),
            badge: {
              text: ei.mtaSts?.dnsFound ? 'OBECNY' : 'BRAK',
              tone: ei.mtaSts?.dnsFound ? 'emerald' : 'amber',
            },
          }
        );
        drawKeyValue(
          'TLS-RPT (RFC 8460)',
          ei.tlsRpt?.found ? safeStr(ei.tlsRpt.rua || ei.tlsRpt.record, 180) : 'Brak rekordu _smtp._tls',
          {
            mono: Boolean(ei.tlsRpt?.found),
            badge: {
              text: ei.tlsRpt?.found ? 'OBECNY' : 'BRAK',
              tone: ei.tlsRpt?.found ? 'emerald' : 'amber',
            },
          }
        );
      } else {
        drawMutedNote('Brak danych modułu analizy e-maili.');
      }
    }

    // =========================================================================
    // SECTION 8: SAAS ECOSYSTEM (SPF/TXT), TRACKING IDS, SSO, LLMS & FAVICON
    // =========================================================================
    if (!mods || mods.saasAndTracking) {
      const st = result.saasAndTracking;
      drawSectionHeader(
        '08',
        'Ekosystem SaaS (SPF/TXT), ID analityczne, OpenID SSO i Favicon',
        RECON_DESCRIPTIONS.saasSection
      );
      if (st) {
        const saasList = safeArr(st.saasServices, 35);
        if (saasList.length > 0) {
          drawSubHeading(
            `Wykryte narzędzia SaaS z DNS TXT / SPF (${saasList.length})`,
            RECON_DESCRIPTIONS.saasServices
          );
          drawBulletList(
            saasList.map(
              (s) =>
                `${safeStr(s.name, 50)} [${safeStr(s.category, 32)} · ${safeStr(s.source, 16)}] — ${safeStr(s.evidence, 90)}`
            )
          );
        }
        const spfIncs = safeArr<string>(st.spfIncludes, 20);
        if (spfIncs.length > 0) {
          drawKeyValue(
            `Łańcuch SPF (zapytań: ${st.spfLookupCount}/10)`,
            spfIncs.join(', '),
            {
              mono: true,
              badge:
                st.spfLookupCount > 10
                  ? { text: 'LIMIT > 10', tone: 'red' }
                  : { text: 'OK', tone: 'emerald' },
            }
          );
        }

        const trIds = safeArr(st.trackingIds, 30);
        if (trIds.length > 0) {
          drawSubHeading(
            `Identyfikatory analityczne i reklamowe (${trIds.length})`,
            RECON_DESCRIPTIONS.trackingIds
          );
          drawBulletList(
            trIds.map((t) => `${safeStr(t.provider, 36)}: ${safeStr(t.id, 60)}`),
            true
          );
        }

        drawSubHeading(
          'OpenID Connect SSO, .well-known i odcisk Favicon',
          `${RECON_DESCRIPTIONS.openidAndWellKnown} ${RECON_DESCRIPTIONS.faviconHash}`
        );
        drawKeyValue(
          'OpenID Connect SSO',
          st.openidConfig?.found
            ? `${safeStr(st.openidConfig.providerHint || 'Wykryto', 40)}${
                st.openidConfig.issuer ? ` — ${safeStr(st.openidConfig.issuer, 120)}` : ''
              }`
            : 'Brak /.well-known/openid-configuration',
          {
            mono: Boolean(st.openidConfig?.found),
            badge: {
              text: st.openidConfig?.found ? 'OBECNY' : 'BRAK',
              tone: st.openidConfig?.found ? 'emerald' : 'neutral',
            },
          }
        );
        drawKeyValue(
          'llms.txt / GPC / change-password',
          `llms.txt: ${st.llmsTxt?.found ? `Tak (${st.llmsTxt.length} zn.)` : 'Nie'}  |  gpc.json: ${
            st.gpcFound ? 'Tak' : 'Nie'
          }  |  change-password: ${st.changePasswordFound ? 'Tak' : 'Nie'}`
        );
        if (st.favicon?.found) {
          drawKeyValue(
            'Favicon (Shodan mmh3)',
            st.favicon.mmh3 !== null ? `http.favicon.hash:${st.favicon.mmh3}` : '—',
            { mono: true }
          );
          if (st.favicon.sha256) {
            drawKeyValue('Favicon SHA-256', st.favicon.sha256, { mono: true });
          }
        }
      } else {
        drawMutedNote('Brak danych modułu SaaS i ID analitycznych.');
      }
    }

    // =========================================================================
    // SECTION 9: PUBLIC PDF DOCUMENT METADATA
    // =========================================================================
    if (!mods || mods.documentMeta) {
      const dm = result.documentMeta;
      const docs = safeArr(dm?.documents, 10);
      drawSectionHeader(
        '09',
        `Metadane publicznych dokumentów PDF (${docs.length})`,
        RECON_DESCRIPTIONS.documentMetaSection
      );
      if (docs.length === 0) {
        drawMutedNote(
          dm?.note || 'Na przeskanowanych stronach nie wykryto publicznych dokumentów PDF.'
        );
      } else {
        for (const d of docs) {
          const metaSummary = [
            d.author && `Autor: ${safeStr(d.author, 60)}`,
            d.creator && `Program: ${safeStr(d.creator, 60)}`,
            d.producer && `Generator: ${safeStr(d.producer, 60)}`,
            d.creationDate && `Data: ${safeStr(d.creationDate, 24)}`,
          ]
            .filter(Boolean)
            .join('  |  ');
          drawKeyValue(
            safeStr(d.fileName, 44),
            metaSummary || 'Dokument PDF bez jawnych metadanych autora/programu'
          );
        }
      }
    }

    // =========================================================================
    // SECTION 10: REPUTATION (DNSBL) & GLEIF LEI
    // =========================================================================
    if (!mods || mods.reputation) {
      const rp = result.reputation;
      drawSectionHeader(
        '10',
        'Reputacja (DNSBL) i międzynarodowy rejestr GLEIF (LEI)',
        RECON_DESCRIPTIONS.reputationSection
      );
      if (rp) {
        const dnsblList = safeArr(rp.dnsbl, 12);
        if (dnsblList.length > 0) {
          drawSubHeading('Listy blokad DNSBL (IP i domena)', RECON_DESCRIPTIONS.dnsbl);
          for (const entry of dnsblList) {
            drawKeyValue(
              safeStr(entry.list, 36),
              `${safeStr(entry.targetType, 12)}: ${safeStr(entry.target, 50)} — ${safeStr(entry.detail, 90)}`,
              {
                mono: true,
                badge: {
                  text:
                    entry.status === 'clean'
                      ? 'CZYSTY'
                      : entry.status === 'listed'
                        ? 'NA LIŚCIE'
                        : 'POMINIĘTO',
                  tone:
                    entry.status === 'clean'
                      ? 'emerald'
                      : entry.status === 'listed'
                        ? 'red'
                        : 'neutral',
                },
              }
            );
          }
        }

        const gleifList = safeArr(rp.gleifEntries, 5);
        drawSubHeading(`Rejestr GLEIF LEI (${gleifList.length})`, RECON_DESCRIPTIONS.gleifLei);
        if (gleifList.length === 0) {
          drawMutedNote('Nie znaleziono przypisanego kodu LEI w bazie GLEIF.');
        } else {
          for (const g of gleifList) {
            drawKeyValue('Podmiot (GLEIF)', g.legalName);
            drawKeyValue('Kod LEI', g.lei, {
              mono: true,
              badge: g.status
                ? {
                    text: safeStr(g.status, 18),
                    tone: /active/i.test(g.status) ? 'emerald' : 'neutral',
                  }
                : undefined,
            });
            drawKeyValue(
              'Jurysdykcja / Siedziba',
              [g.jurisdiction, g.city, g.country, g.nextRenewalDate && `Odnowienie: ${g.nextRenewalDate}`]
                .filter(Boolean)
                .join(' · ')
            );
          }
        }
      } else {
        drawMutedNote('Brak danych modułu reputacji i GLEIF.');
      }
    }

    // =========================================================================
    // SECTION 11: ACTIVE SUBDOMAINS (HTTP / IP / CNAME / TAKEOVER)
    // =========================================================================
    if (!mods || mods.activeSubdomains) {
      const asub = result.activeSubdomains;
      const entries = safeArr(asub?.entries, 40);
      drawSectionHeader(
        '11',
        `Aktywne sprawdzenie subdomen z crt.sh (${asub?.aliveCount ?? 0} / ${asub?.checkedCount ?? entries.length})`,
        RECON_DESCRIPTIONS.activeSubdomainsSection
      );
      if (asub && entries.length > 0) {
        drawKeyValue(
          'Podsumowanie sondowania',
          `Sprawdzono: ${asub.checkedCount}  |  Aktywne HTTP/HTTPS: ${asub.aliveCount}  |  Ostrzeżenia Takeover: ${asub.takeoverRiskCount}`,
          {
            badge:
              asub.takeoverRiskCount > 0
                ? { text: `TAKEOVER (${asub.takeoverRiskCount})`, tone: 'red' }
                : { text: `${asub.aliveCount} AKTYWNYCH`, tone: 'emerald' },
          }
        );

        const takeoverEntries = entries.filter((e) => e.potentialTakeover);
        if (takeoverEntries.length > 0) {
          drawSubHeading('Wykryte ryzyka przejęcia subdomeny (Subdomain Takeover)');
          for (const tk of takeoverEntries) {
            drawKeyValue(
              safeStr(tk.hostname, 55),
              `${safeStr(tk.takeoverHint || 'Dangling CNAME', 110)} — CNAME: ${safeStr(tk.cnameTarget || '—', 80)}`,
              {
                mono: true,
                badge: { text: 'RYZYKO', tone: 'red' },
              }
            );
          }
        }

        cursorY += 4;
        ensureSpace(34);
        const thH = 18;
        doc.rect(leftX, cursorY, pageWidth, thH).fill(C.slate100);
        drawTextAt('SUBDOMENA', leftX + 6, cursorY + 5, {
          font: FONT_SANS_BOLD,
          size: 7.1,
          color: C.slate500,
          width: 145,
        });
        drawTextAt('STATUS', leftX + 154, cursorY + 5, {
          font: FONT_SANS_BOLD,
          size: 7.1,
          color: C.slate500,
          width: 52,
        });
        drawTextAt('IP / CNAME', leftX + 208, cursorY + 5, {
          font: FONT_SANS_BOLD,
          size: 7.1,
          color: C.slate500,
          width: 138,
        });
        drawTextAt('TYTUŁ STRONY / ADRES', leftX + 350, cursorY + 5, {
          font: FONT_SANS_BOLD,
          size: 7.1,
          color: C.slate500,
          width: pageWidth - 354,
        });
        cursorY += thH;

        entries.slice(0, 30).forEach((entry, idx) => {
          const rowH = 17;
          ensureSpace(rowH);
          if (idx % 2 === 1) {
            doc.rect(leftX, cursorY, pageWidth, rowH).fill(C.slate50);
          }
          const statusLabel = entry.potentialTakeover
            ? 'TAKEOVER'
            : entry.alive && entry.httpStatus
              ? `HTTP ${entry.httpStatus}`
              : entry.ipAddresses.length > 0
                ? 'DNS OK'
                : 'BRAK';
          const statusColor = entry.potentialTakeover
            ? C.red
            : entry.alive
              ? C.emerald
              : C.slate500;
          const ipOrCname =
            entry.cnameTarget || entry.ipAddresses.slice(0, 2).join(', ') || '—';
          const titleOrServer =
            safeStr(entry.pageTitle, 64) || safeStr(entry.finalUrl, 52) || '—';

          drawTextAt(safeStr(entry.hostname, 34), leftX + 6, cursorY + 4, {
            font: FONT_MONO,
            size: 7.1,
            color: C.ink,
            width: 145,
            ellipsis: true,
            height: 11,
          });
          drawTextAt(statusLabel, leftX + 154, cursorY + 4, {
            font: FONT_SANS_BOLD,
            size: 7.0,
            color: statusColor,
            width: 52,
          });
          drawTextAt(safeStr(ipOrCname, 34), leftX + 208, cursorY + 4, {
            font: FONT_MONO,
            size: 7.0,
            color: C.slate700,
            width: 138,
            ellipsis: true,
            height: 11,
          });
          drawTextAt(titleOrServer, leftX + 350, cursorY + 4, {
            font: FONT_SANS,
            size: 7.2,
            color: C.slate700,
            width: pageWidth - 354,
            ellipsis: true,
            height: 11,
          });
          cursorY += rowH;
          doc
            .moveTo(leftX, cursorY)
            .lineTo(leftX + pageWidth, cursorY)
            .strokeColor('#eef2f6')
            .lineWidth(0.5)
            .stroke();
        });
      } else {
        drawMutedNote(
          asub?.note || 'Brak aktywnie sprawdzonych subdomen (upewnij się, że włączono crt.sh).'
        );
      }
    }

    // =========================================================================
    // SECTION 12: DPO / IOD & GDPR PRIVACY
    // =========================================================================
    if (!mods || mods.dpoAndPrivacy) {
      const dpo = result.dpoAndPrivacy;
      drawSectionHeader(
        '12',
        'Inspektor Ochrony Danych (IOD / DPO) i polityka RODO',
        RECON_DESCRIPTIONS.dpoPrivacySection
      );
      if (dpo && dpo.found) {
        if (safeArr<string>(dpo.dpoNames).length > 0) {
          drawKeyValue('Inspektor Ochrony Danych (IOD)', dpo.dpoNames.join('; '));
        }
        if (safeArr<string>(dpo.dpoEmails).length > 0) {
          drawKeyValue('E-maile IOD / RODO', dpo.dpoEmails.join(', '), {
            mono: true,
            badge: { text: 'IOD / RODO', tone: 'emerald' },
          });
        }
        if (safeArr<string>(dpo.dpoPhones).length > 0) {
          drawKeyValue('Telefony IOD', dpo.dpoPhones.join(', '), { mono: true });
        }
        if (safeArr<string>(dpo.controllerMentions).length > 0) {
          drawKeyValue(
            'Administrator Danych (ADO)',
            dpo.controllerMentions.slice(0, 3).join('  |  ')
          );
        }
        if (safeArr<string>(dpo.privacyUrls).length > 0) {
          drawKeyValue(
            'Strony polityki prywatności / RODO',
            dpo.privacyUrls.slice(0, 6).join(', '),
            { mono: true }
          );
        }
        const excerpts = safeArr<string>(dpo.excerpts, 4);
        if (excerpts.length > 0) {
          drawSubHeading('Wykryte fragmenty klauzul RODO / IOD');
          drawBulletList(excerpts);
        }
      } else {
        drawMutedNote(
          dpo?.note ||
            'Na sprawdzonych podstronach nie wykryto jawnych danych Inspektora Ochrony Danych (IOD).'
        );
      }
    }

    // =========================================================================
    // SECTION 13: GITHUB ORGANIZATIONS & PUBLIC REPOSITORIES
    // =========================================================================
    if (!mods || mods.githubIntel) {
      const gh = result.githubIntel;
      const profiles = safeArr(gh?.profiles, 6);
      drawSectionHeader(
        '13',
        `Powiązane organizacje i publiczne repozytoria GitHub (${profiles.length})`,
        RECON_DESCRIPTIONS.githubIntelSection
      );
      if (gh && profiles.length > 0) {
        for (const prof of profiles) {
          drawSubHeading(
            `${safeStr(prof.name || prof.login, 60)} (@${safeStr(prof.login, 40)} · ${safeStr(prof.type, 16)})`
          );
          drawKeyValue('Profil GitHub', prof.profileUrl, {
            mono: true,
            badge: { text: `${prof.publicRepos} REPO`, tone: 'emerald' },
          });
          if (prof.matchReason) {
            drawKeyValue('Sposób powiązania', prof.matchReason);
          }
          if (prof.bio) {
            drawKeyValue('Opis', prof.bio);
          }
          const statsLine = [
            `Repozytoria: ${prof.publicRepos}`,
            `Obserwujący: ${prof.followers}`,
            prof.location && `Lokalizacja: ${safeStr(prof.location, 50)}`,
            prof.website && `WWW: ${safeStr(prof.website, 90)}`,
            prof.email && `E-mail: ${safeStr(prof.email, 60)}`,
          ]
            .filter(Boolean)
            .join('  |  ');
          drawKeyValue('Szczegóły konta', statsLine);
          const langs = safeArr<string>(prof.languages, 10);
          if (langs.length > 0) {
            drawKeyValue('Główne języki kodu', langs.join(', '), { mono: true });
          }
          const repos = safeArr(prof.repos, 8);
          if (repos.length > 0) {
            drawBulletList(
              repos.map(
                (r) =>
                  `${safeStr(r.name, 45)} (${safeStr(r.language || '—', 20)}, ★ ${r.stars}, forki: ${r.forks})${
                    r.description ? ` — ${safeStr(r.description, 110)}` : ''
                  }`
              )
            );
          }
        }
      } else {
        drawMutedNote(
          gh?.note || 'Nie znaleziono publicznych profili ani repozytoriów GitHub powiązanych z domeną.'
        );
      }
    }

    // =========================================================================
    // SECTION 14: BANK ACCOUNTS (IBAN/NRB), BDO, E-COMMERCE & PUBLIC PROCUREMENT
    // =========================================================================
    if (!mods || mods.bankingAndLegal) {
      const bl = result.bankingAndLegal;
      const bankAccounts = safeArr(bl?.bankAccounts, 20);
      drawSectionHeader(
        '14',
        `Rachunki bankowe (IBAN), BDO, e-commerce i zamówienia (${bankAccounts.length} kont)`,
        RECON_DESCRIPTIONS.bankingAndLegalSection
      );
      if (bl) {
        if (bankAccounts.length > 0) {
          drawSubHeading('Wykryte rachunki bankowe (walidacja MOD-97 i Biała Lista VAT)');
          for (const acc of bankAccounts) {
            drawKeyValue(
              acc.bankName || `Konto ${safeStr(acc.country, 4)}`,
              `${acc.formatted}${acc.sourceUrl ? ` · ${safeStr(acc.sourceUrl, 70)}` : ''}`,
              {
                mono: true,
                badge: {
                  text: acc.matchedWhiteList
                    ? 'BIAŁA LISTA VAT'
                    : acc.validChecksum
                      ? 'MOD-97 OK'
                      : 'BŁĘDNA SUMA',
                  tone: acc.matchedWhiteList
                    ? 'emerald'
                    : acc.validChecksum
                      ? 'neutral'
                      : 'red',
                },
              }
            );
          }
        }
        const bdo = safeArr<string>(bl.bdoNumbers, 10);
        if (bdo.length > 0) {
          drawKeyValue('Numery rejestrowe BDO', bdo.join(', '), { mono: true });
        }
        const courts = safeArr<string>(bl.courtMentions, 5);
        if (courts.length > 0) {
          drawKeyValue('Sąd rejestrowy / Wydział KRS', courts.join(' | '));
        }
        const capitals = safeArr<string>(bl.shareCapital, 4);
        if (capitals.length > 0) {
          drawKeyValue('Kapitał zakładowy (z regulaminu)', capitals.join(' | '));
        }
        const licenses = safeArr<string>(bl.licenseMentions, 8);
        if (licenses.length > 0) {
          drawKeyValue('Licencje / Nadzór regulacyjny', licenses.join(', '));
        }
        const payments = safeArr(bl.paymentGateways, 15);
        if (payments.length > 0) {
          drawKeyValue(
            'Bramki płatności (e-commerce)',
            payments.map((p) => p.name).join(', ')
          );
        }
        const shipping = safeArr(bl.shippingProviders, 15);
        if (shipping.length > 0) {
          drawKeyValue(
            'Operatorzy dostawy / Kurierzy',
            shipping.map((s) => s.name).join(', ')
          );
        }
        const bip = safeArr<string>(bl.bipAndGrants?.bipUrls, 6);
        if (bip.length > 0) {
          drawKeyValue('Biuletyn Informacji Publicznej (BIP)', bip.join(', '), { mono: true });
        }
        const tenders = safeArr(bl.bipAndGrants?.procurementLinks, 10);
        if (tenders.length > 0) {
          drawKeyValue(
            'Przetargi / Zamówienia publiczne',
            tenders.map((t) => `${t.platform} (${safeStr(t.url, 60)})`).join(' | ')
          );
        }
        const grants = safeArr<string>(bl.bipAndGrants?.grantMentions, 6);
        if (grants.length > 0) {
          drawKeyValue('Dotacje i fundusze UE', grants.join(' | '));
        }
        if (
          bankAccounts.length === 0 &&
          bdo.length === 0 &&
          payments.length === 0 &&
          shipping.length === 0 &&
          bip.length === 0 &&
          tenders.length === 0 &&
          grants.length === 0
        ) {
          drawMutedNote(
            bl.note ||
              'Na sprawdzonych podstronach nie wykryto rachunków bankowych IBAN, BDO, bramek płatności ani wzmianek o dotacjach.'
          );
        }
      } else {
        drawMutedNote('Moduł rachunków bankowych, BDO i e-commerce nie zwrócił danych.');
      }
    }

    // =========================================================================
    // SECTION 15: MESSENGERS, BOOKING/HELPDESK & TEAM / LEADERSHIP
    // =========================================================================
    if (!mods || mods.commsAndTeam) {
      const ct = result.commsAndTeam;
      const messengers = safeArr(ct?.messengers, 20);
      const booking = safeArr(ct?.bookingAndSupport, 20);
      const team = safeArr(ct?.teamMembers, 30);
      drawSectionHeader(
        '15',
        `Komunikatory, systemy obsługi i zespół (${messengers.length} kanałów · ${team.length} osób)`,
        RECON_DESCRIPTIONS.commsAndTeamSection
      );
      if (ct && (messengers.length > 0 || booking.length > 0 || team.length > 0)) {
        if (messengers.length > 0) {
          drawSubHeading('Wykryte komunikatory');
          drawBulletList(
            messengers.map(
              (m) => `${safeStr(m.platform, 24)}: ${safeStr(m.handle, 50)} (${safeStr(m.url, 80)})`
            )
          );
        }
        if (booking.length > 0) {
          drawSubHeading('Systemy rezerwacji, helpdesk i live-chat');
          drawBulletList(
            booking.map(
              (b) =>
                `${safeStr(b.name, 28)} [${safeStr(b.category, 20)}]${
                  b.url ? ` — ${safeStr(b.url, 75)}` : ''
                }`
            )
          );
        }
        if (team.length > 0) {
          drawSubHeading('Kluczowe osoby, zarząd i zespół ze strony');
          drawBulletList(
            team.map((p) => {
              const meta = [
                p.role && safeStr(p.role, 50),
                p.email && safeStr(p.email, 50),
                p.phone && safeStr(p.phone, 24),
                p.linkedinUrl && safeStr(p.linkedinUrl, 60),
              ]
                .filter(Boolean)
                .join(' · ');
              return `${safeStr(p.name, 55)}${meta ? ` — ${meta}` : ''}`;
            })
          );
        }
      } else {
        drawMutedNote(
          ct?.note ||
            'Nie wykryto bezpośrednich linków do komunikatorów, systemów rezerwacji/helpdesk ani strukturalnych profili zespołu.'
        );
      }
    }

    // =========================================================================
    // SECTION 16: MAIL DELIVERABILITY GRADE & TLS PROTOCOL / HSTS PRELOAD AUDIT
    // =========================================================================
    if (!mods || mods.tlsAndMailAudit) {
      const tm = result.tlsAndMailAudit;
      const md = tm?.mailDeliverability;
      const ta = tm?.tlsAudit;
      drawSectionHeader(
        '16',
        `Audyt dostarczalności poczty (Ocena ${safeStr(md?.grade || '—', 4)}) i protokołów TLS`,
        RECON_DESCRIPTIONS.tlsAndMailAuditSection
      );
      if (tm && md && ta) {
        drawKeyValue(
          'Ocena dostarczalności poczty',
          `${md.score}/100 (Ocena ${md.grade}) · SPF lookups: ${md.spfLookupCount}/10${
            md.spfExceedsLimit ? ' (PRZEKROCZONO LIMIT RFC 7208!)' : ''
          }`,
          {
            badge: {
              text: `OCENA ${md.grade}`,
              tone: md.score >= 80 ? 'emerald' : md.score >= 55 ? 'amber' : 'red',
            },
          }
        );
        if (md.bimiSvg.found) {
          drawKeyValue(
            'Weryfikacja logo BIMI SVG',
            md.bimiSvg.svgValid
              ? `Poprawny plik SVG (${safeStr(md.bimiSvg.logoUrl, 80)})`
              : `Niepoprawny lub niedostępny plik SVG (${safeStr(md.bimiSvg.logoUrl, 70)})`,
            {
              badge: {
                text: md.bimiSvg.svgValid ? 'SVG OK' : 'BŁĄD BIMI',
                tone: md.bimiSvg.svgValid ? 'emerald' : 'amber',
              },
            }
          );
        }
        const protos = safeArr(ta.supportedProtocols, 6);
        const hasDeprecatedTls = protos.some((p) => p.supported && p.deprecated);
        const hasTls13 = protos.some((p) => p.version === 'TLSv1.3' && p.supported);
        if (protos.length > 0) {
          drawKeyValue(
            'Obsługiwane wersje TLS',
            protos
              .map(
                (p) =>
                  `${p.version}: ${p.supported ? (p.deprecated ? 'TAK (przestarzały!)' : 'TAK') : 'NIE'}`
              )
              .join('  |  '),
            {
              mono: true,
              badge: {
                text: hasDeprecatedTls ? 'SŁABY TLS' : hasTls13 ? 'TLS 1.3 OK' : 'TLS 1.2',
                tone: hasDeprecatedTls ? 'red' : 'emerald',
              },
            }
          );
        }
        drawKeyValue(
          'Klucz, łańcuch i protokoły HTTP',
          [
            ta.keyType && `Klucz: ${ta.keyType}`,
            ta.chainLength > 0 && `Łańcuch: ${ta.chainLength} cert.`,
            `HTTP/2: ${ta.http2Supported ? 'TAK' : 'NIE'}`,
            `HTTP/3: ${ta.http3Advertised ? 'TAK' : 'NIE'}`,
          ]
            .filter(Boolean)
            .join('  |  '),
          { mono: true }
        );
        drawKeyValue(
          'HSTS Preload (hstspreload.org)',
          ta.hstsPreload.checked ? ta.hstsPreload.status || 'unknown' : 'nie sprawdzono',
          {
            badge: {
              text:
                ta.hstsPreload.status === 'preloaded'
                  ? 'PRELOADED'
                  : safeStr(ta.hstsPreload.status || 'BRAK', 14).toUpperCase(),
              tone: ta.hstsPreload.status === 'preloaded' ? 'emerald' : 'neutral',
            },
          }
        );
        const recs = safeArr(md.recommendations, 8);
        if (recs.length > 0) {
          drawSubHeading('Rekomendacje poprawy konfiguracji poczty');
          drawBulletList(recs.map((r) => `${safeStr(r.title, 60)}: ${safeStr(r.detail, 140)}`));
        }
      } else {
        drawMutedNote('Moduł audytu dostarczalności poczty i TLS nie zwrócił danych.');
      }
    }

    // =========================================================================
    // SECTION 17: CLOUD BUCKETS, EXPOSED ENDPOINTS, CMS PLUGINS & JS VERSIONS
    // =========================================================================
    if (!mods || mods.cloudAndCms) {
      const cc = result.cloudAndCms;
      const cloudRes = safeArr(cc?.cloudResources, 20);
      const exposed = safeArr(cc?.exposedEndpoints, 20);
      const wpPlugins = safeArr(cc?.cmsProfile?.plugins, 25);
      const wpThemes = safeArr<string>(cc?.cmsProfile?.themes, 6);
      const jsLibs = safeArr(cc?.jsLibraries, 20);
      drawSectionHeader(
        '17',
        `Zasoby chmurowe, endpointy API, wtyczki CMS i biblioteki JS`,
        RECON_DESCRIPTIONS.cloudAndCmsSection
      );
      if (cc) {
        if (cc.cmsProfile?.cmsName) {
          drawKeyValue(
            'Rozpoznany CMS / Silnik',
            `${cc.cmsProfile.cmsName}${cc.cmsProfile.cmsVersion ? ` ${cc.cmsProfile.cmsVersion}` : ''}${
              wpThemes.length > 0 ? ` · Motywy: ${wpThemes.slice(0, 4).join(', ')}` : ''
            }`
          );
        }
        if (cloudRes.length > 0) {
          drawSubHeading(`Wykryte zasoby chmurowe (${cloudRes.length})`);
          drawBulletList(
            cloudRes.map(
              (r) => `${safeStr(r.provider, 24)}: ${safeStr(r.resource, 55)} (${safeStr(r.url, 80)})`
            )
          );
        }
        if (exposed.length > 0) {
          drawSubHeading(`Publiczne endpointy API i pliki .well-known (${exposed.length})`);
          drawBulletList(
            exposed.map(
              (ep) =>
                `${safeStr(ep.label, 40)} [HTTP ${ep.status ?? '?'} · ${safeStr(ep.category, 18)}]${
                  ep.detail ? ` — ${safeStr(ep.detail, 70)}` : ''
                }`
            )
          );
        }
        if (wpPlugins.length > 0) {
          drawSubHeading(`Wykryte wtyczki WordPress (${wpPlugins.length})`);
          drawBulletList(
            wpPlugins.map(
              (p) => `${safeStr(p.slug, 45)}${p.version ? ` v${safeStr(p.version, 20)}` : ''}`
            )
          );
        }
        if (jsLibs.length > 0) {
          drawSubHeading(`Biblioteki JavaScript i pasywne ostrzeżenia wersji (${jsLibs.length})`);
          drawBulletList(
            jsLibs.map(
              (lib) =>
                `${safeStr(lib.name, 30)} ${safeStr(lib.version, 20)}${
                  lib.outdatedWarning ? ` — UWAGA: ${safeStr(lib.outdatedWarning, 90)}` : ''
                }`
            )
          );
        }
        if (
          !cc.cmsProfile?.cmsName &&
          cloudRes.length === 0 &&
          exposed.length === 0 &&
          wpPlugins.length === 0 &&
          jsLibs.length === 0
        ) {
          drawMutedNote(
            cc.note ||
              'Nie wykryto publicznych zasobów chmurowych, otwartych specyfikacji API ani sygnatur wtyczek CMS.'
          );
        }
      } else {
        drawMutedNote('Moduł chmury, endpointów i CMS nie zwrócił danych.');
      }
    }

    // =========================================================================
    // SECTION 18: OFFICE METADATA (DOCX/XLSX/PPTX) & JPEG EXIF / GPS
    // =========================================================================
    if (!mods || mods.officeAndExif) {
      const oe = result.officeAndExif;
      const officeDocs = safeArr(oe?.officeDocs, 15);
      const exifImages = safeArr(oe?.exifImages, 15);
      drawSectionHeader(
        '18',
        `Metadane dokumentów Office (${officeDocs.length}) i zdjęć EXIF/GPS (${exifImages.length})`,
        RECON_DESCRIPTIONS.officeAndExifSection
      );
      if (oe && (officeDocs.length > 0 || exifImages.length > 0)) {
        if (officeDocs.length > 0) {
          drawSubHeading('Dokumenty DOCX / XLSX / PPTX');
          drawBulletList(
            officeDocs.map((d) => {
              const parts = [
                d.creator && `Autor: ${safeStr(d.creator, 40)}`,
                d.lastModifiedBy && `Ostatnio edytował: ${safeStr(d.lastModifiedBy, 40)}`,
                d.company && `Firma: ${safeStr(d.company, 40)}`,
                d.application && `Program: ${safeStr(d.application, 35)}`,
                d.modified && `Zmodyfikowano: ${safeStr(d.modified, 24)}`,
              ]
                .filter(Boolean)
                .join(' · ');
              return `[${safeStr(d.format, 6)}] ${safeStr(d.fileName, 50)}${
                parts ? ` — ${parts}` : ''
              }`;
            })
          );
        }
        if (exifImages.length > 0) {
          drawSubHeading('Zdjęcia JPEG z osadzonymi metadanymi EXIF / GPS');
          drawBulletList(
            exifImages.map((img) => {
              const parts = [
                (img.make || img.model) &&
                  `Aparat: ${safeStr([img.make, img.model].filter(Boolean).join(' '), 45)}`,
                img.software && `Program: ${safeStr(img.software, 40)}`,
                img.dateTimeOriginal && `Data: ${safeStr(img.dateTimeOriginal, 24)}`,
                img.hasGps &&
                  img.gpsLat !== undefined &&
                  img.gpsLon !== undefined &&
                  `UWAGA GPS: ${img.gpsLat.toFixed(5)}, ${img.gpsLon.toFixed(5)}`,
              ]
                .filter(Boolean)
                .join(' · ');
              return `${safeStr(img.fileName, 50)}${parts ? ` — ${parts}` : ''}`;
            })
          );
        }
      } else {
        drawMutedNote(
          oe?.note ||
            'Nie wykryto publicznych plików Office (DOCX/XLSX/PPTX) ani zdjęć JPEG z pozostawionymi metadanymi EXIF.'
        );
      }
    }

    // =========================================================================
    // SECTION 19: REVERSE OSINT (SHARED SAN, REVERSE IP & WAYBACK DIFF)
    // =========================================================================
    if (!mods || mods.reverseOsint) {
      const rv = result.reverseOsint;
      const sanShared = safeArr<string>(rv?.sanSharedDomains, 40);
      const revIp = safeArr<string>(rv?.reverseIp?.domains, 40);
      const wbDiff = safeArr(rv?.waybackTimeline, 6);
      drawSectionHeader(
        '19',
        `Powiązania Reverse OSINT i ewolucja historyczna (${sanShared.length} SAN · ${revIp.length} RevIP)`,
        RECON_DESCRIPTIONS.reverseOsintSection
      );
      if (rv && (sanShared.length > 0 || revIp.length > 0 || wbDiff.length > 0)) {
        if (sanShared.length > 0) {
          drawKeyValue(
            `Inne domeny w certyfikacie TLS SAN (${sanShared.length})`,
            sanShared.slice(0, 24).join(', '),
            { mono: true }
          );
        }
        if (revIp.length > 0) {
          drawKeyValue(
            `Sąsiednie domeny na IP ${safeStr(rv.reverseIp?.ip || '', 45)} (${rv.reverseIp?.totalCount || revIp.length})`,
            revIp.slice(0, 24).join(', '),
            { mono: true }
          );
        }
        if (wbDiff.length > 0) {
          drawSubHeading('Historyczne migawki Wayback Machine (ewolucja strony)');
          drawBulletList(
            wbDiff.map((s) => {
              const bits = [
                s.title && `Tytuł: „${safeStr(s.title, 55)}”`,
                s.cmsHint && `CMS: ${safeStr(s.cmsHint, 24)}`,
                safeArr<string>(s.nips, 3).length > 0 && `NIP: ${s.nips.join(', ')}`,
                safeArr<string>(s.phones, 3).length > 0 && `Tel: ${s.phones.slice(0, 2).join(', ')}`,
              ]
                .filter(Boolean)
                .join(' · ');
              return `${safeStr(s.dateFormatted, 14)}${bits ? ` — ${bits}` : ''}`;
            })
          );
        }
      } else {
        drawMutedNote(
          rv?.note ||
            'Nie wykryto współdzielonych domen w SAN/Reverse IP ani historycznych migawek HTML do porównania.'
        );
      }
    }

    // =========================================================================
    // SECTION 20: EXPOSURE & CLIENT-SIDE SECRET HYGIENE (REDACTED)
    // =========================================================================
    if (!mods || mods.exposureAndSecrets) {
      const exp = result.exposureAndSecrets;
      drawSectionHeader(
        '20',
        'Wystawione pliki wrażliwe i wycieki sekretów (zamaskowane)',
        RECON_DESCRIPTIONS.exposureAndSecretsSection
      );
      if (exp) {
        const exposed = safeArr(exp.exposedFiles, 20);
        const secrets = safeArr(exp.secretFindings, 20);
        const dirListings = safeArr(exp.directoryListings, 10);
        drawKeyValue(
          'Podsumowanie higieny',
          `Sprawdzono ścieżek: ${exp.pathsChecked}  |  Wystawione pliki: ${exposed.length}  |  Directory Listing: ${
            dirListings.length > 0 ? `TAK (${dirListings.length})` : 'NIE'
          }  |  Przeskanowano JS: ${exp.scriptsScanned}  |  Wykryte sekrety: ${secrets.length}`,
          {
            badge:
              exposed.length > 0 || dirListings.length > 0 || secrets.length > 0
                ? { text: 'WYMAGA POPRAWY', tone: 'red' }
                : { text: 'CZYSTO', tone: 'emerald' },
          }
        );

        if (exposed.length > 0) {
          drawSubHeading(`Wykryte wystawione pliki (${exposed.length})`);
          for (const f of exposed) {
            drawKeyValue(
              `${safeStr(f.path, 35)} (HTTP ${f.statusCode ?? '—'})`,
              `${safeStr(f.detail, 150)} — ${safeStr(f.recommendation, 150)}`,
              {
                mono: true,
                badge: {
                  text: f.severity.toUpperCase(),
                  tone: f.severity === 'critical' || f.severity === 'high' ? 'red' : 'amber',
                },
              }
            );
          }
        }

        if (dirListings.length > 0) {
          drawSubHeading(`Otwarte indeksy katalogów (${dirListings.length})`);
          drawBulletList(dirListings.map((d) => `${safeStr(d.url, 110)} (${safeStr(d.title, 50)})`));
        }

        if (secrets.length > 0) {
          drawSubHeading(`Wykryte wzorce sekretów / kluczy w kodzie (${secrets.length}, zamaskowane)`);
          for (const s of secrets) {
            drawKeyValue(
              safeStr(s.type, 42),
              `Podgląd: ${safeStr(s.maskedPreview, 42)}  |  Źródło: ${safeStr(s.sourceUrl, 90)}`,
              {
                mono: true,
                badge: {
                  text: s.severity.toUpperCase(),
                  tone: s.severity === 'critical' || s.severity === 'high' ? 'red' : 'amber',
                },
              }
            );
          }
        }

        if (exposed.length === 0 && secrets.length === 0 && dirListings.length === 0) {
          drawMutedNote(
            exp.note ||
              'Nie wykryto publicznie dostępnych plików konfiguracyjnych, otwartych indeksów katalogów ani jawnych sekretów w HTML/JS.'
          );
        }
      } else {
        drawMutedNote('Brak danych modułu audytu wystawionych plików i wycieków sekretów.');
      }
    }

    // =========================================================================
    // SECTION 21: EXTENDED DNS AUDIT (DOH PROPAGATION, SRV, DANE/TLSA, IPV6)
    // =========================================================================
    if (!mods || mods.extendedDns) {
      const edns = result.extendedDns;
      drawSectionHeader(
        '21',
        'Rozszerzony audyt DNS (propagacja DoH, SRV, DANE/TLSA, IPv6)',
        RECON_DESCRIPTIONS.extendedDnsSection
      );
      if (edns) {
        drawKeyValue(
          'Spójność propagacji (1.1.1.1 / 8.8.8.8 / 9.9.9.9)',
          edns.propagation.consistent
            ? 'Wszystkie 3 niezależne resolvery DoH zwracają spójne rekordy A, AAAA, MX i NS.'
            : `Wykryto rozbieżności między resolverami DoH (${edns.propagation.mismatchedTypes.join(', ') || 'trwająca propagacja lub GeoDNS'}).`,
          {
            badge: {
              text: edns.propagation.consistent ? 'SPÓJNY' : 'ROZBIEŻNOŚĆ',
              tone: edns.propagation.consistent ? 'emerald' : 'amber',
            },
          }
        );

        const resolverList = safeArr(edns.propagation.resolvers, 6);
        for (const r of resolverList) {
          drawKeyValue(
            `${safeStr(r.provider, 20)} (${r.resolver})`,
            r.ok
              ? `A: ${r.records.A.slice(0, 3).join(', ') || '—'}  |  AAAA: ${
                  r.records.AAAA.slice(0, 2).join(', ') || '—'
                }  |  MX: ${r.records.MX.slice(0, 2).join(', ') || '—'}  |  NS: ${
                  r.records.NS.slice(0, 2).join(', ') || '—'
                }`
              : safeStr(r.error, 120) || 'Błąd zapytania DoH',
            {
              mono: true,
              badge: {
                text: r.ok ? `${r.latencyMs} ms` : 'BŁĄD',
                tone: r.ok ? 'emerald' : 'amber',
              },
            }
          );
        }

        const hasAaaa = edns.ipv6.hasAaaaHost || edns.ipv6.hasAaaaApex;
        const aaaaList = edns.ipv6.aaaaHost.length > 0 ? edns.ipv6.aaaaHost : edns.ipv6.aaaaApex;
        drawKeyValue(
          'Gotowość IPv6',
          hasAaaa
            ? `AAAA: ${safeArr(aaaaList, 4).join(', ')}  |  HTTP/HTTPS po IPv6: ${
                edns.ipv6.httpOverIpv6Reachable
                  ? `OK (HTTP ${edns.ipv6.httpOverIpv6Status || 200})`
                  : safeStr(edns.ipv6.note, 90) || 'nieosiągalny'
              }`
            : 'Brak rekordów AAAA (domena dostępna wyłącznie przez IPv4).',
          {
            mono: true,
            badge: {
              text: edns.ipv6.httpOverIpv6Reachable
                ? 'IPv6 OK'
                : hasAaaa
                  ? 'TYLKO AAAA'
                  : 'BRAK IPv6',
              tone: edns.ipv6.httpOverIpv6Reachable ? 'emerald' : 'neutral',
            },
          }
        );

        const tlsaList = safeArr(edns.tlsaRecords, 6);
        if (tlsaList.length > 0) {
          drawSubHeading('Rekordy DANE / TLSA');
          for (const t of tlsaList) {
            const hasRec = t.records.length > 0;
            drawKeyValue(
              `${safeStr(t.protocol, 24)} (${safeStr(t.host, 48)})`,
              hasRec ? safeArr(t.records, 2).join(' ; ') : 'Brak rekordu TLSA',
              {
                mono: true,
                badge: { text: hasRec ? 'TLSA OK' : 'BRAK', tone: hasRec ? 'emerald' : 'neutral' },
              }
            );
          }
        }

        const srvList = safeArr(edns.srvRecords, 12);
        if (srvList.length > 0) {
          drawSubHeading(`Wykryte rekordy usługowe SRV (${srvList.length})`);
          drawBulletList(
            srvList.map(
              (s) =>
                `${safeStr(s.service, 36)} → ${safeStr(s.target, 55)}:${s.port} (prio ${s.priority}, waga ${s.weight})`
            )
          );
        }
      } else {
        drawMutedNote('Brak danych rozszerzonego audytu DNS.');
      }
    }

    // =========================================================================
    // SECTION 22: LINKS, MIXED CONTENT, TTFB & SEO HYGIENE
    // =========================================================================
    if (!mods || mods.linksAndHygiene) {
      const lh = result.linksAndHygiene;
      const hygieneScore = lh?.seoAndA11y?.hygieneScore ?? 0;
      drawSectionHeader(
        '22',
        `Audyt linków (404), Mixed Content, TTFB i SEO${lh ? ` (${hygieneScore}/100)` : ''}`,
        RECON_DESCRIPTIONS.linksAndHygieneSection
      );
      if (lh) {
        const broken = safeArr(lh.brokenLinks, 20);
        const mixed = safeArr(lh.mixedContent, 20);
        const chains = safeArr(lh.redirectChains, 12);
        drawKeyValue(
          'Wydajność i ocena higieny',
          `Ocena: ${hygieneScore}/100  |  TTFB: ${lh.ttfbMs !== null ? `${lh.ttfbMs} ms` : '—'}  |  Rozmiar HTML: ${
            lh.homepageBytes && lh.homepageBytes > 0 ? `${Math.round(lh.homepageBytes / 1024)} KB` : '—'
          }  |  Sprawdzonych linków: ${lh.linksChecked}  |  Uszkodzone (4xx/5xx): ${broken.length}  |  Mixed Content: ${mixed.length}`,
          {
            badge: {
              text: `${hygieneScore}/100`,
              tone: hygieneScore >= 80 ? 'emerald' : hygieneScore >= 60 ? 'amber' : 'red',
            },
          }
        );

        drawKeyValue(
          'Podstawy SEO i dostępności',
          `Title: ${lh.seoAndA11y.titleLength} zn.  |  Description: ${lh.seoAndA11y.descriptionLength} zn.  |  H1: ${
            lh.seoAndA11y.h1Count
          }  |  lang: ${lh.seoAndA11y.langValue || (lh.seoAndA11y.hasLangAttr ? 'obecny' : 'brak')}  |  Canonical: ${
            lh.seoAndA11y.hasCanonical ? 'TAK' : 'NIE'
          }  |  Viewport: ${lh.seoAndA11y.hasViewport ? 'TAK' : 'NIE'}  |  Obrazy bez alt: ${
            lh.seoAndA11y.imagesMissingAlt
          }/${lh.seoAndA11y.imagesTotal}`
        );

        if (broken.length > 0) {
          drawSubHeading(`Uszkodzone linki — błędy 4xx / 5xx (${broken.length})`);
          drawBulletList(
            broken.map(
              (b) =>
                `HTTP ${b.statusCode ?? 'ERR'} (${b.isExternal ? 'zew.' : 'wew.'}) — ${safeStr(b.url, 110)}${
                  b.reason ? ` · ${safeStr(b.reason, 60)}` : ''
                }`
            )
          );
        }

        if (mixed.length > 0) {
          drawSubHeading(`Mixed Content — zasoby HTTP na stronie HTTPS (${mixed.length})`);
          drawBulletList(
            mixed.map(
              (m) =>
                `[${m.type === 'active' ? 'AKTYWNY' : 'PASYWNY'} · ${m.tag}] ${safeStr(m.resourceUrl, 110)}`
            )
          );
        }

        if (chains.length > 0) {
          drawSubHeading(`Łańcuchy przekierowań (${chains.length})`);
          drawBulletList(
            chains.map(
              (c) =>
                `${c.hops} skoków${c.isLoop ? ' (PĘTLA!)' : ''}: ${safeStr(c.url, 60)} → ${safeStr(c.finalUrl, 60)}`
            )
          );
        }
      } else {
        drawMutedNote('Brak danych modułu audytu linków, Mixed Content i SEO.');
      }
    }

    // =========================================================================
    // SECTION 23: COMBINED SCANNER E-MAIL CONTACTS (OPTIONAL)
    // =========================================================================
    if (attachedContacts.length > 0) {
      drawSectionHeader(
        '23',
        `Połączony wykaz kontaktów e-mail ze Skanera (${attachedContacts.length})`,
        RECON_DESCRIPTIONS.combinedContactsSection
      );

      const peopleCount = attachedContacts.filter((c) => c.category === 'person').length;
      const deptCount = attachedContacts.filter((c) => c.category === 'department').length;
      const verifiedValid = attachedContacts.filter(
        (c) => c.verification?.status === 'valid'
      ).length;
      const verifiedRisky = attachedContacts.filter(
        (c) => c.verification?.status === 'risky'
      ).length;
      const verifiedInvalid = attachedContacts.filter(
        (c) => c.verification?.status === 'invalid'
      ).length;
      const hasAnyVerification = verifiedValid + verifiedRisky + verifiedInvalid > 0;

      drawKeyValue(
        'Struktura wykazu kontaktów',
        `Łącznie: ${attachedContacts.length}  |  Osoby: ${peopleCount}  |  Działy: ${deptCount}  |  Ogólne: ${
          attachedContacts.length - peopleCount - deptCount
        }`
      );
      if (hasAnyVerification) {
        drawKeyValue(
          'Weryfikacja jakości MX (bez wysyłki)',
          `Poprawne (MX OK): ${verifiedValid}  |  Ostrzeżenia: ${verifiedRisky}  |  Błędne / brak MX: ${verifiedInvalid}`,
          {
            badge: {
              text: `${verifiedValid}/${attachedContacts.length} MX OK`,
              tone: verifiedInvalid > 0 ? 'amber' : 'emerald',
            },
          }
        );
      }

      cursorY += 4;
      ensureSpace(34);
      const thH = 18;
      doc.rect(leftX, cursorY, pageWidth, thH).fill(C.slate100);
      drawTextAt('ADRES E-MAIL', leftX + 6, cursorY + 5, {
        font: FONT_SANS_BOLD,
        size: 7.0,
        color: C.slate500,
        width: 150,
      });
      drawTextAt('ADRESAT / STANOWISKO', leftX + 160, cursorY + 5, {
        font: FONT_SANS_BOLD,
        size: 7.0,
        color: C.slate500,
        width: 132,
      });
      drawTextAt('TYP', leftX + 296, cursorY + 5, {
        font: FONT_SANS_BOLD,
        size: 7.0,
        color: C.slate500,
        width: 52,
      });
      drawTextAt('JAKOŚĆ MX', leftX + 350, cursorY + 5, {
        font: FONT_SANS_BOLD,
        size: 7.0,
        color: C.slate500,
        width: 72,
      });
      drawTextAt('ŹRÓDŁO', leftX + 426, cursorY + 5, {
        font: FONT_SANS_BOLD,
        size: 7.0,
        color: C.slate500,
        width: pageWidth - 430,
      });
      cursorY += thH;

      const shownContacts = attachedContacts.slice(0, 150);
      shownContacts.forEach((contact, idx) => {
        const rowH = 17;
        ensureSpace(rowH);
        if (idx % 2 === 1) {
          doc.rect(leftX, cursorY, pageWidth, rowH).fill(C.slate50);
        }

        const recipientText = [safeStr(contact.recipientName, 40), safeStr(contact.role, 35)]
          .filter(Boolean)
          .join(' · ');
        const mxLabel = contact.verification
          ? `${labelVerificationStatus(contact.verification.status)} (${contact.verification.score})`
          : '—';
        const mxColor =
          contact.verification?.status === 'valid'
            ? C.emerald
            : contact.verification?.status === 'invalid'
              ? C.red
              : contact.verification?.status === 'risky'
                ? C.amberText
                : C.slate500;
        const srcText = safeStr(contact.sourcePageTitle || contact.sourceUrl, 40) || '—';

        drawTextAt(safeStr(contact.email, 40), leftX + 6, cursorY + 4, {
          font: FONT_MONO,
          size: 7.1,
          color: C.ink,
          width: 150,
          ellipsis: true,
          height: 11,
        });
        drawTextAt(recipientText || '—', leftX + 160, cursorY + 4, {
          font: FONT_SANS,
          size: 7.2,
          color: C.slate800,
          width: 132,
          ellipsis: true,
          height: 11,
        });
        drawTextAt(labelCategory(contact.category), leftX + 296, cursorY + 4, {
          font: FONT_SANS,
          size: 7.0,
          color: C.slate700,
          width: 52,
          ellipsis: true,
          height: 11,
        });
        drawTextAt(mxLabel, leftX + 350, cursorY + 4, {
          font: FONT_SANS_BOLD,
          size: 6.8,
          color: mxColor,
          width: 72,
          ellipsis: true,
          height: 11,
        });
        drawTextAt(srcText, leftX + 426, cursorY + 4, {
          font: FONT_SANS,
          size: 7.0,
          color: C.slate500,
          width: pageWidth - 430,
          ellipsis: true,
          height: 11,
        });
        cursorY += rowH;
        doc
          .moveTo(leftX, cursorY)
          .lineTo(leftX + pageWidth, cursorY)
          .strokeColor('#eef2f6')
          .lineWidth(0.5)
          .stroke();
      });

      if (attachedContacts.length > shownContacts.length) {
        drawMutedNote(
          `Wyświetlono ${shownContacts.length} z ${attachedContacts.length} znalezionych adresów e-mail (pełna lista dostępna w eksporcie Excel .xlsx / CSV / JSON).`
        );
      }
    }

    // =========================================================================
    // SECTION 24: SCANNED SUBPAGES — CLEAN COMPACT TABLE
    // =========================================================================
    const scannedPages = safeArr(result.pagesScanned, 120);
    if (scannedPages.length > 0) {
      drawSectionHeader(
        attachedContacts.length > 0 ? '24' : '23',
        `Przeskanowane strony (${scannedPages.length})`,
        RECON_DESCRIPTIONS.scannedPagesSection
      );
      if (result.diagnostics) {
        const dg = result.diagnostics;
        const diagParts = [
          dg.robotsChecked ? `robots.txt: ${dg.robotsFound ? 'respektowany' : 'brak'}` : null,
          dg.robotsBlockedCount > 0 ? `pominięte przez robots: ${dg.robotsBlockedCount}` : null,
          dg.retriesPerformed > 0 ? `ponowienia 429/503: ${dg.retriesPerformed}` : null,
          dg.circuitBreakerTripped ? 'Circuit Breaker aktywowany' : null,
        ].filter(Boolean);
        if (diagParts.length > 0) {
          drawMutedNote(`Diagnostyka crawlera: ${diagParts.join(' · ')}`);
        }
      }

      // Table header
      ensureSpace(34);
      const thH = 18;
      doc.rect(leftX, cursorY, pageWidth, thH).fill(C.slate100);
      drawTextAt('STATUS', leftX + 6, cursorY + 5, {
        font: FONT_SANS_BOLD,
        size: 7.2,
        color: C.slate500,
        width: 44,
      });
      drawTextAt('ADRES URL', leftX + 54, cursorY + 5, {
        font: FONT_SANS_BOLD,
        size: 7.2,
        color: C.slate500,
        width: pageWidth - 118,
      });
      drawTextAt('NOWE DANE', leftX + pageWidth - 62, cursorY + 5, {
        font: FONT_SANS_BOLD,
        size: 7.2,
        color: C.slate500,
        width: 56,
        align: 'right',
      });
      cursorY += thH;

      const shownPages = scannedPages.slice(0, 80);
      shownPages.forEach((p, idx) => {
        const urlStr = safeStr(p.url, 115);
        const rowH = 16;
        ensureSpace(rowH);
        if (idx % 2 === 1) {
          doc.rect(leftX, cursorY, pageWidth, rowH).fill(C.slate50);
        }
        drawTextAt(p.status === 'ok' ? 'OK' : 'BŁĄD', leftX + 6, cursorY + 4, {
          font: FONT_SANS_BOLD,
          size: 7.3,
          color: p.status === 'ok' ? C.emerald : C.amberText,
          width: 44,
        });
        drawTextAt(urlStr, leftX + 54, cursorY + 4, {
          font: FONT_MONO,
          size: 7.3,
          color: C.slate700,
          width: pageWidth - 118,
          ellipsis: true,
          height: 11,
        });
        drawTextAt(p.emailsFound > 0 ? `+${p.emailsFound}` : '0', leftX + pageWidth - 62, cursorY + 4, {
          font: FONT_MONO,
          size: 7.3,
          color: C.slate700,
          width: 56,
          align: 'right',
        });
        cursorY += rowH;
        doc
          .moveTo(leftX, cursorY)
          .lineTo(leftX + pageWidth, cursorY)
          .strokeColor('#eef2f6')
          .lineWidth(0.5)
          .stroke();
      });

      if (scannedPages.length > shownPages.length) {
        drawMutedNote(
          `Wyświetlono ${shownPages.length} z ${scannedPages.length} przeskanowanych stron.`
        );
      }
    }

    // =========================================================================
    // PAGE FOOTERS — ZERO-OVERFLOW SAFE (NEVER SPAWNS BLANK PAGES!)
    // =========================================================================
    const range = doc.bufferedPageRange();
    const totalPages = range.count;
    for (let i = range.start; i < range.start + totalPages; i += 1) {
      doc.switchToPage(i);
      const prevBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;

      const footerY = doc.page.height - 28;
      doc
        .moveTo(leftX, footerY - 6)
        .lineTo(leftX + pageWidth, footerY - 6)
        .strokeColor(C.slate200)
        .lineWidth(0.6)
        .stroke();

      doc
        .font(FONT_SANS)
        .fontSize(7.2)
        .fillColor(C.slate500)
        .text(
          `Raport audytowy v${APP_VERSION} · ${hostname} · Wyłącznie do celów edukacyjnych i własnych zasobów`,
          leftX,
          footerY,
          {
            width: pageWidth * 0.76,
            lineBreak: false,
          }
        );

      doc
        .font(FONT_MONO)
        .fontSize(7.2)
        .fillColor(C.slate500)
        .text(`Strona ${i + 1} z ${totalPages}`, leftX + pageWidth * 0.76, footerY, {
          width: pageWidth * 0.24,
          align: 'right',
          lineBreak: false,
        });

      doc.page.margins.bottom = prevBottom;
    }

    doc.end();
  });
}
