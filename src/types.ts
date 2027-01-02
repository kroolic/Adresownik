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
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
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
  ctSubdomainsFound?: number;
  ctSubdomainsScanned?: number;
  ctSubdomainsActive?: number;
  ctSubdomainEmailsFound?: number;
}

export type EmailVerificationStatus = 'valid' | 'risky' | 'invalid';

export interface EmailVerificationInfo {
  status: EmailVerificationStatus;
  score: number; // 0..100
  syntaxValid: boolean;
  hasMx: boolean;
  hasFallbackA: boolean;
  mxHosts: string[];
  isDisposable: boolean;
  isFreeProvider: boolean;
  isRoleBased: boolean;
  isNoReply: boolean;
  reasons: string[];
  checkedAt: string;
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
  verification?: EmailVerificationInfo;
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
  ctSubdomainsDiscovered?: string[];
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
  phase: 'robots' | 'api' | 'entry' | 'subdomains' | 'batch' | 'finalizing';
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
  scanCtSubdomains?: boolean;
  maxCtSubdomains?: number;
  excludeUrls?: string[];
  seedUrls?: string[];
  crawlerConfig?: Partial<CrawlerConfig>;
}

export interface SavedScanRecord {
  id: string;
  result: ExtractionResult;
  tags?: string[];
  notes?: string;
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
  email?: string;
  telephone?: string;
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
  accountNumbers?: string[];
  hasVirtualAccounts: boolean;
  representatives?: string[];
  querySource?: 'NIP' | 'REGON';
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

export interface ReconDiscoveredEmail {
  email: string;
  domain: string;
  sourceUrl: string;
  isExternalDomain: boolean;
  isFreeProvider: boolean;
}

export interface ReconGravatarEntry {
  email: string;
  sha256: string;
  displayName: string;
  profileUrl: string;
  avatarUrl: string;
  about?: string;
}

export interface ReconPgpKeyEntry {
  email: string;
  source: 'WKD' | 'keys.openpgp.org';
  keyUrl: string;
}

export interface ReconDkimSelectorEntry {
  selector: string;
  providerHint: string;
  recordPreview: string;
}

export interface ReconEmailIntelInfo {
  emails: ReconDiscoveredEmail[];
  namingPattern: string;
  namingPatternSampleCount: number;
  relatedDomains: Array<{ domain: string; count: number; isFreeProvider: boolean }>;
  gravatars: ReconGravatarEntry[];
  pgpKeys: ReconPgpKeyEntry[];
  dkimSelectors: ReconDkimSelectorEntry[];
  mtaSts: {
    dnsFound: boolean;
    id: string;
    policyFound: boolean;
    mode: string;
    maxAge: string;
    mxHosts: string[];
  };
  tlsRpt: {
    found: boolean;
    record: string;
    rua: string;
  };
  note?: string;
}

export interface ReconSaasService {
  name: string;
  category: string;
  source: 'SPF' | 'TXT' | 'SSO' | 'HTML';
  evidence: string;
}

export interface ReconTrackingId {
  provider: string;
  id: string;
}

export interface ReconSaasAndTrackingInfo {
  saasServices: ReconSaasService[];
  spfIncludes: string[];
  spfLookupCount: number;
  trackingIds: ReconTrackingId[];
  openidConfig: {
    found: boolean;
    url: string;
    issuer: string;
    providerHint: string;
  };
  llmsTxt: {
    found: boolean;
    url: string;
    preview: string;
    length: number;
  };
  gpcFound: boolean;
  changePasswordFound: boolean;
  favicon: {
    found: boolean;
    url: string;
    contentType: string;
    sizeBytes: number;
    sha256: string;
    mmh3: number | null;
  };
}

export interface ReconDocumentMetaEntry {
  url: string;
  fileName: string;
  fileSizeBytes: number;
  title: string;
  author: string;
  creator: string;
  producer: string;
  subject: string;
  creationDate: string;
  modDate: string;
}

export interface ReconDocumentMetaInfo {
  pdfUrlsFound: number;
  documents: ReconDocumentMetaEntry[];
  note?: string;
}

export interface ReconDnsblEntry {
  list: string;
  target: string;
  targetType: 'IP' | 'Domena';
  status: 'clean' | 'listed' | 'skipped';
  detail: string;
}

export interface ReconGleifLeiEntry {
  lei: string;
  legalName: string;
  status: string;
  jurisdiction: string;
  city: string;
  country: string;
  registrationStatus: string;
  nextRenewalDate: string;
  gleifUrl: string;
}

export interface ReconReputationInfo {
  dnsbl: ReconDnsblEntry[];
  listedCount: number;
  gleifEntries: ReconGleifLeiEntry[];
  note?: string;
}

export interface ReconActiveSubdomainEntry {
  hostname: string;
  alive: boolean;
  httpStatus: number | null;
  finalUrl: string;
  pageTitle: string;
  ipAddresses: string[];
  cnameTarget: string;
  potentialTakeover: boolean;
  takeoverHint?: string;
  responseTimeMs: number | null;
}

export interface ReconActiveSubdomainsInfo {
  checkedCount: number;
  aliveCount: number;
  takeoverRiskCount: number;
  entries: ReconActiveSubdomainEntry[];
  note?: string;
}

export interface ReconDpoPrivacyInfo {
  found: boolean;
  dpoNames: string[];
  dpoEmails: string[];
  dpoPhones: string[];
  controllerMentions: string[];
  privacyUrls: string[];
  excerpts: string[];
  note?: string;
}

export interface ReconGithubRepo {
  name: string;
  fullName: string;
  description: string;
  language: string;
  stars: number;
  forks: number;
  updatedAt: string;
  url: string;
}

export interface ReconGithubOrgProfile {
  login: string;
  name: string;
  type: 'Organization' | 'User';
  bio: string;
  website: string;
  email: string;
  location: string;
  publicRepos: number;
  followers: number;
  profileUrl: string;
  matchReason: string;
  repos: ReconGithubRepo[];
  languages: string[];
}

export interface ReconGithubIntelInfo {
  found: boolean;
  profiles: ReconGithubOrgProfile[];
  rateLimited?: boolean;
  note?: string;
}

export interface ReconBankAccountEntry {
  formatted: string;
  compact: string;
  country: string;
  validChecksum: boolean;
  bankName: string;
  sourceUrl: string;
  matchedWhiteList: boolean;
  matchedNip?: string;
}

export interface ReconLegalAndBankingInfo {
  bankAccounts: ReconBankAccountEntry[];
  bdoNumbers: string[];
  courtMentions: string[];
  shareCapital: string[];
  licenseMentions: string[];
  paymentGateways: Array<{ name: string; evidence: string }>;
  shippingProviders: Array<{ name: string; evidence: string }>;
  bipAndGrants: {
    bipUrls: string[];
    procurementLinks: Array<{ platform: string; url: string }>;
    grantMentions: string[];
    lookupLinks: Array<{ label: string; url: string }>;
  };
  legalPagesAnalyzed: string[];
  note?: string;
}

export interface ReconCommsAndTeamInfo {
  messengers: Array<{
    platform: string;
    handle: string;
    url: string;
    sourceUrl: string;
  }>;
  bookingAndSupport: Array<{
    name: string;
    category: 'Rezerwacje' | 'Wsparcie / Helpdesk' | 'Live Chat';
    url: string;
    evidence: string;
  }>;
  teamMembers: Array<{
    name: string;
    role: string;
    email: string;
    phone: string;
    linkedinUrl: string;
    sourceUrl: string;
  }>;
  note?: string;
}

export interface ReconTlsAndMailAuditInfo {
  mailDeliverability: {
    grade: 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';
    score: number;
    spfPresent: boolean;
    spfLookupCount: number;
    spfExceedsLimit: boolean;
    spfAllMechanism: string;
    dmarcPolicy: string;
    dmarcHasRua: boolean;
    dkimCount: number;
    mtaStsMode: string;
    tlsRptPresent: boolean;
    bimiSvg: {
      found: boolean;
      logoUrl: string;
      authorityUrl: string;
      svgValid: boolean;
      contentType: string;
      sizeBytes: number;
      hasVmc: boolean;
    };
    recommendations: Array<{
      severity: 'ok' | 'warn' | 'critical';
      title: string;
      detail: string;
    }>;
  };
  tlsAudit: {
    supportedProtocols: Array<{
      version: string;
      supported: boolean;
      deprecated: boolean;
    }>;
    keyType: string;
    signatureAlgorithm: string;
    chainLength: number;
    http2Supported: boolean;
    http3Advertised: boolean;
    altSvcHeader: string;
    hstsPreload: {
      checked: boolean;
      status: string;
      errors: string[];
    };
  };
  note?: string;
}

export interface ReconCloudAndCmsInfo {
  cloudResources: Array<{
    provider: string;
    resource: string;
    url: string;
    sourceUrl: string;
  }>;
  exposedEndpoints: Array<{
    label: string;
    category: 'API / Specyfikacja' | 'Well-Known' | 'Source Map' | 'CMS API';
    url: string;
    status: number | null;
    detail: string;
  }>;
  cmsProfile: {
    cmsName: string;
    cmsVersion: string;
    themes: string[];
    plugins: Array<{ slug: string; version: string }>;
  };
  jsLibraries: Array<{
    name: string;
    version: string;
    sourceUrl: string;
    outdatedWarning?: string;
  }>;
  note?: string;
}

export interface ReconOfficeDocEntry {
  url: string;
  fileName: string;
  format: 'DOCX' | 'XLSX' | 'PPTX';
  fileSizeBytes: number;
  title: string;
  creator: string;
  lastModifiedBy: string;
  company: string;
  application: string;
  created: string;
  modified: string;
}

export interface ReconExifImageEntry {
  url: string;
  fileName: string;
  make: string;
  model: string;
  software: string;
  dateTimeOriginal: string;
  hasGps: boolean;
  gpsLat?: number;
  gpsLon?: number;
}

export interface ReconOfficeAndExifInfo {
  officeUrlsFound: number;
  officeDocs: ReconOfficeDocEntry[];
  imagesChecked: number;
  exifImages: ReconExifImageEntry[];
  note?: string;
}

export interface ReconWaybackSnapshotDiff {
  timestamp: string;
  dateFormatted: string;
  archiveUrl: string;
  title: string;
  cmsHint: string;
  phones: string[];
  nips: string[];
}

export interface ReconReverseOsintInfo {
  sanSharedDomains: string[];
  reverseIp: {
    ip: string;
    domains: string[];
    totalCount: number;
    source: string;
    note?: string;
  };
  waybackTimeline: ReconWaybackSnapshotDiff[];
  note?: string;
}

export interface ReconExposureFinding {
  path: string;
  url: string;
  category: 'Plik konfiguracyjny' | 'Kopia zapasowa' | 'Repozytorium / Metadane' | 'Diagnostyka / Listing';
  severity: 'critical' | 'high' | 'medium';
  statusCode: number | null;
  detail: string;
  recommendation: string;
}

export interface ReconSecretLeakFinding {
  type: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  sourceUrl: string;
  maskedPreview: string;
  recommendation: string;
}

export interface ReconExposureAndSecretsInfo {
  pathsChecked: number;
  exposedFiles: ReconExposureFinding[];
  directoryListings: Array<{ url: string; title: string }>;
  scriptsScanned: number;
  secretFindings: ReconSecretLeakFinding[];
  sensitiveComments: Array<{ sourceUrl: string; snippet: string }>;
  note?: string;
}

export interface ReconDnsPropagationResolver {
  resolver: string;
  provider: string;
  ok: boolean;
  latencyMs: number;
  records: {
    A: string[];
    AAAA: string[];
    MX: string[];
    NS: string[];
  };
  error?: string;
}

export interface ReconDnsSrvRecord {
  service: string;
  target: string;
  port: number;
  priority: number;
  weight: number;
}

export interface ReconDnsTlsaRecord {
  host: string;
  protocol: string;
  records: string[];
}

export interface ReconExtendedDnsInfo {
  propagation: {
    consistent: boolean;
    mismatchedTypes: Array<'A' | 'AAAA' | 'MX' | 'NS'>;
    resolvers: ReconDnsPropagationResolver[];
  };
  srvRecords: ReconDnsSrvRecord[];
  tlsaRecords: ReconDnsTlsaRecord[];
  ipv6: {
    hasAaaaHost: boolean;
    hasAaaaApex: boolean;
    aaaaHost: string[];
    aaaaApex: string[];
    httpOverIpv6Reachable: boolean | null;
    httpOverIpv6Status: number | null;
    note?: string;
  };
  note?: string;
}

export interface ReconBrokenLinkEntry {
  url: string;
  sourceUrl: string;
  isExternal: boolean;
  statusCode: number | null;
  reason: string;
}

export interface ReconRedirectChainEntry {
  url: string;
  finalUrl: string;
  hops: number;
  isLoop: boolean;
}

export interface ReconMixedContentEntry {
  resourceUrl: string;
  type: 'active' | 'passive';
  tag: string;
  pageUrl: string;
}

export interface ReconLinksAndHygieneInfo {
  ttfbMs: number | null;
  totalLoadMs: number | null;
  homepageBytes: number | null;
  linksChecked: number;
  healthyLinksCount: number;
  brokenLinks: ReconBrokenLinkEntry[];
  redirectChains: ReconRedirectChainEntry[];
  mixedContent: ReconMixedContentEntry[];
  seoAndA11y: {
    titleLength: number;
    titleStatus: 'ok' | 'short' | 'long' | 'missing';
    descriptionLength: number;
    descriptionStatus: 'ok' | 'short' | 'long' | 'missing';
    hasCanonical: boolean;
    hasLangAttr: boolean;
    langValue: string;
    hasViewport: boolean;
    h1Count: number;
    hreflangCount: number;
    imagesTotal: number;
    imagesMissingAlt: number;
    hygieneScore: number;
  };
  note?: string;
}

export interface ReconScorecardFinding {
  severity: 'critical' | 'high' | 'medium' | 'low' | 'pass';
  category: string;
  title: string;
  detail: string;
  impactPoints: number;
}

export interface ReconRemediationSnippet {
  id: string;
  title: string;
  platform: 'Nginx' | 'Apache (.htaccess)' | 'DNS (TXT)' | 'Aplikacja / Cookie' | 'HTML / CSP';
  description: string;
  code: string;
}

export interface ReconSecurityScorecardInfo {
  score: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';
  summary: string;
  categoryScores: Array<{
    name: string;
    score: number;
    maxScore: number;
  }>;
  findings: ReconScorecardFinding[];
  remediations: ReconRemediationSnippet[];
}

export interface ReconConfig {
  screenshot: boolean;
  securityScorecard: boolean;
  exposureAndSecrets: boolean;
  extendedDns: boolean;
  linksAndHygiene: boolean;
  business: boolean;
  registries: boolean;
  bankingAndLegal: boolean;
  commsAndTeam: boolean;
  dpoAndPrivacy: boolean;
  githubIntel: boolean;
  emailIntel: boolean;
  tlsAndMailAudit: boolean;
  saasAndTracking: boolean;
  cloudAndCms: boolean;
  documentMeta: boolean;
  officeAndExif: boolean;
  reputation: boolean;
  reverseOsint: boolean;
  publicFiles: boolean;
  httpAndTech: boolean;
  dns: boolean;
  tls: boolean;
  rdapDomain: boolean;
  network: boolean;
  ctSubdomains: boolean;
  activeSubdomains: boolean;
  wayback: boolean;
  ecosystem: boolean;
}

export const DEFAULT_RECON_CONFIG: ReconConfig = {
  screenshot: true,
  securityScorecard: true,
  exposureAndSecrets: true,
  extendedDns: true,
  linksAndHygiene: true,
  business: true,
  registries: true,
  bankingAndLegal: true,
  commsAndTeam: true,
  dpoAndPrivacy: true,
  githubIntel: true,
  emailIntel: true,
  tlsAndMailAudit: true,
  saasAndTracking: true,
  cloudAndCms: true,
  documentMeta: true,
  officeAndExif: true,
  reputation: true,
  reverseOsint: true,
  publicFiles: true,
  httpAndTech: true,
  dns: true,
  tls: true,
  rdapDomain: true,
  network: true,
  ctSubdomains: true,
  activeSubdomains: true,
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
  emailIntel?: ReconEmailIntelInfo;
  saasAndTracking?: ReconSaasAndTrackingInfo;
  documentMeta?: ReconDocumentMetaInfo;
  reputation?: ReconReputationInfo;
  activeSubdomains?: ReconActiveSubdomainsInfo;
  dpoAndPrivacy?: ReconDpoPrivacyInfo;
  githubIntel?: ReconGithubIntelInfo;
  bankingAndLegal?: ReconLegalAndBankingInfo;
  commsAndTeam?: ReconCommsAndTeamInfo;
  tlsAndMailAudit?: ReconTlsAndMailAuditInfo;
  cloudAndCms?: ReconCloudAndCmsInfo;
  officeAndExif?: ReconOfficeAndExifInfo;
  reverseOsint?: ReconReverseOsintInfo;
  exposureAndSecrets?: ReconExposureAndSecretsInfo;
  extendedDns?: ReconExtendedDnsInfo;
  linksAndHygiene?: ReconLinksAndHygieneInfo;
  securityScorecard?: ReconSecurityScorecardInfo;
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
  previousSnapshots?: DomainReconResult[];
  tags?: string[];
  notes?: string;
}


