import {
  DEFAULT_CRAWLER_CONFIG,
  type CrawlerConfig,
  type ExtractedContact,
  type ExtractionResult,
  type SavedScanRecord,
  type ScannedPageInfo,
} from '../types.ts';

const STORAGE_KEY = 'adresownik_scan_history_v1';
const CRAWLER_CONFIG_KEY = 'adresownik_crawler_config_v1';
const MAX_HISTORY_ITEMS = 25;

export function loadCrawlerConfig(): CrawlerConfig {
  try {
    const raw = window.localStorage.getItem(CRAWLER_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_CRAWLER_CONFIG };
    const parsed = JSON.parse(raw) as Partial<CrawlerConfig>;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_CRAWLER_CONFIG };
    return {
      ...DEFAULT_CRAWLER_CONFIG,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_CRAWLER_CONFIG };
  }
}

export function saveCrawlerConfig(config: CrawlerConfig): void {
  try {
    window.localStorage.setItem(CRAWLER_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

export function normalizeDomainKey(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withScheme).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function loadScanHistory(): SavedScanRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedScanRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as SavedScanRecord).id === 'string' &&
        Boolean((item as SavedScanRecord).result) &&
        Array.isArray((item as SavedScanRecord).result.contacts)
    );
  } catch {
    return [];
  }
}

function compactRecordForStorage(record: SavedScanRecord): SavedScanRecord {
  return {
    ...record,
    result: {
      ...record.result,
      // Keep up to 1500 pending URLs per saved site so localStorage stays lean
      pendingUrls: record.result.pendingUrls?.slice(0, 1500),
    },
  };
}

export function saveScanHistory(records: SavedScanRecord[]): void {
  const trimmed = records.slice(0, MAX_HISTORY_ITEMS).map(compactRecordForStorage);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // If quota is tight (e.g. very large 1000-page scans), keep fewer older records
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed.slice(0, 6)));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
}

export function findLatestRecordForDomain(
  records: SavedScanRecord[],
  rawUrl: string
): SavedScanRecord | null {
  const key = normalizeDomainKey(rawUrl);
  if (!key) return null;
  for (const rec of records) {
    const recKey = normalizeDomainKey(rec.result.finalUrl || rec.result.targetUrl);
    if (recKey && recKey === key) return rec;
  }
  return null;
}

export function collectDomainCrawlState(
  records: SavedScanRecord[],
  rawUrl: string
): {
  baseRecord: SavedScanRecord | null;
  visitedUrls: string[];
  pendingUrls: string[];
} {
  const key = normalizeDomainKey(rawUrl);
  if (!key) return { baseRecord: null, visitedUrls: [], pendingUrls: [] };

  const matching = records.filter((rec) => {
    const recKey = normalizeDomainKey(rec.result.finalUrl || rec.result.targetUrl);
    return recKey === key;
  });

  if (matching.length === 0) {
    return { baseRecord: null, visitedUrls: [], pendingUrls: [] };
  }

  const visitedSet = new Set<string>();
  const pendingSet = new Set<string>();

  for (const rec of matching) {
    for (const page of rec.result.pagesScanned) {
      if (page.url) visitedSet.add(page.url);
    }
    if (rec.result.finalUrl) visitedSet.add(rec.result.finalUrl);
  }

  // Prefer pendingUrls from the most recent record for this domain first
  for (const rec of matching) {
    for (const url of rec.result.pendingUrls || []) {
      if (!visitedSet.has(url)) pendingSet.add(url);
    }
  }

  return {
    baseRecord: matching[0],
    visitedUrls: Array.from(visitedSet).slice(0, 5000),
    pendingUrls: Array.from(pendingSet).slice(0, 2500),
  };
}

export function mergeExtractionResults(
  previous: ExtractionResult,
  incoming: ExtractionResult
): ExtractionResult {
  const contactMap = new Map<string, ExtractedContact>();
  for (const c of previous.contacts) {
    contactMap.set(c.email, c);
  }
  for (const next of incoming.contacts) {
    const existing = contactMap.get(next.email);
    if (!existing) {
      contactMap.set(next.email, next);
    } else if (
      next.confidence > existing.confidence &&
      next.recipientName.trim().length > 0 &&
      existing.recipientName.trim().length === 0
    ) {
      contactMap.set(next.email, next);
    } else if (!existing.role && next.role) {
      contactMap.set(next.email, { ...existing, role: next.role });
    }
  }

  const mergedContacts = Array.from(contactMap.values()).sort((a, b) => {
    if (a.category === 'person' && b.category !== 'person') return -1;
    if (a.category !== 'person' && b.category === 'person') return 1;
    if (b.confidence !== a.confidence) return b.confidence - a.confidence;
    return a.email.localeCompare(b.email, 'pl');
  });

  const pageMap = new Map<string, ScannedPageInfo>();
  for (const p of previous.pagesScanned) {
    pageMap.set(p.url || p.title, p);
  }
  for (const p of incoming.pagesScanned) {
    pageMap.set(p.url || p.title, p);
  }

  return {
    ...incoming,
    finalUrl: incoming.finalUrl || previous.finalUrl,
    siteName: incoming.siteName || previous.siteName,
    pagesScanned: Array.from(pageMap.values()),
    contacts: mergedContacts,
    pendingUrls: incoming.pendingUrls ?? [],
  };
}

export function upsertScanRecord(
  current: SavedScanRecord[],
  result: ExtractionResult,
  replaceRecordId?: string | null
): { records: SavedScanRecord[]; active: SavedScanRecord } {
  if (replaceRecordId) {
    const exists = current.some((rec) => rec.id === replaceRecordId);
    if (exists) {
      const updated: SavedScanRecord = { id: replaceRecordId, result };
      const rest = current.filter((rec) => rec.id !== replaceRecordId);
      const next = [updated, ...rest].slice(0, MAX_HISTORY_ITEMS);
      saveScanHistory(next);
      return { records: next, active: updated };
    }
  }

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const created: SavedScanRecord = { id, result };
  const next = [created, ...current].slice(0, MAX_HISTORY_ITEMS);
  saveScanHistory(next);
  return { records: next, active: created };
}

export function updateRecordContacts(
  current: SavedScanRecord[],
  recordId: string,
  contacts: ExtractedContact[]
): SavedScanRecord[] {
  const next = current.map((rec) =>
    rec.id === recordId
      ? {
          ...rec,
          result: {
            ...rec.result,
            contacts,
          },
        }
      : rec
  );
  saveScanHistory(next);
  return next;
}
