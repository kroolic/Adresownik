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

export interface ReconSocialLink {
  platform: string;
  url: string;
}

export interface ReconFeedLink {
  title: string;
  type: string;
  url: string;
}

export interface ReconSchemaEntity {
  type: string;
  name: string;
  description?: string;
  url?: string;
}

export interface ReconBusinessInfo {
  phones: string[];
  addresses: string[];
  openingHours: string[];
  identifiers: {
    nip: string[];
    regon: string[];
    krs: string[];
    vatEu: string[];
  };
  socialLinks: ReconSocialLink[];
  feeds: ReconFeedLink[];
  meta: {
    title: string;
    description: string;
    canonical: string;
    language: string;
    generator: string;
    ogTitle: string;
    ogDescription: string;
    ogSiteName: string;
    ogType: string;
    ogImage: string;
    twitterCard: string;
    twitterSite: string;
  };
  schemaEntities: ReconSchemaEntity[];
  extraPagesChecked: string[];
}

export interface ReconPublicFile {
  id: string;
  name: string;
  url: string;
  found: boolean;
  statusCode: number | null;
  contentType: string;
  summary: string;
  content: string;
  truncated: boolean;
  sitemapUrlCount?: number;
  sitemapSampleUrls?: Array<{ loc: string; lastmod?: string }>;
}

export interface ReconSecurityHeader {
  name: string;
  present: boolean;
  value: string;
  description: string;
}

export interface ReconTechItem {
  name: string;
  category: 'CMS' | 'Framework / Frontend' | 'Serwer / CDN' | 'Analityka / Marketing' | 'E-commerce' | 'Bezpieczeństwo / Inne';
  evidence: string;
}

export interface ReconCookieInfo {
  name: string;
  domain: string;
  path: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string;
  expires: string;
}

export interface ReconHttpAndTech {
  statusCode: number;
  redirectChain: Array<{ from: string; to: string; status: number }>;
  serverHeaders: Array<{ name: string; value: string }>;
  securityHeaders: ReconSecurityHeader[];
  technologies: ReconTechItem[];
  cookies: ReconCookieInfo[];
}

export interface ReconDnsInfo {
  queriedHost: string;
  mailDomain: string;
  a: string[];
  aaaa: string[];
  cname: string[];
  mx: Array<{ exchange: string; priority: number }>;
  mailProviderHint: string | null;
  ns: string[];
  txt: string[];
  spf: string | null;
  dmarc: {
    record: string | null;
    policy: string | null;
    rua: string | null;
  };
  caa: string[];
  verificationTokens: string[];
}

export interface ReconTlsInfo {
  available: boolean;
  authorized: boolean;
  authorizationError?: string;
  protocol: string;
  cipher: string;
  subjectCn: string;
  subjectOrg: string;
  issuerCn: string;
  issuerOrg: string;
  validFrom: string;
  validTo: string;
  daysRemaining: number | null;
  isExpired: boolean;
  san: string[];
  sanTotalCount: number;
  serialNumber: string;
  fingerprint256: string;
  error?: string;
}

export interface ReconRdapDomainInfo {
  available: boolean;
  domainName: string;
  registrar: string;
  organization: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  statuses: string[];
  nameservers: string[];
  dnssecSigned: boolean | null;
  sourceUrl: string;
  note?: string;
}

export interface ReconNetworkInfo {
  primaryIp: string;
  ptrRecords: string[];
  asn: string;
  asnOrg: string;
  bgpPrefix: string;
  country: string;
  registry: string;
  netName: string;
  cidr: string;
  note?: string;
}

export interface ReconCtSubdomainsInfo {
  available: boolean;
  queriedDomain: string;
  totalCertificates: number;
  totalUniqueSubdomains: number;
  subdomains: string[];
  earliestCertDate: string;
  latestCertDate: string;
  sourceUrl: string;
  note?: string;
}

export interface ReconVatRegistryEntry {
  nip: string;
  name: string;
  statusVat: string;
  regon: string;
  krs: string;
  address: string;
  registrationDate: string;
  accountNumbersCount: number;
  hasVirtualAccounts: boolean;
}

