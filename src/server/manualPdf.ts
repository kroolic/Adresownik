import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import type { ReconConfig } from '../types.ts';
import {
  CRAWLER_OPTION_HELP,
  RECON_MODULE_HELP,
  RECON_TOGGLE_HELP,
  SCANNER_OPTION_HELP,
  type OptionHelpEntry,
} from '../utils/optionHelp.ts';
import { APP_VERSION, APP_VERSION_HISTORY } from '../version.ts';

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

function pickExistingPath(candidates: string[]): string | null {
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // ignore missing path
    }
  }
  return null;
}

const RECON_MODULE_ORDER: Array<keyof ReconConfig> = [
  'securityScorecard',
  'exposureAndSecrets',
  'extendedDns',
  'linksAndHygiene',
  'screenshot',
  'business',
  'registries',
  'bankingAndLegal',
  'commsAndTeam',
  'dpoAndPrivacy',
  'emailIntel',
  'tlsAndMailAudit',
  'saasAndTracking',
  'cloudAndCms',
  'documentMeta',
  'officeAndExif',
  'reputation',
  'githubIntel',
  'reverseOsint',
  'publicFiles',
  'httpAndTech',
  'dns',
  'tls',
  'rdapDomain',
  'network',
  'ctSubdomains',
  'activeSubdomains',
  'wayback',
  'ecosystem',
];

const CRAWLER_ORDER = [
  'robots',
  'ratelimit',
  'backoff',
  'breaker',
  'api',
  'ua',
  'compression',
  'cookies',
  'redirects',
  'normalize',
  'timeouts',
] as const;

export function drawAdresownikLogo(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  size: number
): void {
  const s = size / 40;
  doc.save();

  // Blue rounded square background
  doc.roundedRect(x, y, size, size, 9 * s).fill('#1d4ed8');
  // Subtle accent highlight arc in upper right corner
  doc
    .save()
    .roundedRect(x, y, size, size, 9 * s)
    .clip()
    .circle(x + size * 0.92, y + size * 0.12, size * 0.52)
    .fillOpacity(0.28)
    .fill('#38bdf8')
    .restore();

  // Outer soft radar ring
  doc
    .lineWidth(1.5 * s)
    .strokeOpacity(0.32)
    .strokeColor('#ffffff')
    .circle(x + 20 * s, y + 20 * s, 12.2 * s)
    .stroke();

  // Inner radar ring / address node
  doc
    .lineWidth(2.3 * s)
    .strokeOpacity(1)
    .strokeColor('#ffffff')
    .circle(x + 19.2 * s, y + 20.4 * s, 6.2 * s)
    .stroke();

  // Center pulse dot
  doc
    .fillOpacity(1)
    .fillColor('#ffffff')
    .circle(x + 19.2 * s, y + 20.4 * s, 2.5 * s)
    .fill();

  // Radar diagonal sweep line + upper-right node
  doc
    .lineWidth(2 * s)
    .lineCap('round')
    .strokeColor('#bae6fd')
    .moveTo(x + 23.6 * s, y + 16 * s)
    .lineTo(x + 28.5 * s, y + 11.2 * s)
    .stroke();

  doc
    .fillColor('#7dd3fc')
    .circle(x + 29.5 * s, y + 10.5 * s, 2.3 * s)
    .fill();

  doc.restore();
}

