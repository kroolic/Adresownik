export type RecipientCategory = 'person' | 'department' | 'unknown';

export type NameSource =
  | 'structured_data'
  | 'page_context'
  | 'link_text'
  | 'inferred_from_email'
  | 'api_endpoint'
  | 'none';

export interface CrawlerConfig {
  respectRobotsTxt: boolean;
  rateLimitEnabled: boolean;
  requestDelayMs: number; // min delay per host (200..5000 ms)
  concurrency: number; // max concurrent requests (1..5)
  retryBackoffEnabled: boolean; // 429/503 exponential backoff + Retry-After
  circuitBreakerEnabled: boolean; // stop host on repeated 403/429 errors
  customUserAgentEnabled: boolean;
  userAgent: string;
  compressionEnabled: boolean; // gzip, deflate, br + Accept/Accept-Language
  cookieJarEnabled: boolean; // per-session domain cookie jar
  followRedirects: boolean;
  maxRedirects: number; // 0..10
  urlNormalizationEnabled: boolean; // strip utm_* & deduplicate URLs
  timeoutsEnabled: boolean;
  connectTimeoutMs: number; // 3000..15000
  readTimeoutMs: number; // 3000..20000
  apiDiscoveryEnabled: boolean; // check public JSON/security.txt API endpoints
}

export const DEFAULT_CRAWLER_CONFIG: CrawlerConfig = {
  respectRobotsTxt: true,
  rateLimitEnabled: true,
  requestDelayMs: 500,
  concurrency: 3,
  retryBackoffEnabled: true,
  circuitBreakerEnabled: true,
  customUserAgentEnabled: true,
  userAgent: 'AdresownikBot/1.0 (+https://adresownik.local/bot; kontakt@adresownik.local)',
  compressionEnabled: true,
  cookieJarEnabled: true,
  followRedirects: true,
  maxRedirects: 5,
  urlNormalizationEnabled: true,
  timeoutsEnabled: true,
  connectTimeoutMs: 8000,
  readTimeoutMs: 10000,
  apiDiscoveryEnabled: true,
};

export interface CrawlDiagnostics {
  robotsChecked: boolean;
  robotsFound: boolean;
  robotsCrawlDelayMs: number | null;
  robotsBlockedCount: number;
  retriesPerformed: number;
  circuitBreakerTripped: boolean;
  cookiesStored: number;
  apiEndpointsChecked: number;
  apiEmailsFound: number;
}

export interface ExtractedContact {
  email: string;
  recipientName: string;
  role: string;
  category: RecipientCategory;
  nameSource: NameSource;
  confidence: number; // 0..100 internal ranking score
  sourceUrl: string;
  sourcePageTitle: string;
  contextSnippet: string;
}

export interface ScannedPageInfo {
  url: string;
  title: string;
  status: 'ok' | 'error';
  emailsFound: number;
  errorMessage?: string;
}

export interface ExtractionResult {
  targetUrl: string;
  finalUrl: string;
  siteName: string;
  scannedAt: string;
  durationMs: number;
  pagesScanned: ScannedPageInfo[];
  contacts: ExtractedContact[];
  warnings: string[];
  stoppedEarly?: boolean;
  pendingUrls?: string[];
  skippedAlreadyScanned?: number;
  diagnostics?: CrawlDiagnostics;
}

export interface ExtractionProgress {
  scannedPages: number;
  targetPages: number;
  discoveredQueue: number;
  batchIndex: number;
  batchSize: number;
  emailsFound: number;
  namedFound: number;
  currentUrls: string[];
  elapsedMs: number;
  phase: 'robots' | 'api' | 'entry' | 'batch' | 'finalizing';
  statusNote?: string;
}

export type ExtractionStreamEvent =
  | { type: 'progress'; progress: ExtractionProgress; partialResult?: ExtractionResult }
  | { type: 'done'; result: ExtractionResult }
  | { type: 'error'; error: string };

export interface ExtractionRequest {
  url: string;
  crawlSubpages: boolean;
  maxSubpages: number;
  excludeUrls?: string[];
  seedUrls?: string[];
  crawlerConfig?: Partial<CrawlerConfig>;
}

export interface SavedScanRecord {
  id: string;
  result: ExtractionResult;
}

export type SiteFileKind = 'robots' | 'security';

export interface SiteFileInspectionResult {
  file: SiteFileKind;
  fileName: 'robots.txt' | 'security.txt';
  origin: string;
  checkedUrls: string[];
  finalUrl: string;
  found: boolean;
  statusCode: number | null;
  contentType: string;
  content: string;
  truncated: boolean;
  fetchedAt: string;
  note?: string;
}
