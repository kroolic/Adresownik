import type { ExtractedContact, NameSource, RecipientCategory } from '../types.ts';

export function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeEmail(email: string): boolean {
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,24}$/.test(email);
}

export function formatShortPath(url: string, primaryHost?: string): string {
  if (!url) return 'Wklejona treść';
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const baseHost = primaryHost ? primaryHost.toLowerCase().replace(/^www\./, '') : '';
    const path = parsed.pathname === '/' ? '/' : parsed.pathname.replace(/\/$/, '');
    if (baseHost && host && host !== baseHost) {
      const combined = path === '/' ? host : `${host}${path}`;
      return combined.length > 42 ? `${combined.slice(0, 39)}...` : combined;
    }
    return path.length > 36 ? `${path.slice(0, 33)}...` : path;
  } catch {
    return url;
  }
}

export function formatHost(url: string): string {
  if (!url) return 'Treść lokalna';
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
}

export function formatDateTimePl(iso: string): string {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return iso;
  }
}

export function labelCategory(category: RecipientCategory): string {
  switch (category) {
    case 'person':
      return 'Osoba';
    case 'department':
      return 'Dział / Firma';
    default:
      return 'Nieokreślony';
  }
}

export function labelNameSource(source: NameSource): string {
  switch (source) {
    case 'structured_data':
      return 'Dane strukturalne';
    case 'api_endpoint':
      return 'API / security.txt';
    case 'link_text':
      return 'Tekst linku';
    case 'page_context':
      return 'Ze strony';
    case 'inferred_from_email':
      return 'Z adresu e-mail';
    default:
      return 'Brak nazwy';
  }
}

function escapeCsvCell(value: string): string {
  let safe = value ?? '';
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(safe)) {
    safe = `'${safe}`;
  }
  if (/[",;\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function labelVerificationStatus(status?: string): string {
  switch (status) {
    case 'valid':
      return 'Zweryfikowany (MX OK)';
    case 'risky':
      return 'Ryzykowny / Ograniczony';
    case 'invalid':
      return 'Błędny / Brak MX';
    default:
      return 'Niesprawdzony';
  }
}

export function contactsToCsv(contacts: ExtractedContact[]): string {
  const hasAnyVerification = contacts.some((c) => Boolean(c.verification));
  const header = hasAnyVerification
    ? [
        'Adresat',
        'Stanowisko / Dział',
        'Adres e-mail',
        'Typ',
        'Jakość (MX)',
        'Serwer MX',
        'Źródło nazwy',
        'Strona źródłowa',
      ]
    : ['Adresat', 'Stanowisko / Dział', 'Adres e-mail', 'Typ', 'Źródło nazwy', 'Strona źródłowa'];

  const rows = contacts.map((c) =>
    hasAnyVerification
      ? [
          escapeCsvCell(c.recipientName),
          escapeCsvCell(c.role),
          escapeCsvCell(c.email),
          escapeCsvCell(labelCategory(c.category)),
          escapeCsvCell(
            c.verification
              ? `${labelVerificationStatus(c.verification.status)} (${c.verification.score}/100)`
              : 'Niesprawdzony'
          ),
          escapeCsvCell(c.verification?.mxHosts[0] || ''),
          escapeCsvCell(labelNameSource(c.nameSource)),
          escapeCsvCell(c.sourceUrl),
        ]
      : [
          escapeCsvCell(c.recipientName),
          escapeCsvCell(c.role),
          escapeCsvCell(c.email),
          escapeCsvCell(labelCategory(c.category)),
          escapeCsvCell(labelNameSource(c.nameSource)),
          escapeCsvCell(c.sourceUrl),
        ]
  );
  // UTF-8 BOM + comma (universal standard, BOM fixes Polish diacritics in Excel)
  return `\uFEFF${[header.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n')}`;
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

function escapeVcardField(value: string): string {
  return (value || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .trim();
}

export function contactsToVcard(contacts: ExtractedContact[], siteName?: string): string {
  const cards: string[] = [];
  for (const c of contacts) {
    if (!c.email) continue;
    const fn = c.recipientName.trim() || c.email.split('@')[0] || c.email;
    const parts = fn.split(/\s+/).filter(Boolean);
    const structuredN =
      c.category === 'person' && parts.length >= 2
        ? `${escapeVcardField(parts[parts.length - 1])};${escapeVcardField(parts.slice(0, -1).join(' '))};;;`
        : `;${escapeVcardField(fn)};;;`;

    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${escapeVcardField(fn)}`,
      `N:${structuredN}`,
      `EMAIL;TYPE=INTERNET:${escapeVcardField(c.email)}`,
    ];
    if (c.role.trim()) {
      lines.push(`TITLE:${escapeVcardField(c.role)}`);
    }
    if (siteName?.trim()) {
      lines.push(`ORG:${escapeVcardField(siteName)}`);
    }
    if (c.sourceUrl && isSafeHttpUrl(c.sourceUrl)) {
      lines.push(`URL:${escapeVcardField(c.sourceUrl)}`);
    }
    const noteBits: string[] = [`Typ: ${labelCategory(c.category)}`];
    if (c.verification) {
      noteBits.push(`MX: ${labelVerificationStatus(c.verification.status)} (${c.verification.score}/100)`);
    }
    lines.push(`NOTE:${escapeVcardField(noteBits.join(' | '))}`);
    lines.push('END:VCARD');
    cards.push(lines.join('\r\n'));
  }
  return cards.join('\r\n');
}

export function buildExportFilename(
  siteName: string,
  ext: 'csv' | 'json' | 'pdf' | 'xlsx' | 'svg' | 'md' | 'vcf'
): string {
  const slug = (siteName || 'adresy')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const datePart = new Date().toISOString().slice(0, 10);
  return `adresownik-${slug || 'kontakty'}-${datePart}.${ext}`;
}