export async function generateManualPdfBuffer(): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const MARGIN_TOP = 44;
    const MARGIN_BOTTOM = 46;
    const MARGIN_X = 42;

    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      bufferPages: true,
      autoFirstPage: true,
      info: {
        Title: `Adresownik v${APP_VERSION} — Pełna instrukcja obsługi`,
        Author: 'Educational OSINT Tool',
        Subject: 'Instrukcja obsługi aplikacji edukacyjnej: Skaner e-mail, Crawler i Rekonesans OSINT',
        CreationDate: new Date(),
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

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
      slate600: '#475569',
      slate500: '#64748b',
      slate400: '#94a3b8',
      slate200: '#e2e8f0',
      slate100: '#f1f5f9',
      slate50: '#f8fafc',
      blue: '#1d4ed8',
      blueDark: '#1e3a8a',
      blueSoft: '#eff6ff',
      blueBorder: '#bfdbfe',
      emerald: '#047857',
      emeraldBg: '#ecfdf5',
      amberBg: '#fffbeb',
      amberBorder: '#fcd34d',
      amberText: '#92400e',
      white: '#ffffff',
    };

    const pageWidth = doc.page.width - MARGIN_X * 2;
    const leftX = MARGIN_X;
    const maxContentY = doc.page.height - MARGIN_BOTTOM - 8;

    let cursorY = MARGIN_TOP;

    const addNewPage = () => {
      doc.addPage({
        size: 'A4',
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
      });
      cursorY = MARGIN_TOP + 6;
    };

    const ensureSpace = (neededHeight: number) => {
      if (cursorY + neededHeight > maxContentY) {
        addNewPage();
      }
    };

    const measureText = (
      text: string,
      font: string,
      size: number,
      width: number,
      lineGap = 2.2
    ): number => {
      doc.font(font).fontSize(size);
      return doc.heightOfString(text, { width, lineGap });
    };

    const drawChapterHeader = (chapterNum: string, title: string, subtitle?: string) => {
      const subH = subtitle ? measureText(subtitle, FONT_SANS, 8.6, pageWidth - 36, 2) + 4 : 0;
      const needed = 34 + subH + 34; // keep header with at least one following block
      ensureSpace(needed);

      if (cursorY > MARGIN_TOP + 18) {
        cursorY += 10;
      }

      // Blue numbered pill + chapter title
      doc.roundedRect(leftX, cursorY, 26, 20, 4).fill(C.blue);
      doc
        .font(FONT_MONO_BOLD)
        .fontSize(9.5)
        .fillColor(C.white)
        .text(chapterNum, leftX, cursorY + 5, { width: 26, align: 'center', lineBreak: false });

      doc
        .font(FONT_SANS_BOLD)
        .fontSize(13)
        .fillColor(C.ink)
        .text(title, leftX + 34, cursorY + 2.5, { width: pageWidth - 34 });

      cursorY += 24;

      if (subtitle) {
        const actualSubH = measureText(subtitle, FONT_SANS, 8.6, pageWidth - 34, 2);
        doc
          .font(FONT_SANS)
          .fontSize(8.6)
          .fillColor(C.slate500)
          .text(subtitle, leftX + 34, cursorY, { width: pageWidth - 34, lineGap: 2 });
        cursorY += actualSubH + 4;
      }

      doc
        .moveTo(leftX, cursorY)
        .lineTo(leftX + pageWidth, cursorY)
        .lineWidth(1)
        .strokeColor(C.slate200)
        .stroke();

      cursorY += 10;
    };

    const drawSubHeading = (title: string) => {
      ensureSpace(32);
      cursorY += 4;
      doc
        .font(FONT_SANS_BOLD)
        .fontSize(10.2)
        .fillColor(C.blueDark)
        .text(title, leftX, cursorY, { width: pageWidth });
      cursorY += measureText(title, FONT_SANS_BOLD, 10.2, pageWidth, 1.5) + 5;
    };

    const drawParagraph = (text: string, muted = false) => {
      const h = measureText(text, FONT_SANS, 9, pageWidth, 2.5);
      ensureSpace(h + 8);
      doc
        .font(FONT_SANS)
        .fontSize(9)
        .fillColor(muted ? C.slate600 : C.slate700)
        .text(text, leftX, cursorY, { width: pageWidth, lineGap: 2.5 });
      cursorY += h + 7;
    };

    const drawBulletList = (items: Array<{ lead: string; body: string }>) => {
      for (const item of items) {
        const text = `${item.lead}: ${item.body}`;
        const h = measureText(text, FONT_SANS, 8.8, pageWidth - 14, 2.2);
        ensureSpace(h + 5);
        doc.circle(leftX + 4.5, cursorY + 4.8, 1.8).fill(C.blue);
        doc
          .font(FONT_SANS_BOLD)
          .fontSize(8.8)
          .fillColor(C.ink)
          .text(`${item.lead}: `, leftX + 12, cursorY, {
            width: pageWidth - 12,
            continued: true,
            lineGap: 2.2,
          })
          .font(FONT_SANS)
          .fillColor(C.slate700)
          .text(item.body, { width: pageWidth - 12, lineGap: 2.2 });
        cursorY += h + 4.5;
      }
      cursorY += 3;
    };

    const drawCallout = (
      title: string,
      body: string,
      tone: 'info' | 'tip' | 'warn' = 'info'
    ) => {
      const bg =
        tone === 'warn' ? C.amberBg : tone === 'tip' ? C.emeraldBg : C.blueSoft;
      const border =
        tone === 'warn' ? C.amberBorder : tone === 'tip' ? '#a7f3d0' : C.blueBorder;
      const accent =
        tone === 'warn' ? C.amberText : tone === 'tip' ? C.emerald : C.blue;

      const innerW = pageWidth - 22;
      const titleH = measureText(title, FONT_SANS_BOLD, 8.8, innerW, 1.5);
      const bodyH = measureText(body, FONT_SANS, 8.4, innerW, 2.2);
      const boxH = titleH + bodyH + 18;

      ensureSpace(boxH + 8);
      doc.roundedRect(leftX, cursorY, pageWidth, boxH, 5).fillAndStroke(bg, border);
      doc.rect(leftX, cursorY, 3.5, boxH).fill(accent);

      doc
        .font(FONT_SANS_BOLD)
        .fontSize(8.8)
        .fillColor(accent)
        .text(title, leftX + 12, cursorY + 7, { width: innerW });
      doc
        .font(FONT_SANS)
        .fontSize(8.4)
        .fillColor(C.slate700)
        .text(body, leftX + 12, cursorY + 7 + titleH + 3, { width: innerW, lineGap: 2.2 });

      cursorY += boxH + 8;
    };

    const drawOptionCard = (
      indexLabel: string,
      entry: OptionHelpEntry | { title: string; description: string; details?: string; tip?: string }
    ) => {
      const innerW = pageWidth - 20;
      const titleText = `${indexLabel}  ${entry.title}`;
      const titleH = measureText(titleText, FONT_SANS_BOLD, 9.2, innerW, 1.6);
      const descH = measureText(entry.description, FONT_SANS, 8.5, innerW, 2.1);
      const detailsH = entry.details
        ? measureText(entry.details, FONT_SANS, 8.2, innerW, 2) + 4
        : 0;
      const tipH = entry.tip
        ? measureText(`Wskazówka: ${entry.tip}`, FONT_SANS, 8, innerW, 2) + 5
        : 0;
      const cardH = 14 + titleH + 4 + descH + detailsH + tipH + 4;

      ensureSpace(cardH + 6);

      doc.roundedRect(leftX, cursorY, pageWidth, cardH, 5).fillAndStroke(C.slate50, C.slate200);
      doc.rect(leftX, cursorY, 3, cardH).fill(C.blue);

      let y = cursorY + 7;
      doc
        .font(FONT_SANS_BOLD)
        .fontSize(9.2)
        .fillColor(C.ink)
        .text(titleText, leftX + 11, y, { width: innerW, lineGap: 1.6 });
      y += titleH + 4;

      doc
        .font(FONT_SANS)
        .fontSize(8.5)
        .fillColor(C.slate700)
        .text(entry.description, leftX + 11, y, { width: innerW, lineGap: 2.1 });
      y += descH;

      if (entry.details) {
        y += 4;
        doc
          .font(FONT_SANS)
          .fontSize(8.2)
          .fillColor(C.slate600)
          .text(entry.details, leftX + 11, y, { width: innerW, lineGap: 2 });
        y += measureText(entry.details, FONT_SANS, 8.2, innerW, 2);
      }

      if (entry.tip) {
        y += 5;
        doc
          .font(FONT_SANS_BOLD)
          .fontSize(8)
          .fillColor(C.blueDark)
          .text('Wskazówka: ', leftX + 11, y, { width: innerW, continued: true, lineGap: 2 })
          .font(FONT_SANS)
          .fillColor(C.slate700)
          .text(entry.tip, { width: innerW, lineGap: 2 });
      }

      cursorY += cardH + 6;
    };

    const drawKeyValueTable = (rows: Array<[string, string]>) => {
      const col1W = 158;
      const col2W = pageWidth - col1W - 18;
      rows.forEach(([k, v], idx) => {
        const h1 = measureText(k, FONT_SANS_BOLD, 8.4, col1W, 1.8);
        const h2 = measureText(v, FONT_SANS, 8.4, col2W, 2);
        const rowH = Math.max(h1, h2) + 10;
        ensureSpace(rowH + 2);

        if (idx % 2 === 0) {
          doc.rect(leftX, cursorY, pageWidth, rowH).fill(C.slate50);
        }
        doc
          .moveTo(leftX, cursorY + rowH)
          .lineTo(leftX + pageWidth, cursorY + rowH)
          .lineWidth(0.5)
          .strokeColor(C.slate200)
          .stroke();

        doc
          .font(FONT_SANS_BOLD)
          .fontSize(8.4)
          .fillColor(C.ink)
          .text(k, leftX + 7, cursorY + 5, { width: col1W, lineGap: 1.8 });
        doc
          .font(FONT_SANS)
          .fontSize(8.4)
          .fillColor(C.slate700)
          .text(v, leftX + col1W + 12, cursorY + 5, { width: col2W, lineGap: 2 });

        cursorY += rowH;
      });
      cursorY += 8;
    };

    // =========================================================================
    // COVER / TITLE BANNER (PAGE 1)
    // =========================================================================
    const bannerH = 98;
    doc.roundedRect(leftX, cursorY, pageWidth, bannerH, 8).fill(C.ink);
    drawAdresownikLogo(doc, leftX + 18, cursorY + 21, 54);

    doc
      .font(FONT_MONO_BOLD)
      .fontSize(8.5)
      .fillColor('#93c5fd')
      .text(`DOKUMENTACJA UŻYTKOWNIKA · WERSJA ${APP_VERSION}`, leftX + 86, cursorY + 18, {
        width: pageWidth - 102,
        lineBreak: false,
      });

    doc
      .font(FONT_SANS_BOLD)
      .fontSize(20)
      .fillColor(C.white)
      .text('Adresownik — Instrukcja obsługi', leftX + 86, cursorY + 33, {
        width: pageWidth - 102,
        lineBreak: false,
      });

    doc
      .font(FONT_SANS)
      .fontSize(9.5)
      .fillColor('#cbd5e1')
      .text(
        'Ekstraktor adresów e-mail i adresatów WWW oraz bezkluczowy pasywny rekonesans OSINT domen',
        leftX + 86,
        cursorY + 60,
        { width: pageWidth - 102, lineGap: 2 }
      );

    cursorY += bannerH + 14;

    // Quick metadata strip
    const generatedAt = new Date().toLocaleDateString('pl-PL', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    drawKeyValueTable([
      ['Wersja aplikacji', `v${APP_VERSION} (Open-Source, bez wymaganych kluczy API)`],
      [
        'Przeznaczenie i odpowiedzialność',
        'Wyłącznie cele edukacyjne, badawcze oraz audyt własnych stron WWW, systemów z pisemną zgodą właściciela lub środowisk laboratoryjnych.',
      ],
      ['Data wygenerowania PDF', generatedAt],
      [
        'Zakres dokumentacji',
        'Skaner e-mail (URL, podstrony, subdomeny crt.sh 10–100, weryfikacja MX bez wysyłki, eksport Excel .xlsx / vCard .vcf / CSV / JSON), 11 ustawień crawlera, 29 modułów rekonesansu OSINT (w tym Ocena bezpieczeństwa Scorecard A+–F z poprawkami Nginx/Apache/DNS, higiena plików i zamaskowanych sekretów, rozszerzony DNS DoH/SRV/TLSA/IPv6, audyt linków 404/Mixed Content/TTFB/SEO), panel „Alerty i wygasanie” (Watchlist), tagi i notatki audytora, kopia zapasowa JSON, porównywarka zmian (Diff), graf powiązań OSINT, eksport Markdown (.md) i wspólny raport PDF, instrukcja uruchomienia lokalnego, wymagania hostingu, klauzula prawna oraz pełna historia wersji.',
      ],
    ]);

    // Table of contents box
    const tocItems = [
      '01.  Wprowadzenie, prywatność danych, interfejs i tryb dzień/noc',
      '02.  Skaner e-mail: ekstrakcja, subdomeny crt.sh, weryfikacja MX i eksport Excel / vCard',
      '03.  Szczegółowy opis 11 ustawień crawlera i zabezpieczeń sieciowych',
      '04.  Pasywny rekonesans OSINT, Scorecard, tagi/notatki, Diff, graf, Markdown i PDF',
      '05.  Szczegółowy opis wszystkich 29 modułów rekonesansu (przełączniki TAK / NIE)',
      '06.  Alerty i wygasanie (Watchlist), historia, kopie JSON i pliki robots/security.txt',
      '07.  Uruchomienie lokalne, wymagania hostingu, bezpieczeństwo, RODO i problemy',
      '08.  Historia zmian i nowości w kolejnych wersjach (aktualizowana automatycznie)',
    ];
    const tocH = 26 + tocItems.length * 15.5 + 8;
    ensureSpace(tocH + 10);
    doc.roundedRect(leftX, cursorY, pageWidth, tocH, 6).fillAndStroke(C.blueSoft, C.blueBorder);
    doc
      .font(FONT_SANS_BOLD)
      .fontSize(9.5)
      .fillColor(C.blueDark)
      .text('Spis treści instrukcji', leftX + 12, cursorY + 9, {
        width: pageWidth - 24,
        lineBreak: false,
      });
    let tocY = cursorY + 26;
    for (const line of tocItems) {
      doc
        .font(FONT_SANS)
        .fontSize(8.6)
        .fillColor(C.slate800)
        .text(line, leftX + 14, tocY, { width: pageWidth - 28, lineBreak: false });
      tocY += 15.5;
    }
    cursorY += tocH + 12;

    // =========================================================================
    // CHAPTER 1
    // =========================================================================
    drawChapterHeader(
      '01',
      'Wprowadzenie, prywatność i interfejs aplikacji',
      'Do czego służy Adresownik, jak chroni Twoją prywatność i jak poruszać się po panelu.'
    );

    drawParagraph(
      'Adresownik to otwartoźródłowa (Open-Source) aplikacja webowa łącząca dwa narzędzia w jednym interfejsie: inteligentny skaner publicznych adresów e-mail wraz z dopasowaniem nazw adresatów oraz wielomodułowy, pasywny rekonesans domenowy (OSINT). Aplikacja nie wymaga zakładania konta ani konfigurowania płatnych kluczy API — wszystkie rejestry publiczne (Biała Lista VAT MF, KRS, EU VIES, GLEIF, RDAP, Certificate Transparency, Wayback Machine, DNS/TLS) działają od razu po uruchomieniu.'
    );

    drawSubHeading('Najważniejsze elementy interfejsu');
    drawBulletList([
      {
        lead: 'Panel boczny (Nawigacja)',
        body: 'Pozwala przełączać się między czterema głównymi widokami: „Skaner strony”, „Rekonesans domeny”, „Alerty i wygasanie” (z licznikiem alertów wygasających certyfikatów SSL/domen RDAP i krytycznych ustaleń) oraz „Historia skanowań” (z pełną kopią zapasową JSON). W dolnej części panelu znajdują się ostatnio skanowane domeny, przycisk pobierania tej instrukcji w PDF oraz okno „Opis wersji” z historią zmian i klauzulą edukacyjną.',
      },
      {
        lead: 'Górny pasek narzędziowy',
        body: 'Zawiera klikalny przycisk z logo Adresownika (przenoszący z każdego widoku z powrotem na stronę główną aplikacji), aktualną ścieżkę (np. nazwę badanej domeny), przycisk szybkiego pobrania instrukcji obsługi (PDF), przełącznik „Tryb nocny / Tryb dzienny” oraz główny przycisk eksportu („Eksportuj CSV” w Skanerze lub „Pobierz PDF” w Rekonesansie).',
      },
      {
        lead: 'Przełącznik Tryb nocny / Tryb dzienny',
        body: 'Jednym kliknięciem przełącza całą aplikację między jasnym motywem dziennym a ciemnym motywem nocnym o wysokim kontraście (wygodnym podczas długich analiz OSINT). Wybór zapisuje się automatycznie w przeglądarce.',
      },
      {
        lead: 'Dymki informacyjne (i) przy każdej opcji',
        body: 'Przy każdym polu wyboru i przełączniku TAK/NIE zarówno w Skanerze, jak i w Rekonesansie (oraz w 11 ustawieniach crawlera) znajduje się przycisk (i). Kliknięcie otwiera szczegółowy opis działania danej funkcji bez zmieniania jej stanu.',
      },
      {
        lead: 'Logo aplikacji i nagłówek strony głównej',
        body: 'Dedykowane logo wektorowe Adresownika jest widoczne na stronie głównej (w nagłówku Skanera strony i Rekonesansu domeny), w panelu bocznym, ikonie karty przeglądarki (favicon) oraz w generowanych dokumentach PDF.',
      },
      {
        lead: 'Prywatność, zapis lokalny i eksport na dysk',
        body: 'Historia skanowań, edytowane kontakty oraz ustawienia crawlera i rekonesansu przechowywane są wyłącznie lokalnie w Twojej przeglądarce (localStorage), a pełne wyniki możesz w każdej chwili zapisać na dysk jako CSV, JSON lub raport PDF. Serwer pełni jedynie rolę pośrednika pobierającego publiczne dane i nie przechowuje wyników na dysku.',
      },
    ]);

    // =========================================================================
    // CHAPTER 2
    // =========================================================================
    drawChapterHeader(
      '02',
      'Skaner adresów e-mail i nazw adresatów',
      'Jak zbierać publiczne adresy e-mail ze stron WWW, podstron, subdomen crt.sh i wklejonej treści.'
    );

    drawParagraph(
      'Widok „Skaner strony” służy do automatycznego wyciągania adresów e-mail z publicznych stron internetowych oraz inteligentnego dopasowywania do nich imion, nazwisk, nazw działów i stanowisk na podstawie otaczającego kontekstu HTML, atrybutów mailto:, danych strukturalnych Schema.org (JSON-LD), mikrodanych i odkodowywania masek antyspamowych (np. Cloudflare Email Protection, zapisów „[at]”, encji HTML).'
    );

    drawSubHeading('Jak uruchomić skanowanie krok po kroku');
    drawBulletList([
      {
        lead: 'Krok 1 — Wybór trybu',
        body: 'Wybierz zakładkę „Adres WWW” (automatyczne skanowanie serwisu) lub „Wklej tekst / HTML” (analiza treści skopiowanej ręcznie z przeglądarki — przydatna dla stron za logowaniem lub zaporą WAF).',
      },
      {
        lead: 'Krok 2 — Wpisanie adresu i zakresu',
        body: 'Wpisz domenę lub pełny adres URL (np. https://firma.pl/kontakt). Ustaw liczbę podstron do sprawdzenia (gotowe progi: 30, 50, 100, 200, 500, 1000 lub własna liczba) oraz zaznacz wybrane opcje poniżej pola adresu — w tym pobieranie e-maili z subdomen crt.sh z wyborem limitu dodatkowych domen (10, 20, 50, 100 lub własna liczba od 1 do 100).',
      },
      {
        lead: 'Krok 3 — Skanowanie na żywo i zatrzymanie',
        body: 'Po kliknięciu „Wyciągnij adresy” aplikacja na bieżąco wyświetla pasek postępu, aktualnie pobieraną partię podstron (lub skanowaną subdomenę crt.sh), licznik znalezionych adresów oraz od razu wypełnia tabelę wyników. W dowolnej chwili możesz kliknąć „Zatrzymaj” — wszystkie zebrane dotąd adresy i kolejka pozostałych podstron zostaną zachowane.',
      },
      {
        lead: 'Krok 4 — Weryfikacja jakości e-maili (MX bez wysyłki) i eksport Excel / vCard',
        body: 'Kliknij przycisk „Zweryfikuj e-maile (MX)” nad tabelą wyników, aby bez wysyłania jakichkolwiek wiadomości sprawdzić składnię adresu, aktywność serwerów poczty DNS MX (oraz Null MX / A/AAAA), wykryć tymczasowe domeny (disposable), darmową pocztę (webmail), adresy automatyczne (no-reply) i skrzynki działowe (role-based) wraz z punktacją 0–100. Wyniki można sortować po kolumnie „Jakość (MX)”, edytować w wierszu oraz eksportować jako natywny skoroszyt Excel (.xlsx z 4 arkuszami), książkę adresową vCard 3.0 (.vcf — Outlook, Apple Contacts, Thunderbird, telefony), CSV (UTF-8 BOM) lub JSON.',
      },
    ]);

    drawSubHeading('Szczegółowy opis przełączników Skanera');
    drawOptionCard('S1', SCANNER_OPTION_HELP.crawlSubpages);
    drawOptionCard('S2', SCANNER_OPTION_HELP.scanCtSubdomains);
    drawOptionCard('S3', SCANNER_OPTION_HELP.skipVisited);

    drawCallout(
      'Wskazówka: Skąd wiesz, który e-mail pochodzi z subdomeny crt.sh?',
      'W kolumnie „Źródło” tabeli wyników każdy adres wykryty na subdomenie znalezionej w logach Certificate Transparency jest wyraźnie oznaczony nazwą tej subdomeny i ścieżką podstrony (a w nagłówku podsumowania wyświetla się licznik sprawdzonych subdomen crt.sh).',
      'tip'
    );

    // =========================================================================
    // CHAPTER 3
    // =========================================================================
    drawChapterHeader(
      '03',
      '11 ustawień crawlera i zabezpieczeń sieciowych',
      'Panel „Ustawienia crawlera” jest wspólny dla Skanera strony oraz Rekonesansu domeny.'
    );

    drawParagraph(
      'Aby skanowanie było jednocześnie skuteczne, kulturalne wobec docelowych serwerów i odporne na błędy sieciowe, Adresownik posiada 11 niezależnych modułów kontrolujących zachowanie robota HTTP. Wszystkie ustawienia zapisują się automatycznie i można je w każdej chwili przywrócić przyciskiem „Przywróć domyślne”.'
    );

    CRAWLER_ORDER.forEach((key, idx) => {
      const item = CRAWLER_OPTION_HELP[key];
      if (!item) return;
      drawOptionCard(`C${String(idx + 1).padStart(2, '0')}`, {
        title: item.label,
        description: item.summary,
        details: item.details,
        tip: item.tip,
      });
    });

    // =========================================================================
    // CHAPTER 4
    // =========================================================================
    drawChapterHeader(
      '04',
      'Pasywny rekonesans domeny (OSINT bez kluczy API)',
      'Jak wykonać kompleksowy audyt techniczno-biznesowy domeny i wyeksportować raport PDF.'
    );

    drawParagraph(
      'Zakładka „Rekonesans domeny” gromadzi w jednym raporcie otwarte dane techniczne, prawne, rejestrowe i infrastrukturalne o wskazanej witrynie. Każda sekcja raportu — zarówno na ekranie, jak i w eksportowanym pliku PDF — zawiera jasny opis wyjaśniający, co to za dane i jak je interpretować.'
    );

    drawSubHeading('Przebieg analizy i eksport raportu');
    drawBulletList([
      {
        lead: 'Wybór modułów (TAK / NIE)',
        body: 'Rozwiń sekcję „Zakres poszukiwań” i włącz tylko potrzebne moduły (z 29 dostępnych — obejmujących m.in. Ocenę bezpieczeństwa Scorecard A+–F z gotowymi poprawkami Nginx/Apache/DNS, higienę wystawionych plików i zamaskowanych sekretów, rozszerzony DNS DoH/SRV/TLSA/IPv6, audyt linków 404/Mixed Content/TTFB/SEO, rachunki IBAN/BDO, komunikatory/zespół, pocztę i TLS, chmurę/CMS, Office/EXIF-GPS, Reverse OSINT, aktywne subdomeny z ryzykiem Takeover, IOD/RODO i GitHub). Przyciski „Wszystkie TAK” i „Wszystkie NIE” pozwalają błyskawicznie zmienić cały zestaw.',
      },
      {
        lead: 'Ocena bezpieczeństwa (Scorecard A+–F), tagi i notatki audytora',
        body: 'Moduł Scorecard ocenia domenę w skali 0–100 w 5 filarach bezpieczeństwa i generuje gotowe do skopiowania poprawki konfiguracyjne (Nginx, Apache, DNS, Set-Cookie, CSP). Nad raportem możesz przypisać własne tagi (np. „Własna”, „Lab”, „Do poprawy”) oraz zapisać notatki audytora, które trafiają do eksportu Markdown (.md), raportu PDF oraz filtrów w panelu „Alerty i wygasanie”.',
      },
      {
        lead: 'Wizualna mapa powiązań (Interaktywny graf OSINT)',
        body: 'W zakładce „Mapa powiązań” (oraz na górze widoku „Wszystkie”) aplikacja rysuje interaktywny graf wektorowy łączący domenę główną z aktywnymi subdomenami, domenami współdzielonymi (SAN/Reverse IP), infrastrukturą IP/ASN/MX/NS/SRV i chmurą, krytycznymi alertami plików, narzędziami SaaS i ID analitycznymi, rejestrami/IBAN/IOD/GitHub oraz kontaktami e-mail i komunikatorami. Graf obsługuje przybliżanie, przesuwanie, filtrowanie kategorii, podgląd szczegółów i eksport SVG.',
      },
      {
        lead: 'Porównywarka zmian (Diff) i powiązania w historii lokalnej',
        body: 'Każde ponowne skanowanie tej samej domeny automatycznie archiwizuje do 4 poprzednich migawek w przeglądarce. Zakładka „Porównanie zmian” zestawia dowolne dwa skany, pokazując dodane i usunięte subdomeny, zmiany IP/ASN/DNS/SSL, oceny poczty, nagłówków bezpieczeństwa, wtyczek CMS, zarządu KRS, rachunków IBAN i telefonów. Moduł Reverse OSINT dodatkowo automatycznie wykrywa powiązania między domenami z lokalnej historii (wspólny IP, NIP, GTM/GA4/Pixel lub hash Favicon).',
      },
      {
        lead: 'Tryb „Wklej tekst / HTML” w Rekonesansie',
        body: 'Jeśli docelowa strona blokuje automatyczne pobieranie (Cloudflare, WAF, HTTP 403), skopiuj treść strony (np. zakładkę Kontakt, Regulamin lub Politykę prywatności) z własnej przeglądarki i wklej ją w zakładce „Wklej tekst / HTML”. System wyciągnie telefony, rachunki IBAN, BDO, płatności/kurierów, komunikatory, dane zespołu, IOD/RODO, NIP, REGON, KRS, VAT-EU, sprawdzi je w rejestrach MF/KRS/VIES i połączy z raportem tej samej domeny.',
      },
      {
        lead: 'Wspólny raport PDF, eksport Markdown (.md) i JSON',
        body: 'Jeśli w historii Skanera zapisane są adresy e-mail dla tej samej domeny, obok przycisku „Pobierz PDF” pojawia się opcja „Dołącz e-maile ze Skanera”. Jej zaznaczenie generuje jeden kompletny raport audytowy A4 zawierający wszystkie 29 modułów OSINT, tagi/notatki audytora oraz połączoną tabelę kontaktów z wynikami MX. Ten sam raport można pobrać także jako plik Markdown (.md) gotowy do dokumentacji, Obsidian, Notion lub Wiki oraz jako surowy JSON.',
      },
    ]);

    drawSubHeading('Przełączniki sterujące zakresem stron i raportu PDF w Rekonesansie');
    drawOptionCard('R1', RECON_TOGGLE_HELP.crawlSubpages);
    drawOptionCard('R2', RECON_TOGGLE_HELP.skipVisited);
    drawOptionCard('R3', RECON_TOGGLE_HELP.manualCheckRegistries);
    drawOptionCard('R4', RECON_TOGGLE_HELP.includeScannerEmailsInPdf);

    // =========================================================================
    // CHAPTER 5
    // =========================================================================
    drawChapterHeader(
      '05',
      'Szczegółowy opis wszystkich 29 modułów rekonesansu',
      'Co dokładnie sprawdza każdy przełącznik TAK / NIE, co oznaczają zebrane dane i kiedy go użyć.'
    );

    drawParagraph(
      'Poniższa lista opisuje wszystkie 29 modułów dostępnych w panelu „Zakres poszukiwań” Rekonesansu domeny. Te same zwięzłe opisy są dostępne w aplikacji po kliknięciu ikonki (i) obok każdego przełącznika.'
    );

    RECON_MODULE_ORDER.forEach((key, idx) => {
      const entry = RECON_MODULE_HELP[key];
      drawOptionCard(`M${String(idx + 1).padStart(2, '0')}`, entry);
    });

    // =========================================================================
    // CHAPTER 6
    // =========================================================================
    drawChapterHeader(
      '06',
      'Alerty i wygasanie (Watchlist), historia, kopie JSON i pliki kontrolne',
      'Jak monitorować własne domeny, tworzyć kopie zapasowe przestrzeni roboczej i wznawiać serie.'
    );

    drawSubHeading('Panel „Alerty i wygasanie” (Watchlist własnych domen)');
    drawParagraph(
      'Zakładka „Alerty i wygasanie” analizuje lokalną historię rekonesansów i automatycznie tworzy tablicę monitoringu własnych domen. Wskazuje wygasające certyfikaty SSL i domeny RDAP (progi 7, 30 i 60 dni), wykryte wystawione pliki wrażliwe lub sekrety, ryzyka Subdomain Takeover, wpisy DNSBL, rozbieżności propagacji DNS, niskie oceny poczty/Scorecard oraz wykryte zmiany Diff. Umożliwia filtrowanie po statusie i własnych tagach oraz ponowne przeskanowanie domeny jednym kliknięciem.'
    );

    drawSubHeading('Lokalna historia, kopia zapasowa JSON, eksport na dysk i wznawianie serii');
    drawParagraph(
      'Każde zakończone lub zatrzymane skanowanie automatycznie zapisuje się w lokalnej historii przeglądarki (localStorage), bez przechowywania Twoich wyników na serwerze. W zakładce „Historia skanowań” dostępny jest panel kopii zapasowej (Eksportuj / Importuj kopię JSON — format adresownik-backup-v1), który pozwala w jednym pliku przenieść na inny komputer całą historię skanów e-mail, raporty OSINT z migawkami Diff, tagi, notatki oraz ustawienia crawlera i rekonesansu. Pojedyncze raporty możesz zapisać na dysk jako Excel (.xlsx), vCard (.vcf), CSV, Markdown (.md), SVG, JSON lub PDF.'
    );
    drawParagraph(
      'Jeśli strona zawiera setki podstron, nie musisz skanować wszystkiego naraz. Ustaw mniejszą partię (np. 30 lub 50 podstron) i pozostaw zaznaczoną opcję „Pomijaj już przeskanowane podstrony”. Po zakończeniu pierwszej serii aplikacja wyświetli liczbę pozostałych adresów w kolejce oraz przycisk „Skanuj kolejną serię” — nowe wyniki zostaną automatycznie scalone z poprzednimi.'
    );

    drawSubHeading('Podgląd plików robots.txt i security.txt');
    drawParagraph(
      'W formularzu Skanera strony (oraz w podsumowaniu wyników) znajdują się przyciski szybkiego podglądu plików robots.txt i security.txt dla wpisanej domeny. Okno podglądu prezentuje oryginalną treść pliku, kod odpowiedzi HTTP, dokładny adres URL (z uwzględnieniem przekierowań i lokalizacji /.well-known/security.txt), a także umożliwia skopiowanie treści lub wymuszenie jej odświeżenia.'
    );

    // =========================================================================
    // CHAPTER 7
    // =========================================================================
    drawChapterHeader(
      '07',
      'Uruchomienie lokalne, wymagania hostingu, bezpieczeństwo i RODO',
      'Jak uruchomić Adresownika na własnym komputerze, jaki hosting wybrać oraz jak rozwiązywać typowe problemy.'
    );

    drawSubHeading('Jak uruchomić aplikację lokalnie na własnym komputerze');
    drawParagraph(
      'Najprostszym, całkowicie darmowym i najbardziej prywatnym sposobem korzystania z Adresownika jest uruchomienie go lokalnie na własnym komputerze (Windows, macOS lub Linux) — bez konieczności wykupywania hostingu. Wszystkie analizy wykonują się wtedy bezpośrednio na Twoim sprzęcie, a interfejs otwierasz w przeglądarce.'
    );
    drawBulletList([
      {
        lead: 'Krok 1 — Zainstaluj Node.js',
        body: 'Pobierz i zainstaluj bezpłatne środowisko Node.js 22 LTS (minimum Node.js 20+) ze strony https://nodejs.org. Podczas instalacji (szczególnie w systemie Windows) pozostaw domyślne ustawienia, aby polecenia „node” i „npm” działały w terminalu.',
      },
      {
        lead: 'Krok 2 — Przygotuj katalog z kodem projektu',
        body: 'Pobierz lub rozpakuj archiwum z kodem źródłowym projektu na swoim dysku (np. do folderu „adresownik”) i otwórz ten katalog w terminalu.',
      },
      {
        lead: 'Krok 3 — Zainstaluj zależności i uruchom',
        body: 'Otwórz terminal (Wiersz polecenia / PowerShell / Terminal) w folderze projektu i wpisz najpierw „npm install” (wystarczy wykonać raz lub po aktualizacji kodu), a następnie „npm run dev”. Polecenie uruchomi jednocześnie interfejs WWW oraz lokalny serwer analizy.',
      },
      {
        lead: 'Krok 4 — Otwórz panel w przeglądarce',
        body: 'Wejdź pod adres http://localhost:3000. Aby zakończyć pracę serwera, naciśnij Ctrl + C w oknie terminala. Przy kolejnych uruchomieniach wystarczy samo polecenie „npm run dev”. W razie zajętego portu 3000 możesz uruchomić aplikację na innym porcie (np. PORT=3005 npm run dev). Do lokalnego uruchomienia wersji produkcyjnej użyj „npm run build”, a następnie „NODE_ENV=production npm start” (Node 22.6+) lub „NODE_ENV=production npx tsx server.ts” (Node 20).',
      },
    ]);

    drawSubHeading('Jakie warunki musi spełniać hosting (jeśli nie uruchamiasz lokalnie)?');
    drawParagraph(
      'Jeśli chcesz udostępnić Adresownika w Internecie na własnym serwerze zamiast uruchamiać go na komputerze, wybrany hosting musi obsługiwać aplikacje backendowe Node.js lub kontenery Docker. Poniższa tabela przedstawia kompletne wymagania techniczne:'
    );
    drawKeyValueTable([
      [
        'Środowisko Node.js lub Docker',
        'Wymagane Node.js 22 LTS (zalecane) lub Node.js 20+ (z „npx tsx server.ts”), albo obsługa kontenerów Docker (gotowe pliki Dockerfile i render.yaml są w repozytorium).',
      ],
      [
        'Stały proces serwera w tle',
        'Możliwość utrzymywania działającego procesu Express (server.ts) nasłuchującego na porcie ze zmiennej środowiskowej PORT (domyślnie 3000) — np. przez PM2, systemd, Phusion Passenger lub platformę PaaS.',
      ],
      [
        'Połączenia sieciowe wychodzące',
        'Serwer musi pozwalać na wychodzący ruch HTTP/HTTPS (porty 80/443), zapytania DNS (port 53) oraz połączenia TLS do publicznych domen i otwartych rejestrów (VAT MF, KRS, VIES, crt.sh, Wayback, GitHub, GLEIF).',
      ],
      [
        'Reverse Proxy dla /api/*',
        'Serwer brzegowy (Nginx, Apache, LiteSpeed lub proxy platformy PaaS) musi przekierowywać żądania WWW i /api/* (lub /adresownik/api/*) na port aplikacji Node.js. Zalecane wyłączenie buforowania (proxy_buffering off) i timeout 300–360 s (od v1.10.1 serwer wysyła dodatkowo keepalive co 8 s i automatycznie przełącza się na tryb bez strumieniowania, jeśli proxy zerwie strumień).',
      ],
      [
        'Pamięć RAM i czcionki PDF',
        'Minimum 512 MB RAM (zalecane 1 GB RAM dla skanów do 1000 podstron i raportów PDF). Na serwerach Linux/Docker zalecane pakiety czcionek „fonts-liberation” lub „fonts-dejavu-core” (już wbudowane w Dockerfile), aby PDF zawierał pełne polskie znaki.',
      ],
      [
        'Kompatybilne środowiska',
        'Platformy PaaS (Render.com z gotowym Dockerfile/render.yaml, Railway, Fly.io, Koyeb, Coolify), własny serwer VPS (Linux + Node.js/PM2/Nginx lub Docker) oraz hosting współdzielony wyłącznie z wyraźną obsługą aplikacji Node.js (np. cPanel Setup Node.js App / Passenger).',
      ],
      [
        'Test działania po wdrożeniu',
        'Po uruchomieniu otwórz w przeglądarce adres /api/health (lub /adresownik/api/health). Prawidłowo działający backend zwróci komunikat JSON: {"ok": true, "service": "adresownik-api", ...}.',
      ],
    ]);

    drawCallout(
      'Ważne: dlaczego zwykły hosting WWW (PHP / HTML przez FTP) NIE zadziała?',
      'Adresownik składa się z interfejsu React (folder dist/ po kompilacji) oraz serwera API Express (server.ts), który wykonuje zapytania HTTP/DNS/TLS i generuje pliki PDF. Samo wgranie folderu dist/ przez FTP na klasyczny hosting współdzielony (wyłącznie PHP/MySQL bez Node.js) wyświetli widok strony, ale każde skanowanie zakończy się błędem braku połączenia z serwerem analizy lub komunikatem o zwróceniu strony HTML zamiast API. Jeśli wdrażasz aplikację na kompatybilnym serwerze Node.js w katalogu głównym (/) lub podkatalogu (/adresownik/), zbuduj projekt poleceniem „npm run build” (zasoby używają ścieżek względnych „./”, a ścieżka API dobiera się automatycznie), ustaw BASE_PATH (np. / lub /adresownik) i uruchom „NODE_ENV=production npm start”.',
      'warn'
    );

    drawSubHeading('Klauzula prawna, cel edukacyjny i wyłączenie odpowiedzialności');
    drawCallout(
      'WAŻNE: Wyłącznie do celów edukacyjnych, własnych stron i środowisk laboratoryjnych',
      'Niniejsza aplikacja została stworzona wyłącznie w celach edukacyjnych, badawczych, szkoleniowych oraz do audytowania własnych stron internetowych, własnej infrastruktury, odizolowanych laboratoriów testowych lub systemów, wobec których użytkownik posiada wyraźną, uprzednią i pisemną zgodę właściciela. Twórca oprogramowania nie zachęca, nie autoryzuje ani nie wspiera skanowania jakichkolwiek cudzych zasobów bez zgody oraz nie ponosi żadnej odpowiedzialności prawnej, karnej, administracyjnej ani cywilnej za sposób wykorzystania narzędzia przez osoby trzecie ani za ewentualne szkody wynikające z jego użycia. Oprogramowanie jest udostępniane w stanie „tak jak jest” (AS IS), bez jakichkolwiek gwarancji. Pełną i wyłączną odpowiedzialność za zgodność swoich działań z obowiązującym prawem (w tym RODO, przepisami o ochronie systemów informatycznych oraz regulaminami witryn) ponosi użytkownik końcowy.',
      'warn'
    );

    drawSubHeading('Bezpieczeństwo techniczne i zasady odpowiedzialnego użycia');
    drawBulletList([
      {
        lead: 'Ochrona SSRF (blokada sieci prywatnych)',
        body: 'Serwer aplikacji automatycznie odrzuca żądania kierowane na adresy lokalne i prywatne (localhost, 127.0.0.0/8, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16 oraz lokalne adresy IPv6), również na każdym etapie przekierowań HTTP 301/302.',
      },
      {
        lead: 'Wyłącznie źródła publiczne (pasywny OSINT)',
        body: 'Aplikacja nie wykonuje skanowania portów, testów siłowych ani omijania uwierzytelniania. Odczytuje wyłącznie ogólnodostępne strony WWW, standardowe rekordy DNS/TLS oraz otwarte rejestry publiczne.',
      },
      {
        lead: 'Zgodność z RODO i prawem telekomunikacyjnym',
        body: 'Publiczna dostępność adresu e-mail na stronie internetowej nie oznacza automatycznej zgody na wysyłanie niezamówionej informacji handlowej (spam). Korzystaj z narzędzia wyłącznie wobec własnych domen, środowisk laboratoryjnych lub za wyraźną zgodą uprawnionego podmiotu.',
      },
    ]);

    drawSubHeading('Najczęstsze problemy i szybkie rozwiązania');
    drawKeyValueTable([
      [
        'Brak połączenia z API / odpowiedź HTML',
        'Oznacza, że na hostingu nie działa proces Node.js (server.ts) albo serwer WWW nie przekierowuje ścieżki /api/* na port aplikacji. Sprawdź endpoint /api/health, upewnij się, że hosting obsługuje Node.js/Docker lub uruchom aplikację lokalnie na swoim komputerze (npm run dev).',
      ],
      [
        'Strona zwraca 403 / Cloudflare',
        'Witryna blokuje automatyczne roboty. W Skanerze lub Rekonesansie przełącz na zakładkę „Wklej tekst / HTML”, skopiuj zawartość ze zwykłej przeglądarki i wklej ją do analizy. W Rekonesansie moduły infrastrukturalne (DNS, TLS, RDAP, IP/ASN, crt.sh, Wayback) działają niezależnie od blokady HTTP.',
      ],
      [
        'Zbyt mało znalezionych e-maili',
        'Zwiększ limit podstron (np. do 100), włącz opcję skanowania subdomen z crt.sh lub kliknij „Skanuj kolejną serię”. Sprawdź też, czy strona nie ładuje kontaktów wyłącznie przez dynamiczny JavaScript (wtedy skopiuj wyrenderowany tekst i użyj trybu wklejania).',
      ],
      [
        'Błąd 429 (Zbyt wiele zapytań)',
        'Otwórz „Ustawienia crawlera”, zmniejsz równoległość do 1–2 połączeń i zwiększ odstęp Rate Limitera do 1000–2000 ms. Upewnij się, że włączony jest Exponential Backoff.',
      ],
      [
        'Brak danych z rejestrów MF / KRS',
        'Upewnij się, że na stronie lub jej podstronach prawnych (Polityka prywatności, Regulamin, Kontakt) znajduje się poprawny numer NIP, REGON lub KRS oraz że włączone są jednocześnie moduły „Dane firmowe” i „Publiczne rejestry firmowe”.',
      ],
    ]);

    // =========================================================================
    // CHAPTER 8 — AUTOMATICALLY SYNCED RELEASE NOTES & NEW FEATURES
    // =========================================================================
    drawChapterHeader(
      '08',
      'Historia zmian i nowości w kolejnych wersjach',
      'Rozdział generowany automatycznie z rejestru wersji — każda kolejna aktualizacja aplikacji pojawia się tu samoczynnie.'
    );

    drawParagraph(
      'Poniższe zestawienie obejmuje pełną historię rozwoju Adresownika od wydania 1.0.0 aż po bieżącą wersję v' +
        APP_VERSION +
        '. Dzięki bezpośredniej synchronizacji z rejestrem wydań w kodzie aplikacji, wszystkie funkcje dodawane przy kolejnych aktualizacjach są automatycznie uwzględniane w tym dokumencie PDF.'
    );

    for (const release of APP_VERSION_HISTORY) {
      const innerW = pageWidth - 20;
      const headLine = `v${release.version}  —  ${release.title}  (${release.date})`;
      const headH = measureText(headLine, FONT_SANS_BOLD, 8.9, innerW, 1.6);
      let notesTotalH = 0;
      const noteHeights = release.notes.map((n) => {
        const h = measureText(`• ${n}`, FONT_SANS, 8.1, innerW - 6, 1.9);
        notesTotalH += h + 3;
        return h;
      });
      const boxH = 14 + headH + 5 + notesTotalH + 2;

      ensureSpace(boxH + 6);
      doc.roundedRect(leftX, cursorY, pageWidth, boxH, 5).fillAndStroke(C.slate50, C.slate200);
      doc
        .rect(leftX, cursorY, 3, boxH)
        .fill(release.version === APP_VERSION ? C.blue : C.slate400);

      let y = cursorY + 7;
      doc
        .font(FONT_SANS_BOLD)
        .fontSize(8.9)
        .fillColor(release.version === APP_VERSION ? C.blueDark : C.ink)
        .text(headLine, leftX + 11, y, { width: innerW, lineGap: 1.6 });
      y += headH + 5;

      release.notes.forEach((note, idx) => {
        doc
          .font(FONT_SANS)
          .fontSize(8.1)
          .fillColor(C.slate700)
          .text(`• ${note}`, leftX + 14, y, { width: innerW - 6, lineGap: 1.9 });
        y += noteHeights[idx] + 3;
      });

      cursorY += boxH + 6;
    }

    // =========================================================================
    // RUNNING HEADER & FOOTER ON ALL PAGES (ZERO BLANK PAGES)
    // =========================================================================
    const range = doc.bufferedPageRange();
    const totalPages = range.count;

    for (let i = 0; i < totalPages; i++) {
      doc.switchToPage(range.start + i);
      const pw = doc.page.width;
      const ph = doc.page.height;

      // Subtle running header on pages 2+
      if (i > 0) {
        doc
          .font(FONT_SANS)
          .fontSize(7.5)
          .fillColor(C.slate400)
          .text(`Adresownik v${APP_VERSION} — Instrukcja obsługi`, MARGIN_X, 18, {
            width: pw - MARGIN_X * 2,
            lineBreak: false,
          });
        doc
          .moveTo(MARGIN_X, 30)
          .lineTo(pw - MARGIN_X, 30)
          .lineWidth(0.5)
          .strokeColor(C.slate200)
          .stroke();
      }

      // Footer line + metadata + page number
      const footerY = ph - 26;
      doc
        .moveTo(MARGIN_X, footerY - 6)
        .lineTo(pw - MARGIN_X, footerY - 6)
        .lineWidth(0.5)
        .strokeColor(C.slate200)
        .stroke();

      doc
        .font(FONT_SANS)
        .fontSize(7.5)
        .fillColor(C.slate500)
        .text(
          `Instrukcja obsługi v${APP_VERSION} · Wyłącznie do celów edukacyjnych i własnych zasobów`,
          MARGIN_X,
          footerY,
          {
            width: pw - MARGIN_X * 2 - 90,
            lineBreak: false,
          }
        );

      doc
        .font(FONT_MONO)
        .fontSize(7.5)
        .fillColor(C.slate500)
        .text(`Strona ${i + 1} / ${totalPages}`, pw - MARGIN_X - 85, footerY, {
          width: 85,
          align: 'right',
          lineBreak: false,
        });
    }

    doc.end();
  });
}
