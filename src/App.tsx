import {
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Globe,
  Loader2,
  Menu,
  Moon,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Sun,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { AppLogo } from './components/AppLogo.tsx';
import { ContactsTable, ContactsTableSkeleton } from './components/ContactsTable.tsx';
import {
  countEnabledCrawlerFeatures,
  CrawlerSettingsPanel,
} from './components/CrawlerSettingsPanel.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { InfoPopover } from './components/InfoPopover.tsx';
import { countEnabledReconModules } from './components/ReconConfigPanel.tsx';
import { ReconView } from './components/ReconView.tsx';
import { type ActiveView, Sidebar } from './components/Sidebar.tsx';
import { SiteFileModal } from './components/SiteFileModal.tsx';
import { evaluateWatchlistRecords, WatchlistView } from './components/WatchlistView.tsx';
import {
  DEFAULT_CRAWLER_CONFIG,
  type CrawlerConfig,
  type DomainReconResult,
  type EmailVerificationInfo,
  type ExtractedContact,
  type ExtractionProgress,
  type ExtractionResult,
  type ExtractionStreamEvent,
  type ReconConfig,
  type ReconProgress,
  type ReconStreamEvent,
  type SavedReconRecord,
  type SavedScanRecord,
  type SiteFileInspectionResult,
  type SiteFileKind,
} from './types.ts';
import type { BackupImportSummary } from './utils/backup.ts';
import {
  buildExportFilename,
  contactsToCsv,
  formatDuration,
  formatHost,
  formatShortPath,
  isSafeHttpUrl,
  triggerFileDownload,
} from './utils/export.ts';
import { SCANNER_OPTION_HELP } from './utils/optionHelp.ts';
import {
  collectDomainCrawlState,
  collectReconDomainState,
  loadCrawlerConfig,
  loadReconConfig,
  loadReconHistory,
  loadScanHistory,
  mergeDomainReconResults,
  mergeExtractionResults,
  normalizeDomainKey,
  saveCrawlerConfig,
  saveReconConfig,
  saveScanHistory,
  updateReconRecordMeta,
  updateRecordContacts,
  upsertReconRecord,
  upsertScanRecord,
} from './utils/storage.ts';
import { APP_VERSION } from './version.ts';

type InputMode = 'url' | 'manual';
type ThemeMode = 'light' | 'dark';

const SUBPAGE_PRESETS = [30, 50, 100, 200, 500, 1000] as const;
const MAX_SUBPAGES_LIMIT = 1000;
const CT_SUBDOMAIN_PRESETS = [10, 20, 50, 100] as const;
const MAX_CT_SUBDOMAINS_LIMIT = 100;
const DEFAULT_CT_SUBDOMAINS_LIMIT = 20;
const THEME_STORAGE_KEY = 'adresownik_theme_v1';

function getRuntimeBasePath(): string {
  if (typeof window !== 'undefined' && window.location?.pathname) {
    const pathname = window.location.pathname;
    if (pathname === '/' || pathname === '/index.html') {
      return '';
    }
    const dir = pathname.endsWith('/')
      ? pathname.replace(/\/+$/, '')
      : pathname.replace(/\/[^/]*$/, '');
    // Single-segment subpath without trailing slash (e.g. /adresownik)
    if (!dir && /^\/[a-zA-Z0-9._-]+$/.test(pathname) && !pathname.includes('.')) {
      return pathname;
    }
    return dir;
  }
  const envBase = (import.meta.env.BASE_URL || '/').replace(/^\.\//, '/').replace(/\/+$/, '');
  return envBase === '.' ? '' : envBase;
}

function apiUrl(endpoint: string): string {
  const base = getRuntimeBasePath();
  return `${base}/api/${endpoint.replace(/^\/+/, '')}`;
}

function formatBackendUnavailableMessage(status?: number, contentType?: string, path?: string): string {
  const endpointHint = path ? ` (${path})` : '';
  if (contentType && /text\/html/i.test(contentType)) {
    return `Serwer zwrócił stronę HTML zamiast API${endpointHint}. Na hostingu nie działa backend Node.js (server.ts) albo serwer WWW nie przekierowuje ścieżki /api/ do aplikacji Node.js.`;
  }
  if (status === 404 || status === 405) {
    return `Brak endpointu API (HTTP ${status}${endpointHint}). Upewnij się, że na hostingu uruchomiony jest serwer Node.js (server.ts), a nie tylko statyczne pliki z folderu dist/.`;
  }
  if (status === 502 || status === 503 || status === 504) {
    return `Serwer pośredniczący (proxy) zwrócił błąd HTTP ${status}${endpointHint}. Sprawdź, czy proces Node.js aplikacji jest uruchomiony i nie przekroczył limitu czasu.`;
  }
  return `Brak połączenia z serwerem analizy${endpointHint}. Jeśli aplikacja została wgrana na hosting, upewnij się, że uruchomiono backend Node.js (server.ts) i przekierowano ruch na port aplikacji.`;
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('scanner');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      if (localStorage.getItem(THEME_STORAGE_KEY) === 'dark') return 'dark';
      if (document.documentElement.classList.contains('dark')) return 'dark';
    } catch {
      // ignore storage errors
    }
    return 'light';
  });
  const [manualPdfLoading, setManualPdfLoading] = useState(false);

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const [inputMode, setInputMode] = useState<InputMode>('url');
  const [urlInput, setUrlInput] = useState('');
  const [crawlSubpages, setCrawlSubpages] = useState(true);
  const [scanCtSubdomains, setScanCtSubdomains] = useState(true);
  const [maxCtSubdomainsInput, setMaxCtSubdomainsInput] = useState(
    String(DEFAULT_CT_SUBDOMAINS_LIMIT)
  );
  const [maxSubpagesInput, setMaxSubpagesInput] = useState('30');
  const [skipVisited, setSkipVisited] = useState(true);
  const [crawlerConfig, setCrawlerConfig] = useState<CrawlerConfig>(() => loadCrawlerConfig());
  const [showCrawlerSettings, setShowCrawlerSettings] = useState(false);

  const handleCrawlerConfigChange = (next: CrawlerConfig) => {
    setCrawlerConfig(next);
    saveCrawlerConfig(next);
  };

  const handleResetCrawlerConfig = () => {
    const fresh = { ...DEFAULT_CRAWLER_CONFIG };
    setCrawlerConfig(fresh);
    saveCrawlerConfig(fresh);
  };

  const enabledFeatureCount = useMemo(
    () => countEnabledCrawlerFeatures(crawlerConfig),
    [crawlerConfig]
  );

  const [manualText, setManualText] = useState('');
  const [manualLabel, setManualLabel] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState<ExtractionProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showScannedPages, setShowScannedPages] = useState(false);

  const [history, setHistory] = useState<SavedScanRecord[]>(() => loadScanHistory());
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);
  const [currentResult, setCurrentResult] = useState<ExtractionResult | null>(null);
  const [verifyingEmails, setVerifyingEmails] = useState(false);

  const [siteFileModalOpen, setSiteFileModalOpen] = useState(false);
  const [siteFileKind, setSiteFileKind] = useState<SiteFileKind>('robots');
  const [siteFileTargetUrl, setSiteFileTargetUrl] = useState('');
  const [siteFileLoading, setSiteFileLoading] = useState(false);
  const [siteFileError, setSiteFileError] = useState<string | null>(null);
  const [siteFileData, setSiteFileData] = useState<SiteFileInspectionResult | null>(null);

  const [reconUrlInput, setReconUrlInput] = useState('');
  const [reconConfig, setReconConfig] = useState<ReconConfig>(() => loadReconConfig());
  const [reconCrawlSubpages, setReconCrawlSubpages] = useState(true);
  const [reconMaxSubpagesInput, setReconMaxSubpagesInput] = useState('30');
  const [reconSkipVisited, setReconSkipVisited] = useState(true);
  const [reconHistory, setReconHistory] = useState<SavedReconRecord[]>(() => loadReconHistory());
  const [reconResult, setReconResult] = useState<DomainReconResult | null>(null);
  const [reconLoading, setReconLoading] = useState(false);
  const [reconPdfLoading, setReconPdfLoading] = useState(false);
  const [includeScannerContactsInPdf, setIncludeScannerContactsInPdf] = useState(true);
  const [reconProgress, setReconProgress] = useState<ReconProgress | null>(null);
  const [reconError, setReconError] = useState<string | null>(null);

  const handleReconConfigChange = (next: ReconConfig) => {
    setReconConfig(next);
    saveReconConfig(next);
  };

  const abortControllerRef = useRef<AbortController | null>(null);
  const siteFileAbortRef = useRef<AbortController | null>(null);
  const reconAbortRef = useRef<AbortController | null>(null);
  const siteFileCacheRef = useRef<Map<string, SiteFileInspectionResult>>(new Map());
  const latestPartialRef = useRef<ExtractionResult | null>(null);
  const latestReconPartialRef = useRef<DomainReconResult | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      siteFileAbortRef.current?.abort();
      reconAbortRef.current?.abort();
    };
  }, []);

  const parsedSubpages = useMemo(() => {
    const n = parseInt(maxSubpagesInput, 10);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(MAX_SUBPAGES_LIMIT, n);
  }, [maxSubpagesInput]);

  const parsedCtSubdomains = useMemo(() => {
    const n = parseInt(maxCtSubdomainsInput, 10);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(MAX_CT_SUBDOMAINS_LIMIT, n);
  }, [maxCtSubdomainsInput]);

  const parsedReconSubpages = useMemo(() => {
    const n = parseInt(reconMaxSubpagesInput, 10);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(MAX_SUBPAGES_LIMIT, n);
  }, [reconMaxSubpagesInput]);

  // Detect whether the typed domain already has previously scanned pages in history
  const existingDomainState = useMemo(() => {
    return collectDomainCrawlState(history, urlInput);
  }, [history, urlInput]);

  const existingReconDomainState = useMemo(() => {
    return collectReconDomainState(reconHistory, reconUrlInput);
  }, [reconHistory, reconUrlInput]);

  const stats = useMemo(() => {
    if (!currentResult) return null;
    const total = currentResult.contacts.length;
    const withName = currentResult.contacts.filter((c) => c.recipientName.trim().length > 0).length;
    const people = currentResult.contacts.filter((c) => c.category === 'person').length;
    const departments = currentResult.contacts.filter((c) => c.category === 'department').length;
    const pendingCount = currentResult.pendingUrls?.length ?? 0;
    return { total, withName, people, departments, pendingCount };
  }, [currentResult]);

  // Match scanner e-mail contacts belonging to the same domain as the current Recon report
  const matchedScannerContactsForRecon = useMemo<ExtractedContact[]>(() => {
    if (!reconResult) return [];
    const targetKey = normalizeDomainKey(
      reconResult.finalUrl || reconResult.targetUrl || reconResult.hostname
    );
    if (!targetKey || targetKey === 'wklejona-tresc.local') return [];

    const byEmail = new Map<string, ExtractedContact>();
    const collectFrom = (res: ExtractionResult | null | undefined) => {
      if (!res || !Array.isArray(res.contacts)) return;
      const key = normalizeDomainKey(res.finalUrl || res.targetUrl);
      if (!key || key !== targetKey) return;
      for (const contact of res.contacts) {
        const emailKey = contact.email.trim().toLowerCase();
        if (!emailKey) continue;
        const existing = byEmail.get(emailKey);
        if (!existing) {
          byEmail.set(emailKey, contact);
        } else {
          byEmail.set(emailKey, {
            ...existing,
            recipientName: existing.recipientName || contact.recipientName,
            role: existing.role || contact.role,
            verification: existing.verification || contact.verification,
          });
        }
      }
    };

    collectFrom(currentResult);
    for (const rec of history) {
      collectFrom(rec.result);
    }

    return Array.from(byEmail.values());
  }, [reconResult, currentResult, history]);

  const activeReconRecord = useMemo<SavedReconRecord | null>(() => {
    if (!reconResult) return null;
    const targetKey = normalizeDomainKey(
      reconResult.finalUrl || reconResult.targetUrl || reconResult.hostname
    );
    if (!targetKey) return null;
    return (
      reconHistory.find(
        (rec) =>
          normalizeDomainKey(rec.result.finalUrl || rec.result.targetUrl || rec.result.hostname) ===
          targetKey
      ) || null
    );
  }, [reconResult, reconHistory]);

  const activeReconPreviousSnapshots = useMemo<DomainReconResult[]>(() => {
    return activeReconRecord?.previousSnapshots || [];
  }, [activeReconRecord]);

  const watchlistSummary = useMemo(() => {
    const rows = evaluateWatchlistRecords(reconHistory);
    let alertCount = 0;
    let criticalCount = 0;
    for (const row of rows) {
      if (row.overallStatus === 'critical') {
        criticalCount += 1;
        alertCount += 1;
      } else if (row.overallStatus === 'warning') {
        alertCount += 1;
      }
    }
    return { alertCount, criticalCount };
  }, [reconHistory]);

  const handleUpdateActiveReconMeta = (next: { tags?: string[]; notes?: string }) => {
    if (!activeReconRecord) return;
    setReconHistory((prev) => updateReconRecordMeta(prev, activeReconRecord.id, next));
  };

  const handleBackupImported = (summary: BackupImportSummary) => {
    setHistory(summary.scanHistory);
    setReconHistory(summary.reconHistory);
    setCrawlerConfig(summary.crawlerConfig);
    setReconConfig(summary.reconConfig);
  };

  const commitFinalResult = (result: ExtractionResult, replaceRecordId?: string | null) => {
    setHistory((prev) => {
      const { records, active } = upsertScanRecord(prev, result, replaceRecordId);
      setActiveRecordId(active.id);
      return records;
    });
    setCurrentResult(result);
  };

  const executeUrlExtraction = async (
    targetUrl: string,
    opts?: {
      crawl?: boolean;
      maxSubpages?: number;
      skipVisitedOverride?: boolean;
    }
  ) => {
    const trimmed = targetUrl.trim();
    if (!trimmed) {
      setErrorMessage('Wpisz adres WWW strony, którą chcesz przeskanować.');
      return;
    }

    const effectiveCrawl = opts?.crawl !== undefined ? opts.crawl : crawlSubpages;
    const effectiveMax = effectiveCrawl
      ? Math.max(
          0,
          Math.min(
            MAX_SUBPAGES_LIMIT,
            opts?.maxSubpages !== undefined ? opts.maxSubpages : parsedSubpages
          )
        )
      : 0;
    const effectiveSkipVisited =
      opts?.skipVisitedOverride !== undefined ? opts.skipVisitedOverride : skipVisited;

    // Gather already-scanned URLs and pending queue for this domain when incremental mode is enabled
    const domainState = effectiveSkipVisited
      ? collectDomainCrawlState(history, trimmed)
      : { baseRecord: null, visitedUrls: [], pendingUrls: [] };

    const baseRecord = domainState.baseRecord;
    const isResuming = Boolean(effectiveSkipVisited && baseRecord);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    latestPartialRef.current = isResuming && baseRecord ? baseRecord.result : null;

    setIsLoading(true);
    setErrorMessage(null);
    setShowScannedPages(false);
    setActiveView('scanner');
    if (isResuming && baseRecord) {
      setActiveRecordId(baseRecord.id);
      setCurrentResult(baseRecord.result);
    } else {
      setActiveRecordId(null);
      setCurrentResult(null);
    }

    setProgress({
      scannedPages: 0,
      targetPages: isResuming
        ? Math.max(1, Math.min(effectiveMax, domainState.pendingUrls.length || effectiveMax))
        : 1 + effectiveMax,
      discoveredQueue: domainState.pendingUrls.length,
      batchIndex: 0,
      batchSize: 5,
      emailsFound: isResuming && baseRecord ? baseRecord.result.contacts.length : 0,
      namedFound:
        isResuming && baseRecord
          ? baseRecord.result.contacts.filter((c) => c.recipientName.trim()).length
          : 0,
      currentUrls: [trimmed],
      elapsedMs: 0,
      phase: isResuming && domainState.pendingUrls.length > 0 ? 'batch' : 'entry',
    });

    let receivedDone = false;

    const combineWithBase = (incoming: ExtractionResult): ExtractionResult => {
      if (isResuming && baseRecord) {
        return mergeExtractionResults(baseRecord.result, incoming);
      }
      return incoming;
    };

    const requestPayload = {
      url: trimmed,
      crawlSubpages: effectiveCrawl,
      maxSubpages: effectiveMax,
      scanCtSubdomains,
      maxCtSubdomains: scanCtSubdomains
        ? Math.max(1, parsedCtSubdomains || DEFAULT_CT_SUBDOMAINS_LIMIT)
        : 0,
      excludeUrls: effectiveSkipVisited ? domainState.visitedUrls : [],
      seedUrls: effectiveSkipVisited ? domainState.pendingUrls : [],
      crawlerConfig,
    };

    const tryFallbackExtract = async (): Promise<boolean> => {
      const fallbackUrl = apiUrl('extract');
      try {
        const res = await fetch(fallbackUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(requestPayload),
        });
        const ct = res.headers.get('content-type') || '';
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          setErrorMessage(
            errPayload.error || formatBackendUnavailableMessage(res.status, ct, fallbackUrl)
          );
          return true;
        }
        if (/text\/html/i.test(ct) || !/json/i.test(ct)) {
          setErrorMessage(formatBackendUnavailableMessage(res.status, ct, fallbackUrl));
          return true;
        }
        const data = (await res.json()) as ExtractionResult;
        receivedDone = true;
        const combined = combineWithBase(data);
        commitFinalResult(combined, isResuming && baseRecord ? baseRecord.id : null);
        return true;
      } catch (fallbackErr) {
        if (fallbackErr instanceof Error && fallbackErr.name === 'AbortError') {
          throw fallbackErr;
        }
        return false;
      }
    };

    const streamUrl = apiUrl('extract-stream');
    let streamErrorReported = false;

    try {
      const response = await fetch(streamUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(requestPayload),
      });
      const responseCt = response.headers.get('content-type') || '';

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        if (errPayload.error) {
          setErrorMessage(errPayload.error);
          return;
        }
        // Some proxies reject streaming endpoints; try classic JSON endpoint once
        if (response.status >= 500 || response.status === 405) {
          const handled = await tryFallbackExtract();
          if (handled) return;
        }
        setErrorMessage(formatBackendUnavailableMessage(response.status, responseCt, streamUrl));
        return;
      }

      if (/text\/html/i.test(responseCt)) {
        setErrorMessage(formatBackendUnavailableMessage(response.status, responseCt, streamUrl));
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        const handled = await tryFallbackExtract();
        if (!handled) {
          setErrorMessage('Przeglądarka nie obsługuje strumieniowego odczytu wyników.');
        }
        return;
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          let event: ExtractionStreamEvent;
          try {
            event = JSON.parse(line) as ExtractionStreamEvent;
          } catch {
            continue;
          }

          if (event.type === 'progress') {
            setProgress(event.progress);
            if (event.partialResult) {
              const combined = combineWithBase(event.partialResult);
              latestPartialRef.current = combined;
              setCurrentResult(combined);
            }
          } else if (event.type === 'done') {
            receivedDone = true;
            const combined = combineWithBase(event.result);
            commitFinalResult(combined, isResuming && baseRecord ? baseRecord.id : null);
          } else if (event.type === 'error') {
            streamErrorReported = true;
            setErrorMessage(event.error);
          }
        }
      }

      const trailing = buffer.trim();
      if (trailing && !receivedDone) {
        try {
          const event = JSON.parse(trailing) as ExtractionStreamEvent;
          if (event.type === 'done') {
            receivedDone = true;
            const combined = combineWithBase(event.result);
            commitFinalResult(combined, isResuming && baseRecord ? baseRecord.id : null);
          } else if (event.type === 'error') {
            streamErrorReported = true;
            setErrorMessage(event.error);
          }
        } catch {
          // ignore partial trailing fragment
        }
      }

      // Stream ended cleanly on proxy/CDN without delivering a 'done' or 'error' event
      if (!receivedDone && !streamErrorReported) {
        const handled = await tryFallbackExtract();
        if (!handled) {
          setErrorMessage(formatBackendUnavailableMessage(undefined, undefined, streamUrl));
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        const partial = latestPartialRef.current;
        if (partial && !receivedDone) {
          const stoppedResult: ExtractionResult = {
            ...partial,
            stoppedEarly: true,
            warnings: [
              `Skanowanie zostało zatrzymane przez użytkownika. Zachowano wszystkie zebrane dotąd adresy (${partial.contacts.length}) oraz kolejkę pozostałych podstron.`,
              ...partial.warnings,
            ],
          };
          commitFinalResult(stoppedResult, isResuming && baseRecord ? baseRecord.id : null);
        }
      } else {
        // Proxy/CDN often breaks NDJSON chunked streams; automatically fall back to non-streaming /api/extract
        const handled = await tryFallbackExtract().catch(() => false);
        if (!handled) {
          setErrorMessage(formatBackendUnavailableMessage(undefined, undefined, streamUrl));
        }
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsLoading(false);
      setProgress(null);
    }
  };

  const handleStopScan = () => {
    abortControllerRef.current?.abort();
  };

  const handleUrlSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeUrlExtraction(urlInput);
  };

  const handleContinueNextBatch = () => {
    if (!currentResult) return;
    const target = currentResult.finalUrl || currentResult.targetUrl;
    if (!target) return;
    setUrlInput(target);
    setCrawlSubpages(true);
    setSkipVisited(true);
    void executeUrlExtraction(target, {
      crawl: true,
      maxSubpages: Math.max(1, parsedSubpages || 30),
      skipVisitedOverride: true,
    });
  };

  const handleFreshRescan = () => {
    const target = urlInput.trim() || currentResult?.finalUrl || currentResult?.targetUrl || '';
    if (!target) return;
    setUrlInput(target);
    void executeUrlExtraction(target, { skipVisitedOverride: false });
  };

  const handleManualSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) {
      setErrorMessage('Wklej treść strony lub kod HTML, aby wyciągnąć adresy e-mail.');
      return;
    }

    setIsLoading(true);
    setProgress(null);
    setErrorMessage(null);
    setShowScannedPages(false);
    setActiveView('scanner');

    try {
      const response = await fetch(apiUrl('extract-manual'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: manualText,
          label: manualLabel.trim() || 'Wklejony tekst / HTML',
        }),
      });

      const data = (await response.json()) as ExtractionResult & { error?: string };
      if (!response.ok) {
        setErrorMessage(data.error || 'Nie udało się przeanalizować wklejonej treści.');
        return;
      }

      commitFinalResult(data);
    } catch {
      setErrorMessage('Wystąpił błąd podczas analizy wklejonej treści.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectRecord = (record: SavedScanRecord) => {
    if (isLoading) abortControllerRef.current?.abort();
    setActiveRecordId(record.id);
    setCurrentResult(record.result);
    if (record.result.finalUrl) {
      setUrlInput(record.result.targetUrl);
    }
    setErrorMessage(null);
    setShowScannedPages(false);
    setActiveView('scanner');
  };

  const handleDeleteRecord = (id: string) => {
    const next = history.filter((item) => item.id !== id);
    setHistory(next);
    saveScanHistory(next);
    if (activeRecordId === id) {
      setActiveRecordId(null);
      setCurrentResult(null);
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveScanHistory([]);
    setActiveRecordId(null);
    setCurrentResult(null);
  };

  const handleUpdateContact = (
    email: string,
    updates: { recipientName: string; role: string }
  ) => {
    if (!currentResult) return;
    const updatedContacts = currentResult.contacts.map((c) =>
      c.email === email
        ? {
            ...c,
            recipientName: updates.recipientName,
            role: updates.role,
          }
        : c
    );
    const updatedResult: ExtractionResult = {
      ...currentResult,
      contacts: updatedContacts,
    };
    setCurrentResult(updatedResult);
    if (activeRecordId) {
      setHistory((prev) => updateRecordContacts(prev, activeRecordId, updatedContacts));
    }
  };

  const handleVerifyEmails = async () => {
    if (!currentResult || currentResult.contacts.length === 0 || verifyingEmails) return;
    setVerifyingEmails(true);
    setErrorMessage(null);
    try {
      const emails = currentResult.contacts.map((c) => c.email);
      const response = await fetch(apiUrl('verify-emails'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emails }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        results?: Record<string, EmailVerificationInfo>;
        error?: string;
      };

      if (!response.ok || !payload.results) {
        setErrorMessage(
          payload.error || 'Nie udało się zweryfikować jakości adresów e-mail (błąd DNS).'
        );
        return;
      }

      const verifiedMap = payload.results;
      const updatedContacts = currentResult.contacts.map((c) => {
        const info = verifiedMap[c.email.trim().toLowerCase()];
        return info ? { ...c, verification: info } : c;
      });

      const updatedResult: ExtractionResult = {
        ...currentResult,
        contacts: updatedContacts,
      };
      setCurrentResult(updatedResult);
      if (activeRecordId) {
        setHistory((prev) => updateRecordContacts(prev, activeRecordId, updatedContacts));
      }
    } catch {
      setErrorMessage('Brak połączenia z serwerem podczas weryfikacji MX adresów e-mail.');
    } finally {
      setVerifyingEmails(false);
    }
  };

  const handleDownloadReconPdf = async (report: DomainReconResult | null) => {
    if (!report || reconPdfLoading) return;
    setReconPdfLoading(true);
    setReconError(null);
    try {
      const contactsToInclude =
        includeScannerContactsInPdf && matchedScannerContactsForRecon.length > 0
          ? matchedScannerContactsForRecon
          : [];

      const response = await fetch(apiUrl('recon-pdf'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          result: report,
          contacts: contactsToInclude,
          tags: activeReconRecord?.tags || [],
          notes: activeReconRecord?.notes || '',
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        setReconError(errPayload.error || 'Nie udało się wygenerować raportu PDF.');
        return;
      }

      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      const prefix =
        contactsToInclude.length > 0
          ? `raport-osint-kontakty-${report.hostname}`
          : `rekonesans-${report.hostname}`;
      link.download = buildExportFilename(prefix, 'pdf');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadUrl);
    } catch {
      setReconError('Brak połączenia z serwerem podczas generowania pliku PDF.');
    } finally {
      setReconPdfLoading(false);
    }
  };

  const handleDownloadManualPdf = async () => {
    if (manualPdfLoading) return;
    setManualPdfLoading(true);
    try {
      const response = await fetch(apiUrl('manual-pdf'));
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        const msg = errPayload.error || 'Nie udało się wygenerować instrukcji obsługi PDF.';
        if (activeView === 'recon') setReconError(msg);
        else setErrorMessage(msg);
        return;
      }

      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `adresownik-instrukcja-obslugi-v${APP_VERSION}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadUrl);
    } catch {
      const msg = 'Brak połączenia z serwerem podczas pobierania instrukcji obsługi PDF.';
      if (activeView === 'recon') setReconError(msg);
      else setErrorMessage(msg);
    } finally {
      setManualPdfLoading(false);
    }
  };

  const handleTopBarExport = () => {
    if (activeView === 'recon') {
      void handleDownloadReconPdf(reconResult);
      return;
    }
    if (!currentResult || currentResult.contacts.length === 0) return;
    const csv = contactsToCsv(currentResult.contacts);
    triggerFileDownload(
      csv,
      buildExportFilename(currentResult.siteName, 'csv'),
      'text/csv;charset=utf-8;'
    );
  };

  const handleSelectView = (nextView: ActiveView) => {
    if (nextView === 'recon' && !reconUrlInput.trim()) {
      const candidate = urlInput.trim() || currentResult?.finalUrl || currentResult?.targetUrl || '';
      if (candidate) setReconUrlInput(candidate);
    }
    setActiveView(nextView);
  };

  const handleGoHome = () => {
    setActiveView('scanner');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const commitReconResult = (result: DomainReconResult, replaceRecordId?: string | null) => {
    setReconHistory((prev) => {
      const { records } = upsertReconRecord(prev, result, replaceRecordId);
      return records;
    });
    setReconResult(result);
  };

  const handleReconCustomSubpageChange = (rawValue: string) => {
    if (rawValue === '') {
      setReconMaxSubpagesInput('');
      return;
    }
    const digitsOnly = rawValue.replace(/[^\d]/g, '');
    if (!digitsOnly) {
      setReconMaxSubpagesInput('');
      return;
    }
    const clamped = Math.min(MAX_SUBPAGES_LIMIT, parseInt(digitsOnly, 10));
    setReconMaxSubpagesInput(String(clamped));
  };

  const handleRunRecon = async (
    rawTarget: string,
    opts?: {
      crawl?: boolean;
      maxSubpages?: number;
      skipVisitedOverride?: boolean;
    }
  ) => {
    const target = rawTarget.trim();
    if (!target) {
      setReconError('Wpisz adres WWW domeny, którą chcesz sprawdzić.');
      return;
    }

    const enabledCount = countEnabledReconModules(reconConfig);
    if (enabledCount === 0) {
      setReconError('Przełącz przynajmniej jedną opcję rekonesansu na TAK.');
      return;
    }

    const effectiveCrawl = opts?.crawl !== undefined ? opts.crawl : reconCrawlSubpages;
    const effectiveMax = effectiveCrawl
      ? Math.max(
          0,
          Math.min(
            MAX_SUBPAGES_LIMIT,
            opts?.maxSubpages !== undefined ? opts.maxSubpages : parsedReconSubpages
          )
        )
      : 0;
    const effectiveSkipVisited =
      opts?.skipVisitedOverride !== undefined ? opts.skipVisitedOverride : reconSkipVisited;

    const domainState = effectiveSkipVisited
      ? collectReconDomainState(reconHistory, target)
      : { baseRecord: null, visitedUrls: [], pendingUrls: [] };

    const baseRecord = domainState.baseRecord;
    const isResuming = Boolean(effectiveSkipVisited && baseRecord);

    // When resuming an existing domain with a pending subpage queue, avoid re-running already completed
    // external OSINT modules unless the user newly turned them on — focus on crawling the next subpage batch!
    let effectiveReconConfig: ReconConfig = reconConfig;
    if (isResuming && baseRecord && effectiveCrawl && domainState.pendingUrls.length > 0) {
      const prevMods = baseRecord.result.enabledModules;
      const continuationConfig: ReconConfig = {
        screenshot: reconConfig.screenshot && !prevMods.screenshot,
        business: reconConfig.business,
        registries: reconConfig.registries,
        publicFiles: reconConfig.publicFiles && !prevMods.publicFiles,
        httpAndTech: reconConfig.httpAndTech && !prevMods.httpAndTech,
        dns: reconConfig.dns && !prevMods.dns,
        tls: reconConfig.tls && !prevMods.tls,
        rdapDomain: reconConfig.rdapDomain && !prevMods.rdapDomain,
        network: reconConfig.network && !prevMods.network,
        ctSubdomains: reconConfig.ctSubdomains && !prevMods.ctSubdomains,
        wayback: reconConfig.wayback && !prevMods.wayback,
        ecosystem: reconConfig.ecosystem && !prevMods.ecosystem,
        emailIntel: reconConfig.emailIntel && !prevMods.emailIntel,
        saasAndTracking: reconConfig.saasAndTracking && !prevMods.saasAndTracking,
        documentMeta: reconConfig.documentMeta && !prevMods.documentMeta,
        reputation: reconConfig.reputation && !prevMods.reputation,
        activeSubdomains: reconConfig.activeSubdomains && !prevMods.activeSubdomains,
        dpoAndPrivacy: reconConfig.dpoAndPrivacy && !prevMods.dpoAndPrivacy,
        githubIntel: reconConfig.githubIntel && !prevMods.githubIntel,
        bankingAndLegal: reconConfig.bankingAndLegal,
        commsAndTeam: reconConfig.commsAndTeam,
        tlsAndMailAudit: reconConfig.tlsAndMailAudit && !prevMods.tlsAndMailAudit,
        cloudAndCms: reconConfig.cloudAndCms && !prevMods.cloudAndCms,
        officeAndExif: reconConfig.officeAndExif && !prevMods.officeAndExif,
        reverseOsint: reconConfig.reverseOsint && !prevMods.reverseOsint,
        securityScorecard: reconConfig.securityScorecard,
        exposureAndSecrets: reconConfig.exposureAndSecrets && !prevMods.exposureAndSecrets,
        extendedDns: reconConfig.extendedDns && !prevMods.extendedDns,
        linksAndHygiene: reconConfig.linksAndHygiene && !prevMods.linksAndHygiene,
      };
      if (countEnabledReconModules(continuationConfig) > 0) {
        effectiveReconConfig = continuationConfig;
      }
    }

    const effectiveEnabledCount = countEnabledReconModules(effectiveReconConfig);

    reconAbortRef.current?.abort();
    const controller = new AbortController();
    reconAbortRef.current = controller;
    latestReconPartialRef.current = isResuming && baseRecord ? baseRecord.result : null;

    setReconLoading(true);
    setReconError(null);
    if (isResuming && baseRecord) {
      setReconResult(baseRecord.result);
    }

    setReconProgress({
      completedSteps: 0,
      totalSteps: effectiveEnabledCount,
      percent: 5,
      currentStepLabel:
        isResuming && domainState.pendingUrls.length > 0
          ? 'Wznawianie przeszukiwania kolejnej serii podstron...'
          : 'Łączenie z domeną i uruchamianie wybranych modułów...',
      completedLabels: [],
      elapsedMs: 0,
      crawlQueueSize: domainState.pendingUrls.length,
    });

    let receivedDone = false;

    const combineWithBase = (incoming: DomainReconResult): DomainReconResult => {
      if (isResuming && baseRecord) {
        return mergeDomainReconResults(baseRecord.result, incoming);
      }
      return incoming;
    };

    const reconPayload = {
      url: target,
      userAgent: crawlerConfig.customUserAgentEnabled ? crawlerConfig.userAgent : undefined,
      config: effectiveReconConfig,
      crawlSubpages: effectiveCrawl,
      maxSubpages: effectiveMax,
      excludeUrls: effectiveSkipVisited ? domainState.visitedUrls : [],
      seedUrls: effectiveSkipVisited ? domainState.pendingUrls : [],
      crawlerConfig,
    };

    const tryFallbackRecon = async (): Promise<boolean> => {
      const fallbackUrl = apiUrl('recon');
      try {
        const res = await fetch(fallbackUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify(reconPayload),
        });
        const ct = res.headers.get('content-type') || '';
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          setReconError(
            errPayload.error || formatBackendUnavailableMessage(res.status, ct, fallbackUrl)
          );
          return true;
        }
        if (/text\/html/i.test(ct) || !/json/i.test(ct)) {
          setReconError(formatBackendUnavailableMessage(res.status, ct, fallbackUrl));
          return true;
        }
        const data = (await res.json()) as DomainReconResult;
        receivedDone = true;
        const combined = combineWithBase(data);
        commitReconResult(combined, isResuming && baseRecord ? baseRecord.id : null);
        return true;
      } catch (fallbackErr) {
        if (fallbackErr instanceof Error && fallbackErr.name === 'AbortError') {
          throw fallbackErr;
        }
        return false;
      }
    };

    const reconStreamUrl = apiUrl('recon-stream');
    let reconErrorReported = false;

    try {
      const response = await fetch(reconStreamUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(reconPayload),
      });
      const responseCt = response.headers.get('content-type') || '';

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        if (errPayload.error) {
          setReconError(errPayload.error);
          return;
        }
        if (response.status >= 500 || response.status === 405) {
          const handled = await tryFallbackRecon();
          if (handled) return;
        }
        setReconError(formatBackendUnavailableMessage(response.status, responseCt, reconStreamUrl));
        return;
      }

      if (/text\/html/i.test(responseCt)) {
        setReconError(formatBackendUnavailableMessage(response.status, responseCt, reconStreamUrl));
        return;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        const handled = await tryFallbackRecon();
        if (!handled) {
          setReconError('Przeglądarka nie obsługuje strumieniowego odczytu wyników.');
        }
        return;
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          let event: ReconStreamEvent;
          try {
            event = JSON.parse(line) as ReconStreamEvent;
          } catch {
            continue;
          }

          if (event.type === 'progress') {
            setReconProgress(event.progress);
            if (event.partialResult) {
              const combined = combineWithBase(event.partialResult);
              latestReconPartialRef.current = combined;
              setReconResult(combined);
            }
          } else if (event.type === 'done') {
            receivedDone = true;
            const combined = combineWithBase(event.result);
            commitReconResult(combined, isResuming && baseRecord ? baseRecord.id : null);
          } else if (event.type === 'error') {
            reconErrorReported = true;
            setReconError(event.error);
          }
        }
      }

      const trailing = buffer.trim();
      if (trailing && !receivedDone) {
        try {
          const event = JSON.parse(trailing) as ReconStreamEvent;
          if (event.type === 'done') {
            receivedDone = true;
            const combined = combineWithBase(event.result);
            commitReconResult(combined, isResuming && baseRecord ? baseRecord.id : null);
          } else if (event.type === 'error') {
            reconErrorReported = true;
            setReconError(event.error);
          }
        } catch {
          // ignore trailing fragment
        }
      }

      if (!receivedDone && !reconErrorReported) {
        const handled = await tryFallbackRecon();
        if (!handled) {
          setReconError(formatBackendUnavailableMessage(undefined, undefined, reconStreamUrl));
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        const partial = latestReconPartialRef.current;
        if (partial && !receivedDone) {
          const stoppedResult: DomainReconResult = {
            ...partial,
            stoppedEarly: true,
            warnings: [
              `Rekonesans został zatrzymany przez użytkownika. Zachowano wszystkie zebrane dotąd dane (${partial.business.phones.length} tel., ${partial.business.identifiers.nip.length} NIP) oraz kolejkę pozostałych podstron.`,
              ...(partial.warnings || []),
            ],
          };
          commitReconResult(stoppedResult, isResuming && baseRecord ? baseRecord.id : null);
        }
        return;
      }
      const handled = await tryFallbackRecon().catch(() => false);
      if (!handled) {
        setReconError(formatBackendUnavailableMessage(undefined, undefined, reconStreamUrl));
      }
    } finally {
      if (reconAbortRef.current === controller) {
        reconAbortRef.current = null;
      }
      setReconLoading(false);
      setReconProgress(null);
    }
  };

  const handleContinueReconNextBatch = () => {
    const target = reconResult?.finalUrl || reconResult?.targetUrl || reconUrlInput.trim();
    if (!target) return;
    setReconUrlInput(target);
    setReconCrawlSubpages(true);
    setReconSkipVisited(true);
    void handleRunRecon(target, {
      crawl: true,
      maxSubpages: Math.max(1, parsedReconSubpages || 30),
      skipVisitedOverride: true,
    });
  };

  const handleFreshReconRescan = () => {
    const target = reconUrlInput.trim() || reconResult?.finalUrl || reconResult?.targetUrl || '';
    if (!target) return;
    setReconUrlInput(target);
    void handleRunRecon(target, { skipVisitedOverride: false });
  };

  const handleStopRecon = () => {
    reconAbortRef.current?.abort();
  };

  const handleRunManualRecon = async (
    content: string,
    label: string,
    checkRegistries: boolean
  ) => {
    if (!content.trim()) {
      setReconError(
        'Wklej treść strony lub kod HTML, aby wyciągnąć numery telefonów, NIP, REGON i KRS.'
      );
      return;
    }

    reconAbortRef.current?.abort();
    const controller = new AbortController();
    reconAbortRef.current = controller;

    const effectiveLabel =
      label.trim() || reconUrlInput.trim() || reconResult?.hostname || 'Wklejona treść / HTML';

    setReconLoading(true);
    setReconError(null);
    setReconProgress({
      completedSteps: 0,
      totalSteps: checkRegistries ? 2 : 1,
      percent: 25,
      currentStepLabel: checkRegistries
        ? 'Analiza wklejonej treści i weryfikacja NIP / KRS / VAT-EU w rejestrach...'
        : 'Analiza wklejonej treści (telefony, NIP, REGON, KRS, adresy)...',
      completedLabels: [],
      elapsedMs: 0,
    });

    try {
      const response = await fetch(apiUrl('recon-manual'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          content,
          label: effectiveLabel,
          checkRegistries,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as DomainReconResult & {
        error?: string;
      };
      if (!response.ok) {
        setReconError(data.error || 'Nie udało się przeanalizować wklejonej treści.');
        return;
      }

      const incomingKey = normalizeDomainKey(
        data.finalUrl || data.targetUrl || data.hostname || effectiveLabel
      );
      const currentKey = reconResult
        ? normalizeDomainKey(reconResult.finalUrl || reconResult.targetUrl || reconResult.hostname)
        : '';

      if (
        reconResult &&
        incomingKey &&
        currentKey &&
        incomingKey === currentKey &&
        !data.finalUrl.startsWith('https://wklejona-tresc.local')
      ) {
        const merged = mergeDomainReconResults(reconResult, data);
        merged.pendingUrls = reconResult.pendingUrls ?? [];
        commitReconResult(merged);
      } else {
        commitReconResult(data);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setReconError('Brak połączenia z serwerem podczas analizy wklejonej treści.');
    } finally {
      if (reconAbortRef.current === controller) {
        reconAbortRef.current = null;
      }
      setReconLoading(false);
      setReconProgress(null);
    }
  };

  const handleSendToEmailScanner = (targetUrl: string) => {
    setInputMode('url');
    setUrlInput(targetUrl);
    setActiveView('scanner');
    setErrorMessage(null);
  };

  const handleOpenReconFromWatchlist = (record: SavedReconRecord) => {
    setReconResult(record.result);
    setReconUrlInput(record.result.finalUrl || record.result.targetUrl || record.result.hostname);
    setReconError(null);
    setActiveView('recon');
  };

  const handleRescanFromWatchlist = (targetUrl: string) => {
    setReconUrlInput(targetUrl);
    setActiveView('recon');
    void handleRunRecon(targetUrl, { skipVisitedOverride: false });
  };

  const inspectableTargetUrl = useMemo(() => {
    const typed = urlInput.trim();
    if (typed) return typed;
    return currentResult?.finalUrl || currentResult?.targetUrl || '';
  }, [urlInput, currentResult]);

  const fetchSiteFile = async (file: SiteFileKind, rawTarget: string, forceRefresh = false) => {
    const target = rawTarget.trim();
    if (!target) {
      setErrorMessage('Wpisz adres WWW strony, aby sprawdzić zawartość robots.txt lub security.txt.');
      return;
    }

    setSiteFileModalOpen(true);
    setSiteFileKind(file);
    setSiteFileTargetUrl(target);
    setSiteFileError(null);

    const cacheKey = `${formatHost(target).toLowerCase()}|${file}`;
    if (!forceRefresh) {
      const cached = siteFileCacheRef.current.get(cacheKey);
      if (cached) {
        setSiteFileData(cached);
        setSiteFileLoading(false);
        return;
      }
    }

    siteFileAbortRef.current?.abort();
    const controller = new AbortController();
    siteFileAbortRef.current = controller;

    setSiteFileLoading(true);
    setSiteFileData(null);

    try {
      const response = await fetch(apiUrl('inspect-site-file'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          url: target,
          file,
          userAgent: crawlerConfig.customUserAgentEnabled ? crawlerConfig.userAgent : undefined,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as SiteFileInspectionResult & {
        error?: string;
      };

      if (!response.ok) {
        setSiteFileError(payload.error || `Nie udało się pobrać pliku ${file === 'robots' ? 'robots.txt' : 'security.txt'}.`);
        return;
      }

      siteFileCacheRef.current.set(cacheKey, payload);
      setSiteFileData(payload);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setSiteFileError('Brak połączenia z serwerem podczas pobierania pliku.');
    } finally {
      if (siteFileAbortRef.current === controller) {
        siteFileAbortRef.current = null;
      }
      setSiteFileLoading(false);
    }
  };

  const handleOpenSiteFile = (file: SiteFileKind, explicitUrl?: string) => {
    const target = (explicitUrl ?? inspectableTargetUrl).trim();
    void fetchSiteFile(file, target, false);
  };

  const handleSampleTest = () => {
    const sampleUrl = 'https://www.ietf.org/contact/';
    setInputMode('url');
    setUrlInput(sampleUrl);
    setCrawlSubpages(true);
    setMaxSubpagesInput('30');
    void executeUrlExtraction(sampleUrl, { crawl: true, maxSubpages: 30 });
  };

  const handleCustomSubpageChange = (rawValue: string) => {
    if (rawValue === '') {
      setMaxSubpagesInput('');
      return;
    }
    const digitsOnly = rawValue.replace(/[^\d]/g, '');
    if (!digitsOnly) {
      setMaxSubpagesInput('');
      return;
    }
    const clamped = Math.min(MAX_SUBPAGES_LIMIT, parseInt(digitsOnly, 10));
    setMaxSubpagesInput(String(clamped));
  };

  const handleCustomCtSubdomainChange = (rawValue: string) => {
    if (rawValue === '') {
      setMaxCtSubdomainsInput('');
      return;
    }
    const digitsOnly = rawValue.replace(/[^\d]/g, '');
    if (!digitsOnly) {
      setMaxCtSubdomainsInput('');
      return;
    }
    const clamped = Math.min(MAX_CT_SUBDOMAINS_LIMIT, parseInt(digitsOnly, 10));
    setMaxCtSubdomainsInput(String(clamped));
  };

  const progressRatio = useMemo(() => {
    if (!progress || progress.targetPages <= 0) return 0;
    return Math.min(1, Math.max(0.03, progress.scannedPages / progress.targetPages));
  }, [progress]);

  const progressPercent = Math.round(
    progress && progress.targetPages > 0
      ? Math.min(100, (progress.scannedPages / progress.targetPages) * 100)
      : 0
  );

  return (
    <div className="min-h-screen flex bg-white text-slate-900">
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        history={history}
        activeRecordId={activeRecordId}
        onSelectRecord={handleSelectRecord}
        onDeleteRecord={handleDeleteRecord}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        manualPdfLoading={manualPdfLoading}
        onDownloadManualPdf={() => void handleDownloadManualPdf()}
        watchlistAlertCount={watchlistSummary.alertCount}
        watchlistCriticalCount={watchlistSummary.criticalCount}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar: Breadcrumb + Theme Switch + Manual PDF + Primary Export Action */}
        <header className="h-16 px-4 sm:px-8 border-b border-slate-200 flex items-center justify-between gap-3 bg-white sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Otwórz nawigację"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav
              aria-label="Ścieżka nawigacji"
              className="flex items-center gap-2 text-sm text-slate-500 min-w-0"
            >
              <button
                type="button"
                onClick={handleGoHome}
                aria-label="Przejdź na stronę główną aplikacji Adresownik"
                title="Strona główna — Adresownik"
                className="group inline-flex items-center gap-2 px-1.5 py-1 -ml-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
              >
                <AppLogo
                  size={28}
                  className="transition-transform duration-150 group-hover:scale-105"
                />
                <span className="font-display font-bold tracking-tight text-slate-900 group-hover:text-blue-700 transition-colors">
                  Adresownik
                </span>
              </button>
              <span aria-hidden="true" className="text-slate-300">
                /
              </span>
              <span className="truncate">
                {activeView === 'history'
                  ? 'Historia skanowań'
                  : activeView === 'watchlist'
                    ? 'Alerty i wygasanie'
                    : activeView === 'recon'
                      ? reconResult
                        ? `Rekonesans · ${reconResult.hostname}`
                        : 'Rekonesans domeny'
                      : currentResult
                        ? formatHost(currentResult.finalUrl || currentResult.siteName)
                        : 'Skaner strony'}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleDownloadManualPdf()}
              disabled={manualPdfLoading}
              title="Pobierz pełną instrukcję obsługi aplikacji (PDF)"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-300 hover:text-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {manualPdfLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
              ) : (
                <BookOpen className="w-3.5 h-3.5 text-slate-500" />
              )}
              <span>Instrukcja PDF</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Przełącz na tryb dzienny' : 'Przełącz na tryb nocny'}
              title={theme === 'dark' ? 'Przełącz na tryb dzienny' : 'Przełącz na tryb nocny'}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-slate-300 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden md:inline">Tryb dzienny</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-500" />
                  <span className="hidden md:inline">Tryb nocny</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleTopBarExport}
              disabled={
                activeView === 'recon'
                  ? !reconResult || reconPdfLoading
                  : !currentResult || currentResult.contacts.length === 0
              }
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 transition-colors whitespace-nowrap shrink-0"
            >
              {activeView === 'recon' && reconPdfLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {activeView === 'recon'
                  ? reconPdfLoading
                    ? 'Generowanie PDF...'
                    : 'Pobierz PDF'
                  : 'Eksportuj CSV'}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-8 space-y-8">
          {activeView === 'history' ? (
            <HistoryView
              history={history}
              reconCount={reconHistory.length}
              onOpenRecord={handleSelectRecord}
              onDeleteRecord={handleDeleteRecord}
              onClearAll={handleClearHistory}
              onStartNewScan={() => setActiveView('scanner')}
              onBackupImported={handleBackupImported}
            />
          ) : activeView === 'watchlist' ? (
            <WatchlistView
              reconHistory={reconHistory}
              onOpenRecon={handleOpenReconFromWatchlist}
              onRescanDomain={handleRescanFromWatchlist}
              onGoToRecon={() => setActiveView('recon')}
            />
          ) : activeView === 'recon' ? (
            <ReconView
              urlInput={reconUrlInput}
              onUrlInputChange={setReconUrlInput}
              config={reconConfig}
              onConfigChange={handleReconConfigChange}
              crawlSubpages={reconCrawlSubpages}
              onCrawlSubpagesChange={setReconCrawlSubpages}
              maxSubpagesInput={reconMaxSubpagesInput}
              parsedMaxSubpages={parsedReconSubpages}
              onMaxSubpagesInputChange={handleReconCustomSubpageChange}
              onMaxSubpagesPresetSelect={(preset) => setReconMaxSubpagesInput(String(preset))}
              onMaxSubpagesBlur={() => {
                if (!reconMaxSubpagesInput || parsedReconSubpages < 1) {
                  setReconMaxSubpagesInput('30');
                }
              }}
              skipVisited={reconSkipVisited}
              onSkipVisitedChange={setReconSkipVisited}
              visitedCount={existingReconDomainState.visitedUrls.length}
              pendingQueueCount={existingReconDomainState.pendingUrls.length}
              crawlerConfig={crawlerConfig}
              onCrawlerConfigChange={handleCrawlerConfigChange}
              onResetCrawlerConfig={handleResetCrawlerConfig}
              result={reconResult}
              loading={reconLoading}
              pdfLoading={reconPdfLoading}
              progress={reconProgress}
              error={reconError}
              onRunRecon={(url) => void handleRunRecon(url)}
              onRunManualRecon={(content, label, checkRegistries) =>
                void handleRunManualRecon(content, label, checkRegistries)
              }
              onDownloadPdf={() => void handleDownloadReconPdf(reconResult)}
              matchedScannerContacts={matchedScannerContactsForRecon}
              includeScannerContactsInPdf={includeScannerContactsInPdf}
              onIncludeScannerContactsInPdfChange={setIncludeScannerContactsInPdf}
              onContinueNextBatch={handleContinueReconNextBatch}
              onFreshRescan={handleFreshReconRescan}
              onStopRecon={handleStopRecon}
              onSendToEmailScanner={handleSendToEmailScanner}
              allReconHistory={reconHistory}
              previousSnapshots={activeReconPreviousSnapshots}
              tags={activeReconRecord?.tags || []}
              notes={activeReconRecord?.notes || ''}
              onUpdateRecordMeta={activeReconRecord ? handleUpdateActiveReconMeta : undefined}
            />
          ) : (
            <>
              {/* Hero & Focal Input Form */}
              <section className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div className="flex items-start gap-3.5 max-w-2xl">
                    <AppLogo size={46} className="mt-0.5 hidden sm:inline-flex" />
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2.5">
                        <AppLogo size={34} className="sm:hidden" />
                        <h1
                          className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900"
                          style={{ textWrap: 'balance' }}
                        >
                          Wyciągnij adresy e-mail i nazwy adresatów ze strony WWW
                        </h1>
                      </div>
                      <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                        Podaj adres witryny, a narzędzie odszuka publiczne adresy e-mail (także na
                        subdomenach wykrytych w{' '}
                        <span className="font-mono text-xs text-slate-700">crt.sh</span>) i dopasuje
                        do nich imiona, nazwiska lub nazwy działów. Ponowne skanowanie tej samej
                        domeny automatycznie pomija już sprawdzone podstrony.
                      </p>
                    </div>
                  </div>

                  {/* Workspace Mode Switch */}
                  <div
                    role="tablist"
                    aria-label="Tryb wprowadzania danych"
                    className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start shrink-0"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={inputMode === 'url'}
                      onClick={() => {
                        setInputMode('url');
                        setErrorMessage(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        inputMode === 'url'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Adres WWW</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={inputMode === 'manual'}
                      onClick={() => {
                        setInputMode('manual');
                        setErrorMessage(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        inputMode === 'manual'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Wklej tekst / HTML</span>
                    </button>
                  </div>
                </div>

                {inputMode === 'url' ? (
                  <form
                    onSubmit={handleUrlSubmit}
                    className="p-5 border border-slate-200 rounded-xl bg-slate-50/60 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row gap-3">
                      <label htmlFor="target-url" className="sr-only">
                        Adres strony internetowej
                      </label>
                      <input
                        id="target-url"
                        type="text"
                        inputMode="url"
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
                        placeholder="https://przykladowa-firma.pl/kontakt"
                        disabled={isLoading}
                        className="flex-1 min-w-0 px-4 py-3 text-sm sm:text-base font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 disabled:bg-slate-100 transition-colors"
                      />
                      {isLoading ? (
                        <button
                          type="button"
                          onClick={handleStopScan}
                          className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Square className="w-3.5 h-3.5 fill-current" />
                          <span>Zatrzymaj</span>
                        </button>
                      ) : (
                        <button
                          type="submit"
                          className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>
                            {skipVisited && existingDomainState.visitedUrls.length > 0
                              ? 'Skanuj kolejne adresy'
                              : 'Wyciągnij adresy'}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col gap-3 pt-1 text-xs text-slate-600">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                          <div className="inline-flex items-center gap-1.5">
                            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={crawlSubpages}
                                onChange={(e) => setCrawlSubpages(e.target.checked)}
                                disabled={isLoading}
                                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                              />
                              <span className="font-medium text-slate-700">
                                Przeszukaj podstrony (partiami po 5)
                              </span>
                            </label>
                            <InfoPopover {...SCANNER_OPTION_HELP.crawlSubpages} />
                          </div>

                          {crawlSubpages && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-slate-500">Ilość podstron:</span>

                              <div
                                role="group"
                                aria-label="Szybki wybór liczby podstron"
                                className="inline-flex items-center p-0.5 bg-slate-200/75 rounded-lg"
                              >
                                {SUBPAGE_PRESETS.map((preset) => {
                                  const isActive = parsedSubpages === preset;
                                  return (
                                    <button
                                      key={preset}
                                      type="button"
                                      disabled={isLoading}
                                      onClick={() => setMaxSubpagesInput(String(preset))}
                                      className={`px-2.5 py-1 text-xs font-mono tabular-nums font-medium rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                                        isActive
                                          ? 'bg-white text-slate-900 shadow-2xs'
                                          : 'text-slate-600 hover:text-slate-900'
                                      }`}
                                    >
                                      {preset}
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="inline-flex items-center gap-1.5">
                                <label htmlFor="custom-subpages" className="sr-only">
                                  Wpisz własną liczbę podstron
                                </label>
                                <input
                                  id="custom-subpages"
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  max={MAX_SUBPAGES_LIMIT}
                                  value={maxSubpagesInput}
                                  onChange={(e) => handleCustomSubpageChange(e.target.value)}
                                  onBlur={() => {
                                    if (!maxSubpagesInput || parsedSubpages < 1) {
                                      setMaxSubpagesInput('30');
                                    }
                                  }}
                                  disabled={isLoading}
                                  placeholder="np. 150"
                                  className="w-20 px-2.5 py-1 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 disabled:bg-slate-100"
                                />
                                <span className="text-slate-400 whitespace-nowrap">
                                  maks. {MAX_SUBPAGES_LIMIT}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={handleSampleTest}
                          disabled={isLoading}
                          className="text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap shrink-0 self-start lg:self-auto disabled:opacity-50"
                        >
                          Przetestuj na przykładowej stronie
                        </button>
                      </div>

                      <div className="flex flex-col gap-2.5 pt-2 border-t border-slate-200/80">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                          <div className="inline-flex items-center gap-1.5">
                            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={scanCtSubdomains}
                                onChange={(e) => setScanCtSubdomains(e.target.checked)}
                                disabled={isLoading}
                                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                              />
                              <span className="font-medium text-slate-700">
                                Pobieraj e-maile także z subdomen znalezionych w{' '}
                                <span className="font-mono">crt.sh</span>
                              </span>
                            </label>
                            <InfoPopover {...SCANNER_OPTION_HELP.scanCtSubdomains} />
                          </div>

                          {scanCtSubdomains && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-slate-500">Maks. dodatkowych domen:</span>

                              <div
                                role="group"
                                aria-label="Szybki wybór liczby subdomen crt.sh"
                                className="inline-flex items-center p-0.5 bg-slate-200/75 rounded-lg"
                              >
                                {CT_SUBDOMAIN_PRESETS.map((preset) => {
                                  const isActive = parsedCtSubdomains === preset;
                                  return (
                                    <button
                                      key={preset}
                                      type="button"
                                      disabled={isLoading}
                                      onClick={() => setMaxCtSubdomainsInput(String(preset))}
                                      className={`px-2.5 py-1 text-xs font-mono tabular-nums font-medium rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
                                        isActive
                                          ? 'bg-white text-slate-900 shadow-2xs'
                                          : 'text-slate-600 hover:text-slate-900'
                                      }`}
                                    >
                                      {preset}
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="inline-flex items-center gap-1.5">
                                <label htmlFor="custom-ct-subdomains" className="sr-only">
                                  Wpisz własną liczbę subdomen crt.sh
                                </label>
                                <input
                                  id="custom-ct-subdomains"
                                  type="number"
                                  inputMode="numeric"
                                  min={1}
                                  max={MAX_CT_SUBDOMAINS_LIMIT}
                                  value={maxCtSubdomainsInput}
                                  onChange={(e) => handleCustomCtSubdomainChange(e.target.value)}
                                  onBlur={() => {
                                    if (!maxCtSubdomainsInput || parsedCtSubdomains < 1) {
                                      setMaxCtSubdomainsInput(String(DEFAULT_CT_SUBDOMAINS_LIMIT));
                                    }
                                  }}
                                  disabled={isLoading}
                                  placeholder="np. 35"
                                  className="w-20 px-2.5 py-1 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 disabled:bg-slate-100"
                                />
                                <span className="text-slate-400 whitespace-nowrap">
                                  maks. {MAX_CT_SUBDOMAINS_LIMIT}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="inline-flex items-center gap-1.5">
                            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={skipVisited}
                                onChange={(e) => setSkipVisited(e.target.checked)}
                                disabled={isLoading}
                                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                              />
                              <span>
                                Pomijaj już przeskanowane podstrony tej domeny
                              </span>
                            </label>
                            <InfoPopover {...SCANNER_OPTION_HELP.skipVisited} />
                          </div>

                        {existingDomainState.visitedUrls.length > 0 && (
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
                            <span>
                              Już sprawdzone:{' '}
                              <strong className="font-mono font-medium text-slate-900">
                                {existingDomainState.visitedUrls.length}
                              </strong>
                              <span className="mx-1.5 text-slate-300">·</span>
                              Kolejne w kolejce:{' '}
                              <strong className="font-mono font-medium text-slate-900">
                                {existingDomainState.pendingUrls.length}
                              </strong>
                            </span>
                            {!isLoading && (
                              <button
                                type="button"
                                onClick={handleFreshRescan}
                                className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 underline whitespace-nowrap"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Skanuj od zera</span>
                              </button>
                            )}
                          </div>
                        )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowCrawlerSettings((v) => !v)}
                          aria-expanded={showCrawlerSettings}
                          className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                          <span>
                            Ustawienia crawlera ({enabledFeatureCount}/11 aktywne)
                          </span>
                          {showCrawlerSettings ? (
                            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenSiteFile('robots')}
                            disabled={!inspectableTargetUrl}
                            title={
                              inspectableTargetUrl
                                ? 'Sprawdź zawartość pliku robots.txt tej domeny'
                                : 'Wpisz adres WWW, aby podejrzeć robots.txt'
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-300 hover:text-blue-700 disabled:opacity-45 disabled:hover:text-slate-700 transition-colors whitespace-nowrap shrink-0"
                          >
                            <FileCode2 className="w-3.5 h-3.5 text-slate-500" />
                            <span className="font-mono">robots.txt</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleOpenSiteFile('security')}
                            disabled={!inspectableTargetUrl}
                            title={
                              inspectableTargetUrl
                                ? 'Sprawdź zawartość pliku security.txt tej domeny'
                                : 'Wpisz adres WWW, aby podejrzeć security.txt'
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-300 hover:text-blue-700 disabled:opacity-45 disabled:hover:text-slate-700 transition-colors whitespace-nowrap shrink-0"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                            <span className="font-mono">security.txt</span>
                          </button>
                        </div>
                      </div>

                      {showCrawlerSettings && (
                        <CrawlerSettingsPanel
                          config={crawlerConfig}
                          disabled={isLoading}
                          onChange={handleCrawlerConfigChange}
                          onReset={handleResetCrawlerConfig}
                        />
                      )}
                    </div>
                  </form>
                ) : (
                  <form
                    onSubmit={handleManualSubmit}
                    className="p-5 border border-slate-200 rounded-xl bg-slate-50/60 space-y-4"
                  >
                    <div className="space-y-2">
                      <label
                        htmlFor="manual-content"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Wklej skopiowany tekst ze strony lub kod źródłowy HTML (przydatne, gdy
                        strona wymaga logowania lub blokuje automatyczne pobieranie)
                      </label>
                      <textarea
                        id="manual-content"
                        rows={6}
                        value={manualText}
                        onChange={(e) => setManualText(e.target.value)}
                        placeholder="np. Jan Kowalski – Dyrektor Handlowy, jan.kowalski@firma.pl&#10;lub wklej cały kod HTML strony kontaktowej..."
                        disabled={isLoading}
                        className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <input
                        type="text"
                        value={manualLabel}
                        onChange={(e) => setManualLabel(e.target.value)}
                        placeholder="Nazwa źródła (opcjonalnie, np. Zespół Firma X)"
                        disabled={isLoading}
                        className="sm:max-w-xs w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-700"
                      />

                      <button
                        type="submit"
                        disabled={isLoading}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                      >
                        {isLoading ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Analizowanie...</span>
                          </>
                        ) : (
                          <span>Wyciągnij z wklejonej treści</span>
                        )}
                      </button>
                    </div>
                  </form>
                )}

                {errorMessage && (
                  <div
                    role="alert"
                    className="p-4 border border-red-200 bg-red-50/70 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 text-sm text-red-800">
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
                      <span>{errorMessage}</span>
                    </div>
                    {inputMode === 'url' && (
                      <button
                        type="button"
                        onClick={() => {
                          setInputMode('manual');
                          setErrorMessage(null);
                        }}
                        className="text-xs font-medium text-red-800 underline hover:text-red-950 whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        Wklej treść ręcznie
                      </button>
                    )}
                  </div>
                )}

                {/* Live Batch Progress Panel */}
                {isLoading && progress && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="p-5 border border-slate-200 rounded-xl bg-white space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
                        <span className="text-sm font-medium text-slate-900">
                          {progress.statusNote
                            ? progress.statusNote
                            : progress.phase === 'entry'
                              ? 'Pobieranie strony głównej...'
                              : progress.batchIndex > 0
                                ? `Pobieranie partii ${progress.batchIndex} (po ${progress.batchSize} str.)`
                                : 'Uruchamianie kolejki nieodwiedzonych podstron...'}
                        </span>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <span className="font-mono text-xs tabular-nums text-slate-700">
                          {progress.scannedPages} / {progress.targetPages} nowych stron ·{' '}
                          <strong className="font-semibold text-slate-900">
                            {progressPercent}%
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={handleStopScan}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          <Square className="w-3 h-3 fill-current" />
                          <span>Zatrzymaj i pokaż wyniki</span>
                        </button>
                      </div>
                    </div>

                    <div
                      role="progressbar"
                      aria-valuenow={progressPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Postęp skanowania podstron"
                      className="h-2 w-full bg-slate-100 rounded-full overflow-hidden"
                    >
                      <div
                        className="h-full w-full bg-blue-700 origin-left transition-transform duration-200 ease-out"
                        style={{ transform: `scaleX(${progressRatio})` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>
                          Nowe w tej turze:{' '}
                          <strong className="font-mono font-medium text-slate-800">
                            {progress.emailsFound}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Z nazwą:{' '}
                          <strong className="font-mono font-medium text-slate-800">
                            {progress.namedFound}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Pozostało w kolejce:{' '}
                          <strong className="font-mono font-medium text-slate-800">
                            {progress.discoveredQueue}
                          </strong>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Czas:{' '}
                          <strong className="font-mono font-medium text-slate-800">
                            {formatDuration(progress.elapsedMs)}
                          </strong>
                        </span>
                      </div>

                      {progress.currentUrls.length > 0 && (
                        <div className="font-mono text-[11px] text-slate-400 truncate max-w-md">
                          {progress.currentUrls
                            .slice(0, 2)
                            .map((u) => formatShortPath(u))
                            .join(', ')}
                          {progress.currentUrls.length > 2
                            ? ` (+${progress.currentUrls.length - 2})`
                            : ''}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* Results / Loading Skeleton / Initial Empty State */}
              {isLoading && !currentResult ? (
                <section>
                  <ContactsTableSkeleton />
                </section>
              ) : currentResult && stats ? (
                <section className="space-y-6">
                  {/* Flat Metric Strip separated by hairline rules */}
                  <div className="border-y border-slate-200 py-4 grid grid-cols-2 md:grid-cols-5 gap-6">
                    <div>
                      <div className="text-xs text-slate-500">Znalezione adresy</div>
                      <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900">
                        {stats.total}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Z nazwą adresata</div>
                      <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900">
                        {stats.withName}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Osoby / Działy</div>
                      <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900">
                        {stats.people}{' '}
                        <span className="text-slate-300 font-normal">/</span>{' '}
                        <span className="text-slate-600">{stats.departments}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Przeskanowane strony</div>
                      <button
                        type="button"
                        onClick={() => setShowScannedPages((v) => !v)}
                        className="mt-1 inline-flex items-center gap-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 hover:text-blue-700 transition-colors"
                      >
                        <span>{currentResult.pagesScanned.length}</span>
                        {showScannedPages ? (
                          <ChevronUp className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Kolejne w kolejce</div>
                      <div className="mt-1 font-mono text-xl font-medium tabular-nums text-slate-800 leading-8">
                        {stats.pendingCount}
                      </div>
                    </div>
                  </div>

                  {/* Real crawl diagnostics strip (unboxed quiet metadata) */}
                  {currentResult.diagnostics && (
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums">
                      {currentResult.diagnostics.robotsChecked && (
                        <span>
                          robots.txt:{' '}
                          <span className="text-slate-700">
                            {currentResult.diagnostics.robotsFound ? 'aktywne reguły' : 'brak pliku'}
                          </span>
                          {currentResult.diagnostics.robotsCrawlDelayMs !== null &&
                            ` (Crawl-delay: ${Math.round(currentResult.diagnostics.robotsCrawlDelayMs / 1000)} s)`}
                          {currentResult.diagnostics.robotsBlockedCount > 0 &&
                            ` · pominięto ${currentResult.diagnostics.robotsBlockedCount} ścieżek`}
                        </span>
                      )}
                      {currentResult.diagnostics.apiEndpointsChecked > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            API / security.txt:{' '}
                            <span className="text-slate-700">
                              sprawdzono {currentResult.diagnostics.apiEndpointsChecked}
                              {currentResult.diagnostics.apiEmailsFound > 0
                                ? ` (+${currentResult.diagnostics.apiEmailsFound} adr.)`
                                : ''}
                            </span>
                          </span>
                        </>
                      )}
                      {(currentResult.diagnostics.ctSubdomainsFound ?? 0) > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            Subdomeny crt.sh:{' '}
                            <span className="text-slate-700">
                              wykryto {currentResult.diagnostics.ctSubdomainsFound} · sprawdzono{' '}
                              {currentResult.diagnostics.ctSubdomainsScanned ?? 0} · aktywne{' '}
                              {currentResult.diagnostics.ctSubdomainsActive ?? 0}
                              {(currentResult.diagnostics.ctSubdomainEmailsFound ?? 0) > 0
                                ? ` (+${currentResult.diagnostics.ctSubdomainEmailsFound} adr.)`
                                : ''}
                            </span>
                          </span>
                        </>
                      )}
                      {currentResult.diagnostics.retriesPerformed > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            Ponowienia 429/503:{' '}
                            <span className="text-slate-700">
                              {currentResult.diagnostics.retriesPerformed}
                            </span>
                          </span>
                        </>
                      )}
                      {currentResult.diagnostics.cookiesStored > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            Ciasteczka sesji:{' '}
                            <span className="text-slate-700">
                              {currentResult.diagnostics.cookiesStored}
                            </span>
                          </span>
                        </>
                      )}
                      {currentResult.diagnostics.circuitBreakerTripped && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 font-medium">
                            Wyłącznik (Circuit Breaker) aktywowany
                          </span>
                        </>
                      )}
                      {currentResult.finalUrl && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => handleOpenSiteFile('robots', currentResult.finalUrl)}
                            className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap"
                          >
                            <span>Pokaż robots.txt</span>
                          </button>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => handleOpenSiteFile('security', currentResult.finalUrl)}
                            className="inline-flex items-center gap-1 font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap"
                          >
                            <span>Pokaż security.txt</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {/* Continuation action bar when unvisited subpages remain in queue */}
                  {!isLoading && currentResult.finalUrl && stats.pendingCount > 0 && (
                    <div className="px-4 py-3 border border-slate-200 rounded-lg bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-slate-700">
                        Wykryto jeszcze{' '}
                        <strong className="font-mono tabular-nums text-slate-900">
                          {stats.pendingCount}
                        </strong>{' '}
                        nieodwiedzonych podstron w tej domenie. Kolejne skanowanie pominie{' '}
                        <span className="font-mono tabular-nums">
                          {currentResult.pagesScanned.length}
                        </span>{' '}
                        już sprawdzonych i dopisze nowe adresy do tej listy.
                      </p>
                      <button
                        type="button"
                        onClick={handleContinueNextBatch}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>
                          Skanuj kolejne ({Math.min(parsedSubpages || 30, stats.pendingCount)})
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Optional expandable list of scanned pages */}
                  {showScannedPages && (
                    <div className="border border-slate-200 rounded-lg bg-slate-50/50 p-4 space-y-2">
                      <div className="text-xs font-semibold text-slate-700">
                        Przeskanowane adresy ({currentResult.pagesScanned.length})
                      </div>
                      <ul className="divide-y divide-slate-200/70 text-xs max-h-72 overflow-y-auto pr-1">
                        {currentResult.pagesScanned.map((page, idx) => (
                          <li
                            key={`${page.url}-${idx}`}
                            className="py-2 flex items-center justify-between gap-4"
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              {isSafeHttpUrl(page.url) ? (
                                <a
                                  href={page.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-mono text-slate-700 hover:text-blue-700 hover:underline truncate inline-flex items-center gap-1"
                                >
                                  <span className="truncate">
                                    {formatShortPath(
                                      page.url,
                                      formatHost(currentResult.finalUrl || currentResult.targetUrl)
                                    )}
                                  </span>
                                  <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                                </a>
                              ) : (
                                <span className="text-slate-700">{page.title}</span>
                              )}
                              {page.status === 'error' && page.errorMessage && (
                                <span className="text-red-700 truncate">
                                  ({page.errorMessage})
                                </span>
                              )}
                            </div>
                            <span className="font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                              {page.status === 'ok' ? `${page.emailsFound} adr.` : 'Błąd'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Warnings (e.g. stopped early or 0 emails found) */}
                  {!isLoading && currentResult.warnings.length > 0 && (
                    <div className="p-4 border border-amber-200 bg-amber-50/70 rounded-lg space-y-2">
                      {currentResult.warnings.map((w, i) => (
                        <p key={i} className="text-sm text-amber-900">
                          {w}
                        </p>
                      ))}
                      {currentResult.contacts.length === 0 && (
                        <p className="text-xs text-amber-800">
                          Wskazówka: jeśli kontakty pojawiają się dopiero po załadowaniu w
                          przeglądarce, skopiuj tekst z zakładki Kontakt i użyj opcji „Wklej tekst /
                          HTML”.
                        </p>
                      )}
                    </div>
                  )}

                  {currentResult.contacts.length > 0 && (
                    <ContactsTable
                      contacts={currentResult.contacts}
                      siteName={currentResult.siteName}
                      primaryHost={formatHost(currentResult.finalUrl || currentResult.targetUrl)}
                      scanResult={currentResult}
                      verifyingEmails={verifyingEmails}
                      onVerifyEmails={() => void handleVerifyEmails()}
                      onUpdateContact={handleUpdateContact}
                    />
                  )}
                </section>
              ) : (
                /* Clean Initial Empty State */
                <section className="pt-2">
                  <div className="border-t border-slate-200 pt-8 grid grid-cols-1 md:grid-cols-3 gap-8">
                    <div className="space-y-1.5">
                      <h2 className="font-display text-sm font-semibold text-slate-900">
                        01. Dopasowanie adresatów
                      </h2>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        Odczytuje imiona, nazwiska i stanowiska z kart zespołu, tabel, nagłówków
                        obok linków <span className="font-mono text-xs">mailto:</span> oraz danych
                        strukturalnych Schema.org.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="font-display text-sm font-semibold text-slate-900">
                        02. Przyrostowe skanowanie do 1000 stron
                      </h2>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        Pobiera podstrony partiami po 5 z paskiem postępu i zapamiętuje odwiedzone
                        adresy — kolejne uruchomienie tej samej domeny sprawdza tylko nowe
                        podstrony.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="font-display text-sm font-semibold text-slate-900">
                        03. Edycja i eksport
                      </h2>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        Umożliwia filtrowanie osób i działów, szybkie poprawki nazw w tabeli oraz
                        eksport gotowej listy do plików CSV (kompatybilnych z Excel) i JSON.
                      </p>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>

      <SiteFileModal
        open={siteFileModalOpen}
        activeFile={siteFileKind}
        targetUrl={siteFileTargetUrl}
        loading={siteFileLoading}
        error={siteFileError}
        data={siteFileData}
        onSelectFile={(nextFile) => void fetchSiteFile(nextFile, siteFileTargetUrl, false)}
        onRefresh={() => void fetchSiteFile(siteFileKind, siteFileTargetUrl, true)}
        onClose={() => {
          siteFileAbortRef.current?.abort();
          setSiteFileModalOpen(false);
        }}
      />
    </div>
  );
}