export interface ReconKrsRegistryEntry {
  krs: string;
  name: string;
  legalForm: string;
  nip: string;
  regon: string;
  address: string;
  registrationDate: string;
  shareCapital: string;
  representatives: Array<{ name: string; role: string }>;
  mainPkd: string;
}

export interface ReconViesRegistryEntry {
  vatCode: string;
  valid: boolean;
  name: string;
  address: string;
  requestDate: string;
}

export interface ReconPublicRegistriesInfo {
  checked: boolean;
  vatList: ReconVatRegistryEntry[];
  krsList: ReconKrsRegistryEntry[];
  viesList: ReconViesRegistryEntry[];
  notes: string[];
}

export interface ReconWaybackInfo {
  available: boolean;
  firstSnapshotDate: string;
  firstSnapshotUrl: string;
  latestSnapshotDate: string;
  latestSnapshotUrl: string;
  calendarUrl: string;
  note?: string;
}

export interface ReconThirdPartyDomain {
  hostname: string;
  category: string;
  count: number;
}

export interface ReconEcosystemInfo {
  iosAppIds: string[];
  iosSourceUrl: string;
  androidPackages: string[];
  androidSourceUrl: string;
  thirdPartyDomains: ReconThirdPartyDomain[];
  bimi: {
    found: boolean;
    record: string;
    logoUrl: string;
    authorityUrl: string;
  };
}

export interface ReconThumbnailInfo {
  available: boolean;
  dataUrl: string;
  mimeType: string;
  source: 'screenshot' | 'og_image' | 'none';
  provider: string;
  capturedUrl: string;
  capturedAt: string;
  note?: string;
}

export interface ReconConfig {
  screenshot: boolean;
  business: boolean;
  registries: boolean;
  publicFiles: boolean;
  httpAndTech: boolean;
  dns: boolean;
  tls: boolean;
  rdapDomain: boolean;
  network: boolean;
  ctSubdomains: boolean;
  wayback: boolean;
  ecosystem: boolean;
}

export const DEFAULT_RECON_CONFIG: ReconConfig = {
  screenshot: true,
  business: true,
  registries: true,
  publicFiles: true,
  httpAndTech: true,
  dns: true,
  tls: true,
  rdapDomain: true,
  network: true,
  ctSubdomains: true,
  wayback: true,
  ecosystem: true,
};

export interface ReconProgress {
  completedSteps: number;
  totalSteps: number;
  percent: number;
  currentStepLabel: string;
  completedLabels: string[];
  elapsedMs: number;
  crawlScannedPages?: number;
  crawlTargetPages?: number;
  crawlQueueSize?: number;
  crawlBatchIndex?: number;
  crawlBatchSize?: number;
  currentUrls?: string[];
  phonesFound?: number;
  idsFound?: number;
}

export type ReconStreamEvent =
  | { type: 'progress'; progress: ReconProgress; partialResult?: DomainReconResult }
  | { type: 'done'; result: DomainReconResult }
  | { type: 'error'; error: string };

export interface DomainReconResult {
  targetUrl: string;
  finalUrl: string;
  origin: string;
  hostname: string;
  apexDomain: string;
  scannedAt: string;
  durationMs: number;
  enabledModules: ReconConfig;
  thumbnail?: ReconThumbnailInfo;
  business: ReconBusinessInfo;
  publicFiles: ReconPublicFile[];
  httpAndTech: ReconHttpAndTech;
  dns: ReconDnsInfo;
  tls: ReconTlsInfo;
  rdapDomain: ReconRdapDomainInfo;
  network: ReconNetworkInfo;
  ctSubdomains: ReconCtSubdomainsInfo;
  registries: ReconPublicRegistriesInfo;
  wayback: ReconWaybackInfo;
  ecosystem: ReconEcosystemInfo;
  pagesScanned?: ScannedPageInfo[];
  pendingUrls?: string[];
  skippedAlreadyScanned?: number;
  stoppedEarly?: boolean;
  warnings?: string[];
  diagnostics?: CrawlDiagnostics;
}

export interface SavedReconRecord {
  id: string;
  result: DomainReconResult;
}
