import {
  DEFAULT_CRAWLER_CONFIG,
  DEFAULT_RECON_CONFIG,
  type CrawlerConfig,
  type DomainReconResult,
  type ExtractedContact,
  type ExtractionResult,
  type ReconConfig,
  type ReconFeedLink,
  type ReconKrsRegistryEntry,
  type ReconSchemaEntity,
  type ReconSocialLink,
  type ReconVatRegistryEntry,
  type ReconViesRegistryEntry,
  type SavedReconRecord,
  type SavedScanRecord,
  type ScannedPageInfo,
} from '../types.ts';

const STORAGE_KEY = 'adresownik_scan_history_v1';
const CRAWLER_CONFIG_KEY = 'adresownik_crawler_config_v1';
const RECON_CONFIG_KEY = 'adresownik_recon_config_v1';
const RECON_HISTORY_KEY = 'adresownik_recon_history_v1';
const MAX_HISTORY_ITEMS = 25;
const MAX_RECON_HISTORY_ITEMS = 12;

export function loadCrawlerConfig(): CrawlerConfig {
  try {
    const raw = window.localStorage.getItem(CRAWLER_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_CRAWLER_CONFIG };
    const parsed = JSON.parse(raw) as Partial<CrawlerConfig>;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_CRAWLER_CONFIG };
    const merged: CrawlerConfig = {
      ...DEFAULT_CRAWLER_CONFIG,
      ...parsed,
    };
    if (
      typeof merged.userAgent === 'string' &&
      /adresownik/i.test(merged.userAgent)
    ) {
      merged.userAgent = DEFAULT_CRAWLER_CONFIG.userAgent;
    }
    return merged;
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

export function loadReconConfig(): ReconConfig {
  try {
    const raw = window.localStorage.getItem(RECON_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_RECON_CONFIG };
    const parsed = JSON.parse(raw) as Partial<ReconConfig>;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_RECON_CONFIG };
    return {
      ...DEFAULT_RECON_CONFIG,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_RECON_CONFIG };
  }
}

