import {
  DEFAULT_CRAWLER_CONFIG,
  DEFAULT_RECON_CONFIG,
  type CrawlerConfig,
  type ReconConfig,
  type SavedReconRecord,
  type SavedScanRecord,
} from '../types.ts';
import {
  loadCrawlerConfig,
  loadReconConfig,
  loadReconHistory,
  loadScanHistory,
  saveCrawlerConfig,
  saveReconConfig,
  saveReconHistory,
  saveScanHistory,
} from './storage.ts';

export interface AdresownikBackupPayload {
  format: 'adresownik-backup-v1';
  exportedAt: string;
  scanHistory: SavedScanRecord[];
  reconHistory: SavedReconRecord[];
  crawlerConfig?: CrawlerConfig;
  reconConfig?: ReconConfig;
}

export function buildWorkspaceBackupJson(): string {
  const payload: AdresownikBackupPayload = {
    format: 'adresownik-backup-v1',
    exportedAt: new Date().toISOString(),
    scanHistory: loadScanHistory(),
    reconHistory: loadReconHistory(),
    crawlerConfig: loadCrawlerConfig(),
    reconConfig: loadReconConfig(),
  };
  return JSON.stringify(payload, null, 2);
}

export interface BackupImportSummary {
  scansAdded: number;
  reconsAdded: number;
  configsRestored: boolean;
  scanHistory: SavedScanRecord[];
  reconHistory: SavedReconRecord[];
  crawlerConfig: CrawlerConfig;
  reconConfig: ReconConfig;
}

export function importWorkspaceBackupJson(
  rawJson: string,
  mode: 'merge' | 'replace' = 'merge'
): BackupImportSummary {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Plik nie zawiera poprawnego formatu JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Nieprawidłowa struktura pliku kopii zapasowej.');
  }

  const obj = parsed as Partial<AdresownikBackupPayload>;
  if (obj.format !== 'adresownik-backup-v1') {
    throw new Error('Nieznany format pliku. Wybierz kopię wyeksportowaną z aplikacji (adresownik-backup-v1).');
  }

  const incomingScans = Array.isArray(obj.scanHistory)
    ? obj.scanHistory.filter(
        (item): item is SavedScanRecord =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          Boolean(item.result) &&
          Array.isArray(item.result.contacts)
      )
    : [];

  const incomingRecons = Array.isArray(obj.reconHistory)
    ? obj.reconHistory.filter(
        (item): item is SavedReconRecord =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          Boolean(item.result) &&
          Boolean(item.result.business)
      )
    : [];

  const currentScans = mode === 'replace' ? [] : loadScanHistory();
  const currentRecons = mode === 'replace' ? [] : loadReconHistory();

  const scanMap = new Map<string, SavedScanRecord>();
  for (const s of currentScans) scanMap.set(s.id, s);
  let scansAdded = 0;
  for (const s of incomingScans) {
    if (!scanMap.has(s.id)) scansAdded += 1;
    scanMap.set(s.id, s);
  }
  const nextScans = Array.from(scanMap.values()).slice(0, 25);

  const reconMap = new Map<string, SavedReconRecord>();
  for (const r of currentRecons) reconMap.set(r.id, r);
  let reconsAdded = 0;
  for (const r of incomingRecons) {
    if (!reconMap.has(r.id)) reconsAdded += 1;
    reconMap.set(r.id, r);
  }
  const nextRecons = Array.from(reconMap.values()).slice(0, 12);

  saveScanHistory(nextScans);
  saveReconHistory(nextRecons);

  let nextCrawler = loadCrawlerConfig();
  let nextRecon = loadReconConfig();
  let configsRestored = false;

  if (obj.crawlerConfig && typeof obj.crawlerConfig === 'object') {
    nextCrawler = { ...DEFAULT_CRAWLER_CONFIG, ...obj.crawlerConfig };
    if (/adresownik/i.test(nextCrawler.userAgent)) {
      nextCrawler.userAgent = DEFAULT_CRAWLER_CONFIG.userAgent;
    }
    saveCrawlerConfig(nextCrawler);
    configsRestored = true;
  }

  if (obj.reconConfig && typeof obj.reconConfig === 'object') {
    nextRecon = { ...DEFAULT_RECON_CONFIG, ...obj.reconConfig };
    saveReconConfig(nextRecon);
    configsRestored = true;
  }

  return {
    scansAdded,
    reconsAdded,
    configsRestored,
    scanHistory: nextScans,
    reconHistory: nextRecons,
    crawlerConfig: nextCrawler,
    reconConfig: nextRecon,
  };
}
