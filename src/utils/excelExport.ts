import writeXlsxFile, { type CellObject, type FileContent, type Row, type Sheet } from 'write-excel-file/browser';
import type { ExtractedContact, ExtractionResult } from '../types.ts';
import {
  buildExportFilename,
  formatDateTimePl,
  formatDuration,
  labelCategory,
  labelNameSource,
  labelVerificationStatus,
} from './export.ts';

function safeExcelText(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

const CONTACT_HEADERS = [
  'Adresat',
  'Stanowisko / Dział',
  'Adres e-mail',
  'Typ',
  'Jakość (MX)',
  'Ocena (0-100)',
  'Główny serwer MX',
  'Uwagi weryfikacji',
  'Źródło nazwy',
  'Strona źródłowa',
] as const;

function makeHeaderRow(headers: readonly string[]): Row {
  return headers.map<CellObject>((h) => ({
    value: h,
    type: String,
    fontWeight: 'bold',
    backgroundColor: '#f1f5f9',
    textColor: '#0f172a',
    bottomBorderStyle: 'thin',
    bottomBorderColor: '#cbd5e1',
  }));
}

function buildContactSheetRows(contacts: ExtractedContact[]): {
  rows: Row[];
  columns: { width: number }[];
} {
  const dataValues: Array<Array<string | number>> = contacts.map((c) => [
    safeExcelText(c.recipientName || ''),
    safeExcelText(c.role || ''),
    safeExcelText(c.email),
    safeExcelText(labelCategory(c.category)),
    safeExcelText(
      c.verification
        ? `${labelVerificationStatus(c.verification.status)} (${c.verification.score}/100)`
        : 'Niesprawdzony'
    ),
    c.verification ? c.verification.score : '',
    safeExcelText(c.verification?.mxHosts[0] || ''),
    safeExcelText(c.verification?.reasons.join('; ') || ''),
    safeExcelText(labelNameSource(c.nameSource)),
    safeExcelText(c.sourceUrl || 'Wklejona treść'),
  ]);

  const rows: Row[] = [
    makeHeaderRow(CONTACT_HEADERS),
    ...dataValues.map<Row>((vals) =>
      vals.map<CellObject>((v) =>
        typeof v === 'number'
          ? { value: v, type: Number, align: 'right' }
          : { value: v, type: String }
      )
    ),
  ];

  const columns = CONTACT_HEADERS.map((h, colIdx) => {
    let maxLen = h.length + 2;
    for (const row of dataValues) {
      const len = String(row[colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { width: Math.min(54, Math.max(12, maxLen + 2)) };
  });

  return { rows, columns };
}

function buildEmptySheet(message: string): { rows: Row[]; columns: { width: number }[] } {
  return {
    rows: [
      makeHeaderRow(['Informacja']),
      [{ value: safeExcelText(message), type: String, textColor: '#64748b' }],
    ],
    columns: [{ width: 48 }],
  };
}

export function exportContactsToExcel(
  contacts: ExtractedContact[],
  siteName: string,
  scanResult?: ExtractionResult | null
): void {
  const allSheet =
    contacts.length > 0
      ? buildContactSheetRows(contacts)
      : buildEmptySheet('Brak kontaktów do wyeksportowania');

  const people = contacts.filter((c) => c.category === 'person');
  const peopleSheet =
    people.length > 0
      ? buildContactSheetRows(people)
      : buildEmptySheet('Brak wykrytych osób');

  const departments = contacts.filter((c) => c.category !== 'person');
  const deptSheet =
    departments.length > 0
      ? buildContactSheetRows(departments)
      : buildEmptySheet('Brak kontaktów działowych lub ogólnych');

  const verifiedValid = contacts.filter((c) => c.verification?.status === 'valid').length;
  const verifiedRisky = contacts.filter((c) => c.verification?.status === 'risky').length;
  const verifiedInvalid = contacts.filter((c) => c.verification?.status === 'invalid').length;

  const summaryPairs: Array<[string, string | number]> = [
    ['Nazwa / Domena', safeExcelText(siteName || scanResult?.siteName || '')],
    ['Adres docelowy', safeExcelText(scanResult?.finalUrl || scanResult?.targetUrl || '')],
    [
      'Data skanowania',
      safeExcelText(
        scanResult?.scannedAt
          ? formatDateTimePl(scanResult.scannedAt)
          : formatDateTimePl(new Date().toISOString())
      ),
    ],
    [
      'Czas trwania',
      safeExcelText(scanResult?.durationMs ? formatDuration(scanResult.durationMs) : '—'),
    ],
    ['Eksportowane kontakty', contacts.length],
    ['Osoby', people.length],
    ['Działy / Ogólne', departments.length],
    ['Zweryfikowane MX OK', verifiedValid],
    ['Ryzykowne (tymczasowe / no-reply / brak MX)', verifiedRisky],
    ['Błędne / Nieaktywna domena', verifiedInvalid],
    ['Przeskanowane podstrony', scanResult?.pagesScanned?.length ?? 0],
    ['Sprawdzone subdomeny crt.sh', scanResult?.diagnostics?.ctSubdomainsScanned ?? 0],
  ];

  const summaryRows: Row[] = [
    makeHeaderRow(['Parametr', 'Wartość']),
    ...summaryPairs.map<Row>(([label, val]) => [
      { value: label, type: String, fontWeight: 'bold' },
      typeof val === 'number'
        ? { value: val, type: Number, align: 'right' }
        : { value: val, type: String },
    ]),
  ];

  const sheets: Sheet<FileContent>[] = [
    {
      sheet: 'Wszystkie kontakty',
      data: allSheet.rows,
      columns: allSheet.columns,
    },
    {
      sheet: 'Osoby',
      data: peopleSheet.rows,
      columns: peopleSheet.columns,
    },
    {
      sheet: 'Działy i ogólne',
      data: deptSheet.rows,
      columns: deptSheet.columns,
    },
    {
      sheet: 'Podsumowanie',
      data: summaryRows,
      columns: [{ width: 44 }, { width: 48 }],
    },
  ];

  const filename = buildExportFilename(siteName, 'xlsx');
  void writeXlsxFile(sheets, { fontFamily: 'Calibri', fontSize: 10 })
    .toFile(filename)
    .catch((err) => {
      console.error('Excel export failed:', err);
    });
}