export function saveReconConfig(config: ReconConfig): void {
  try {
    window.localStorage.setItem(RECON_CONFIG_KEY, JSON.stringify(config));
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
      contactMap.set(next.email, {
        ...next,
        role: next.role || existing.role,
        verification: next.verification || existing.verification,
      });
    } else if ((!existing.role && next.role) || (!existing.verification && next.verification)) {
      contactMap.set(next.email, {
        ...existing,
        role: existing.role || next.role,
        verification: next.verification || existing.verification,
      });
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

  const mergedSubdomains = Array.from(
    new Set([
      ...(previous.ctSubdomainsDiscovered || []),
      ...(incoming.ctSubdomainsDiscovered || []),
    ])
  );

  return {
    ...incoming,
    finalUrl: incoming.finalUrl || previous.finalUrl,
    siteName: incoming.siteName || previous.siteName,
    pagesScanned: Array.from(pageMap.values()),
    contacts: mergedContacts,
    pendingUrls: incoming.pendingUrls ?? [],
    ctSubdomainsDiscovered: mergedSubdomains.length > 0 ? mergedSubdomains : undefined,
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

// ---------------------------------------------------------------------------
// Recon History & Resumable Crawl State
// ---------------------------------------------------------------------------

function stripSnapshotForArchive(res: DomainReconResult): DomainReconResult {
  return {
    ...res,
    thumbnail: undefined,
    pendingUrls: [],
    pagesScanned: res.pagesScanned?.slice(0, 40),
    publicFiles: res.publicFiles.map((f) => ({ ...f, content: '' })),
  };
}

function compactReconForStorage(record: SavedReconRecord): SavedReconRecord {
  const thumb = record.result.thumbnail;
  const compactThumb =
    thumb && thumb.dataUrl.length > 180_000
      ? {
          ...thumb,
          available: false,
          dataUrl: '',
          note: 'Miniaturka pominięta w pamięci podręcznej przeglądarki (zbyt duży rozmiar).',
        }
      : thumb;

  return {
    ...record,
    result: {
      ...record.result,
      thumbnail: compactThumb,
      pendingUrls: record.result.pendingUrls?.slice(0, 1500),
      publicFiles: record.result.publicFiles.map((f) => ({
        ...f,
        content: f.content.length > 12_000 ? f.content.slice(0, 12_000) : f.content,
      })),
    },
    previousSnapshots: record.previousSnapshots
      ? record.previousSnapshots.slice(0, 4).map(stripSnapshotForArchive)
      : undefined,
  };
}

export function loadReconHistory(): SavedReconRecord[] {
  try {
    const raw = window.localStorage.getItem(RECON_HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedReconRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as SavedReconRecord).id === 'string' &&
        Boolean((item as SavedReconRecord).result) &&
        Boolean((item as SavedReconRecord).result.business)
    );
  } catch {
    return [];
  }
}

export function saveReconHistory(records: SavedReconRecord[]): void {
  const trimmed = records.slice(0, MAX_RECON_HISTORY_ITEMS).map(compactReconForStorage);
  try {
    window.localStorage.setItem(RECON_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    try {
      window.localStorage.setItem(RECON_HISTORY_KEY, JSON.stringify(trimmed.slice(0, 4)));
    } catch {
      // ignore quota error
    }
  }
}

export function collectReconDomainState(
  records: SavedReconRecord[],
  rawUrl: string
): {
  baseRecord: SavedReconRecord | null;
  visitedUrls: string[];
  pendingUrls: string[];
} {
  const key = normalizeDomainKey(rawUrl);
  if (!key) return { baseRecord: null, visitedUrls: [], pendingUrls: [] };

  const matching = records.filter((rec) => {
    const recKey = normalizeDomainKey(
      rec.result.finalUrl || rec.result.targetUrl || rec.result.hostname
    );
    return recKey === key;
  });

  if (matching.length === 0) {
    return { baseRecord: null, visitedUrls: [], pendingUrls: [] };
  }

  const visitedSet = new Set<string>();
  const pendingSet = new Set<string>();

  for (const rec of matching) {
    for (const page of rec.result.pagesScanned || []) {
      if (page.url) visitedSet.add(page.url);
    }
    for (const extraUrl of rec.result.business.extraPagesChecked || []) {
      if (extraUrl) visitedSet.add(extraUrl);
    }
    if (rec.result.finalUrl) visitedSet.add(rec.result.finalUrl);
  }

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

function canonicalPhoneMergeKey(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00') && digits.length >= 11) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('48')) {
    return digits.slice(2);
  }
  return digits;
}

function mergePhoneLists(prev: string[], next: string[]): string[] {
  const map = new Map<string, string>();
  const add = (p: string) => {
    const key = canonicalPhoneMergeKey(p);
    if (!key) return;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, p);
      return;
    }
    const existingScore = (existing.startsWith('+') ? 4 : 0) + (/[\s-()]/.test(existing) ? 2 : 0);
    const nextScore = (p.startsWith('+') ? 4 : 0) + (/[\s-()]/.test(p) ? 2 : 0);
    if (nextScore > existingScore) map.set(key, p);
  };
  for (const p of prev) add(p);
  for (const p of next) add(p);
  return Array.from(map.values());
}

export function mergeDomainReconResults(
  previous: DomainReconResult,
  incoming: DomainReconResult
): DomainReconResult {
  const mergeUniqueStrings = (a: string[], b: string[]): string[] =>
    Array.from(new Set([...a, ...b]));

  const socialMap = new Map<string, ReconSocialLink>();
  for (const item of [...previous.business.socialLinks, ...incoming.business.socialLinks]) {
    socialMap.set(item.url, item);
  }

  const feedMap = new Map<string, ReconFeedLink>();
  for (const item of [...previous.business.feeds, ...incoming.business.feeds]) {
    feedMap.set(item.url, item);
  }

  const schemaMap = new Map<string, ReconSchemaEntity>();
  for (const item of [...previous.business.schemaEntities, ...incoming.business.schemaEntities]) {
    schemaMap.set(`${item.type}|${item.name}`, item);
  }

  const pageMap = new Map<string, ScannedPageInfo>();
  for (const p of previous.pagesScanned || []) {
    pageMap.set(p.url || p.title, p);
  }
  for (const p of incoming.pagesScanned || []) {
    pageMap.set(p.url || p.title, p);
  }

  const vatMap = new Map<string, ReconVatRegistryEntry>();
  for (const v of [...previous.registries.vatList, ...incoming.registries.vatList]) {
    vatMap.set(v.nip, v);
  }
  const krsMap = new Map<string, ReconKrsRegistryEntry>();
  for (const k of [...previous.registries.krsList, ...incoming.registries.krsList]) {
    krsMap.set(k.krs, k);
  }
  const viesMap = new Map<string, ReconViesRegistryEntry>();
  for (const v of [...previous.registries.viesList, ...incoming.registries.viesList]) {
    viesMap.set(v.vatCode, v);
  }

  const prevMod = previous.enabledModules;
  const incMod = incoming.enabledModules;

  const mergedEnabledModules: ReconConfig = {
    screenshot: prevMod.screenshot || incMod.screenshot,
    securityScorecard: Boolean(prevMod.securityScorecard || incMod.securityScorecard),
    exposureAndSecrets: Boolean(prevMod.exposureAndSecrets || incMod.exposureAndSecrets),
    extendedDns: Boolean(prevMod.extendedDns || incMod.extendedDns),
    linksAndHygiene: Boolean(prevMod.linksAndHygiene || incMod.linksAndHygiene),
    business: prevMod.business || incMod.business,
    registries: prevMod.registries || incMod.registries,
    bankingAndLegal: Boolean(prevMod.bankingAndLegal || incMod.bankingAndLegal),
    commsAndTeam: Boolean(prevMod.commsAndTeam || incMod.commsAndTeam),
    dpoAndPrivacy: Boolean(prevMod.dpoAndPrivacy || incMod.dpoAndPrivacy),
    githubIntel: Boolean(prevMod.githubIntel || incMod.githubIntel),
    emailIntel: prevMod.emailIntel || incMod.emailIntel,
    tlsAndMailAudit: Boolean(prevMod.tlsAndMailAudit || incMod.tlsAndMailAudit),
    saasAndTracking: prevMod.saasAndTracking || incMod.saasAndTracking,
    cloudAndCms: Boolean(prevMod.cloudAndCms || incMod.cloudAndCms),
    documentMeta: prevMod.documentMeta || incMod.documentMeta,
    officeAndExif: Boolean(prevMod.officeAndExif || incMod.officeAndExif),
    reputation: prevMod.reputation || incMod.reputation,
    reverseOsint: Boolean(prevMod.reverseOsint || incMod.reverseOsint),
    publicFiles: prevMod.publicFiles || incMod.publicFiles,
    httpAndTech: prevMod.httpAndTech || incMod.httpAndTech,
    dns: prevMod.dns || incMod.dns,
    tls: prevMod.tls || incMod.tls,
    rdapDomain: prevMod.rdapDomain || incMod.rdapDomain,
    network: prevMod.network || incMod.network,
    ctSubdomains: prevMod.ctSubdomains || incMod.ctSubdomains,
    activeSubdomains: Boolean(prevMod.activeSubdomains || incMod.activeSubdomains),
    wayback: prevMod.wayback || incMod.wayback,
    ecosystem: prevMod.ecosystem || incMod.ecosystem,
  };

  const mergedMeta = {
    title: incoming.business.meta.title || previous.business.meta.title,
    description: incoming.business.meta.description || previous.business.meta.description,
    canonical: incoming.business.meta.canonical || previous.business.meta.canonical,
    language: incoming.business.meta.language || previous.business.meta.language,
    generator: incoming.business.meta.generator || previous.business.meta.generator,
    ogTitle: incoming.business.meta.ogTitle || previous.business.meta.ogTitle,
    ogDescription: incoming.business.meta.ogDescription || previous.business.meta.ogDescription,
    ogSiteName: incoming.business.meta.ogSiteName || previous.business.meta.ogSiteName,
    ogType: incoming.business.meta.ogType || previous.business.meta.ogType,
    ogImage: incoming.business.meta.ogImage || previous.business.meta.ogImage,
    twitterCard: incoming.business.meta.twitterCard || previous.business.meta.twitterCard,
    twitterSite: incoming.business.meta.twitterSite || previous.business.meta.twitterSite,
  };

  return {
    ...incoming,
    finalUrl: incoming.finalUrl || previous.finalUrl,
    origin: incoming.origin || previous.origin,
    hostname: incoming.hostname || previous.hostname,
    apexDomain: incoming.apexDomain || previous.apexDomain,
    enabledModules: mergedEnabledModules,
    thumbnail:
      incMod.screenshot && incoming.thumbnail?.available
        ? incoming.thumbnail
        : previous.thumbnail?.available
          ? previous.thumbnail
          : incoming.thumbnail || previous.thumbnail,
    business: {
      phones: mergePhoneLists(previous.business.phones, incoming.business.phones),
      addresses: mergeUniqueStrings(previous.business.addresses, incoming.business.addresses),
      openingHours: mergeUniqueStrings(previous.business.openingHours, incoming.business.openingHours),
      identifiers: {
        nip: mergeUniqueStrings(previous.business.identifiers.nip, incoming.business.identifiers.nip),
        regon: mergeUniqueStrings(previous.business.identifiers.regon, incoming.business.identifiers.regon),
        krs: mergeUniqueStrings(previous.business.identifiers.krs, incoming.business.identifiers.krs),
        vatEu: mergeUniqueStrings(previous.business.identifiers.vatEu, incoming.business.identifiers.vatEu),
      },
      socialLinks: Array.from(socialMap.values()),
      feeds: Array.from(feedMap.values()),
      meta: mergedMeta,
      schemaEntities: Array.from(schemaMap.values()),
      extraPagesChecked: mergeUniqueStrings(
        previous.business.extraPagesChecked,
        incoming.business.extraPagesChecked
      ),
    },
    publicFiles: incMod.publicFiles ? incoming.publicFiles : previous.publicFiles,
    httpAndTech:
      incMod.httpAndTech && incoming.httpAndTech.statusCode > 0
        ? incoming.httpAndTech
        : previous.httpAndTech,
    dns: incMod.dns ? incoming.dns : previous.dns,
    tls: incMod.tls ? incoming.tls : previous.tls,
    rdapDomain: incMod.rdapDomain ? incoming.rdapDomain : previous.rdapDomain,
    network: incMod.network ? incoming.network : previous.network,
    ctSubdomains: incMod.ctSubdomains ? incoming.ctSubdomains : previous.ctSubdomains,
    wayback: incMod.wayback ? incoming.wayback : previous.wayback,
    ecosystem: incMod.ecosystem ? incoming.ecosystem : previous.ecosystem,
    emailIntel:
      incMod.emailIntel && incoming.emailIntel
        ? incoming.emailIntel
        : previous.emailIntel || incoming.emailIntel,
    saasAndTracking:
      incMod.saasAndTracking && incoming.saasAndTracking
        ? incoming.saasAndTracking
        : previous.saasAndTracking || incoming.saasAndTracking,
    documentMeta:
      incMod.documentMeta && incoming.documentMeta
        ? incoming.documentMeta
        : previous.documentMeta || incoming.documentMeta,
    reputation:
      incMod.reputation && incoming.reputation
        ? incoming.reputation
        : previous.reputation || incoming.reputation,
    activeSubdomains:
      incMod.activeSubdomains && incoming.activeSubdomains
        ? incoming.activeSubdomains
        : previous.activeSubdomains || incoming.activeSubdomains,
    dpoAndPrivacy:
      incMod.dpoAndPrivacy && incoming.dpoAndPrivacy?.found
        ? incoming.dpoAndPrivacy
        : previous.dpoAndPrivacy?.found
          ? previous.dpoAndPrivacy
          : incoming.dpoAndPrivacy || previous.dpoAndPrivacy,
    githubIntel:
      incMod.githubIntel && incoming.githubIntel
        ? incoming.githubIntel
        : previous.githubIntel || incoming.githubIntel,
    bankingAndLegal:
      incMod.bankingAndLegal && incoming.bankingAndLegal
        ? incoming.bankingAndLegal
        : previous.bankingAndLegal || incoming.bankingAndLegal,
    commsAndTeam:
      incMod.commsAndTeam && incoming.commsAndTeam
        ? incoming.commsAndTeam
        : previous.commsAndTeam || incoming.commsAndTeam,
    tlsAndMailAudit:
      incMod.tlsAndMailAudit && incoming.tlsAndMailAudit
        ? incoming.tlsAndMailAudit
        : previous.tlsAndMailAudit || incoming.tlsAndMailAudit,
    cloudAndCms:
      incMod.cloudAndCms && incoming.cloudAndCms
        ? incoming.cloudAndCms
        : previous.cloudAndCms || incoming.cloudAndCms,
    officeAndExif:
      incMod.officeAndExif && incoming.officeAndExif
        ? incoming.officeAndExif
        : previous.officeAndExif || incoming.officeAndExif,
    reverseOsint:
      incMod.reverseOsint && incoming.reverseOsint
        ? incoming.reverseOsint
        : previous.reverseOsint || incoming.reverseOsint,
    exposureAndSecrets:
      incMod.exposureAndSecrets && incoming.exposureAndSecrets
        ? incoming.exposureAndSecrets
        : previous.exposureAndSecrets || incoming.exposureAndSecrets,
    extendedDns:
      incMod.extendedDns && incoming.extendedDns
        ? incoming.extendedDns
        : previous.extendedDns || incoming.extendedDns,
    linksAndHygiene:
      incMod.linksAndHygiene && incoming.linksAndHygiene
        ? incoming.linksAndHygiene
        : previous.linksAndHygiene || incoming.linksAndHygiene,
    securityScorecard:
      incMod.securityScorecard && incoming.securityScorecard
        ? incoming.securityScorecard
        : previous.securityScorecard || incoming.securityScorecard,
    registries: {
      checked: previous.registries.checked || incoming.registries.checked,
      vatList: Array.from(vatMap.values()),
      krsList: Array.from(krsMap.values()),
      viesList: Array.from(viesMap.values()),
      notes: mergeUniqueStrings(previous.registries.notes, incoming.registries.notes),
    },
    pagesScanned: Array.from(pageMap.values()),
    pendingUrls: incoming.pendingUrls ?? [],
    skippedAlreadyScanned: incoming.skippedAlreadyScanned ?? previous.skippedAlreadyScanned,
    stoppedEarly: incoming.stoppedEarly,
    warnings: incoming.warnings,
    diagnostics: incoming.diagnostics || previous.diagnostics,
  };
}

function buildArchivedSnapshots(
  existing: SavedReconRecord | undefined,
  nextResult: DomainReconResult
): DomainReconResult[] | undefined {
  if (!existing) return undefined;
  const prevList = existing.previousSnapshots || [];
  if (existing.result.scannedAt === nextResult.scannedAt) {
    return prevList.length > 0 ? prevList : undefined;
  }
  const archived = [
    stripSnapshotForArchive(existing.result),
    ...prevList.filter((s) => s.scannedAt !== existing.result.scannedAt),
  ].slice(0, 4);
  return archived;
}

export function upsertReconRecord(
  current: SavedReconRecord[],
  result: DomainReconResult,
  replaceRecordId?: string | null
): { records: SavedReconRecord[]; active: SavedReconRecord } {
  if (replaceRecordId) {
    const existing = current.find((rec) => rec.id === replaceRecordId);
    if (existing) {
      const updated: SavedReconRecord = {
        id: replaceRecordId,
        result,
        previousSnapshots: buildArchivedSnapshots(existing, result),
        tags: existing.tags,
        notes: existing.notes,
      };
      const rest = current.filter((rec) => rec.id !== replaceRecordId);
      const next = [updated, ...rest].slice(0, MAX_RECON_HISTORY_ITEMS);
      saveReconHistory(next);
      return { records: next, active: updated };
    }
  }

  const domainKey = normalizeDomainKey(result.finalUrl || result.targetUrl || result.hostname);
  const existingByDomain = current.find(
    (rec) =>
      normalizeDomainKey(rec.result.finalUrl || rec.result.targetUrl || rec.result.hostname) ===
      domainKey
  );
  const id = existingByDomain?.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const created: SavedReconRecord = {
    id,
    result,
    previousSnapshots: buildArchivedSnapshots(existingByDomain, result),
    tags: existingByDomain?.tags,
    notes: existingByDomain?.notes,
  };
  const rest = current.filter((rec) => rec.id !== id);
  const next = [created, ...rest].slice(0, MAX_RECON_HISTORY_ITEMS);
  saveReconHistory(next);
  return { records: next, active: created };
}

export function sanitizeTagsList(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = raw.trim().slice(0, 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 12) break;
  }
  return out;
}

export function updateReconRecordMeta(
  current: SavedReconRecord[],
  recordId: string,
  meta: { tags?: string[]; notes?: string }
): SavedReconRecord[] {
  const next = current.map((rec) => {
    if (rec.id !== recordId) return rec;
    return {
      ...rec,
      tags: meta.tags !== undefined ? sanitizeTagsList(meta.tags) : rec.tags,
      notes: meta.notes !== undefined ? meta.notes.slice(0, 4000) : rec.notes,
    };
  });
  saveReconHistory(next);
  return next;
}

export function updateScanRecordMeta(
  current: SavedScanRecord[],
  recordId: string,
  meta: { tags?: string[]; notes?: string }
): SavedScanRecord[] {
  const next = current.map((rec) => {
    if (rec.id !== recordId) return rec;
    return {
      ...rec,
      tags: meta.tags !== undefined ? sanitizeTagsList(meta.tags) : rec.tags,
      notes: meta.notes !== undefined ? meta.notes.slice(0, 4000) : rec.notes,
    };
  });
  saveScanHistory(next);
  return next;
}
