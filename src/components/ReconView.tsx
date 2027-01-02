import {
  AlertCircle,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileDown,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Lock,
  Mail,
  Maximize2,
  Network,
  Play,
  RotateCcw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import {
  DEFAULT_RECON_CONFIG,
  type CrawlerConfig,
  type DomainReconResult,
  type ExtractedContact,
  type ReconConfig,
  type ReconProgress,
  type ReconPublicFile,
  type SavedReconRecord,
} from '../types.ts';
import {
  buildExportFilename,
  formatDuration,
  formatShortPath,
  isSafeHttpUrl,
  triggerFileDownload,
} from '../utils/export.ts';
import { RECON_TOGGLE_HELP } from '../utils/optionHelp.ts';
import { reconToMarkdown } from '../utils/markdownExport.ts';
import { RECON_DESCRIPTIONS } from '../utils/reconDescriptions.ts';
import { AppLogo } from './AppLogo.tsx';
import {
  countEnabledCrawlerFeatures,
  CrawlerSettingsPanel,
} from './CrawlerSettingsPanel.tsx';
import { InfoPopover } from './InfoPopover.tsx';
import { OsintGraph } from './OsintGraph.tsx';
import { ReconAdvancedSections } from './ReconAdvancedSections.tsx';
import {
  countEnabledReconModules,
  RECON_OPTION_SPECS,
  ReconConfigPanel,
} from './ReconConfigPanel.tsx';
import { ReconDeepOsintSections } from './ReconDeepOsintSections.tsx';
import { ReconDiffView } from './ReconDiffView.tsx';
import { ReconExtendedSections } from './ReconExtendedSections.tsx';
import { ReconIntelligenceSections } from './ReconIntelligenceSections.tsx';
import { ReconSecurityAuditSections } from './ReconSecurityAuditSections.tsx';
import { RecordTagsNotesBar } from './RecordTagsNotesBar.tsx';

type ReconSectionTab =
  | 'all'
  | 'security'
  | 'graph'
  | 'diff'
  | 'business'
  | 'files'
  | 'http'
  | 'dns_tls'
  | 'subdomains'
  | 'deep';

const RECON_SUBPAGE_PRESETS = [30, 50, 100, 200, 500, 1000] as const;
const RECON_MAX_SUBPAGES_LIMIT = 1000;

interface ReconViewProps {
  urlInput: string;
  onUrlInputChange: (next: string) => void;
  config: ReconConfig;
  onConfigChange: (next: ReconConfig) => void;
  crawlSubpages: boolean;
  onCrawlSubpagesChange: (next: boolean) => void;
  maxSubpagesInput: string;
  parsedMaxSubpages: number;
  onMaxSubpagesInputChange: (raw: string) => void;
  onMaxSubpagesPresetSelect: (preset: number) => void;
  onMaxSubpagesBlur: () => void;
  skipVisited: boolean;
  onSkipVisitedChange: (next: boolean) => void;
  visitedCount: number;
  pendingQueueCount: number;
  crawlerConfig: CrawlerConfig;
  onCrawlerConfigChange: (next: CrawlerConfig) => void;
  onResetCrawlerConfig: () => void;
  result: DomainReconResult | null;
  loading: boolean;
  pdfLoading: boolean;
  progress: ReconProgress | null;
  error: string | null;
  onRunRecon: (url: string) => void;
  onRunManualRecon: (content: string, label: string, checkRegistries: boolean) => void;
  onDownloadPdf: () => void;
  matchedScannerContacts?: ExtractedContact[];
  includeScannerContactsInPdf?: boolean;
  onIncludeScannerContactsInPdfChange?: (next: boolean) => void;
  onContinueNextBatch: () => void;
  onFreshRescan: () => void;
  onStopRecon: () => void;
  onSendToEmailScanner: (url: string) => void;
  allReconHistory?: SavedReconRecord[];
  previousSnapshots?: DomainReconResult[];
  tags?: string[];
  notes?: string;
  onUpdateRecordMeta?: (next: { tags?: string[]; notes?: string }) => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

function isSafeImageDataUrl(url?: string): boolean {
  if (!url) return false;
  return /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(url);
}

export function ReconView({
  urlInput,
  onUrlInputChange,
  config,
  onConfigChange,
  crawlSubpages,
  onCrawlSubpagesChange,
  maxSubpagesInput,
  parsedMaxSubpages,
  onMaxSubpagesInputChange,
  onMaxSubpagesPresetSelect,
  onMaxSubpagesBlur,
  skipVisited,
  onSkipVisitedChange,
  visitedCount,
  pendingQueueCount,
  crawlerConfig,
  onCrawlerConfigChange,
  onResetCrawlerConfig,
  result,
  loading,
  pdfLoading,
  progress,
  error,
  onRunRecon,
  onRunManualRecon,
  onDownloadPdf,
  matchedScannerContacts = [],
  includeScannerContactsInPdf = true,
  onIncludeScannerContactsInPdfChange,
  onContinueNextBatch,
  onFreshRescan,
  onStopRecon,
  onSendToEmailScanner,
  allReconHistory = [],
  previousSnapshots = [],
  tags = [],
  notes = '',
  onUpdateRecordMeta,
}: ReconViewProps) {
  const [reconInputMode, setReconInputMode] = useState<'url' | 'manual'>('url');
  const [manualContent, setManualContent] = useState('');
  const [manualLabel, setManualLabel] = useState('');
  const [manualCheckRegistries, setManualCheckRegistries] = useState(true);
  const [sectionTab, setSectionTab] = useState<ReconSectionTab>('all');
  const [showOptionsPanel, setShowOptionsPanel] = useState(true);
  const [showCrawlerSettings, setShowCrawlerSettings] = useState(false);
  const [previewFile, setPreviewFile] = useState<ReconPublicFile | null>(null);
  const [thumbnailLightboxOpen, setThumbnailLightboxOpen] = useState(false);
  const [showAllSan, setShowAllSan] = useState(false);
  const [showAllTxt, setShowAllTxt] = useState(false);
  const [showCheckedPages, setShowCheckedPages] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const enabledModuleCount = useMemo(() => countEnabledReconModules(config), [config]);
  const enabledCrawlerFeatureCount = useMemo(
    () => countEnabledCrawlerFeatures(crawlerConfig),
    [crawlerConfig]
  );
  const resultModules: ReconConfig = result?.enabledModules || DEFAULT_RECON_CONFIG;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (enabledModuleCount === 0) return;
    onRunRecon(urlInput);
  };

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    onRunManualRecon(manualContent, manualLabel, manualCheckRegistries);
  };

  const handleSwitchToManualWithDomain = (domainHint?: string) => {
    if (domainHint && !manualLabel.trim()) {
      setManualLabel(domainHint);
    }
    setReconInputMode('manual');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopy = async (id: string, value: string) => {
    if (!value) return;
    if (await copyText(value)) {
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1800);
    }
  };

  const handleExportJson = () => {
    if (!result) return;
    triggerFileDownload(
      JSON.stringify(result, null, 2),
      buildExportFilename(`rekonesans-${result.hostname}`, 'json'),
      'application/json;charset=utf-8;'
    );
  };

  const handleExportMarkdown = () => {
    if (!result) return;
    const md = reconToMarkdown(result, {
      tags,
      notes,
      attachedContacts: includeScannerContactsInPdf ? matchedScannerContacts : [],
    });
    triggerFileDownload(
      md,
      buildExportFilename(`rekonesans-${result.hostname}`, 'md'),
      'text/markdown;charset=utf-8;'
    );
  };

  const summaryStats = useMemo(() => {
    if (!result) return null;
    const foundFiles = result.publicFiles.filter((f) => f.found).length;
    const presentSecHeaders = result.httpAndTech.securityHeaders.filter((h) => h.present).length;
    const totalSecHeaders = result.httpAndTech.securityHeaders.length;
    const idCount =
      result.business.identifiers.nip.length +
      result.business.identifiers.regon.length +
      result.business.identifiers.krs.length +
      result.business.identifiers.vatEu.length;
    const scannedCount = result.pagesScanned?.length ?? result.business.extraPagesChecked.length;
    const pendingCount = result.pendingUrls?.length ?? 0;
    return {
      foundFiles,
      totalFiles: result.publicFiles.length,
      presentSecHeaders,
      totalSecHeaders,
      techCount: result.httpAndTech.technologies.length,
      idCount,
      sanCount: result.tls.sanTotalCount,
      scannedCount,
      pendingCount,
    };
  }, [result]);

  const visibleTabIds = useMemo(() => {
    const ids = new Set<ReconSectionTab>(['all', 'graph', 'diff']);
    if (
      resultModules.securityScorecard ||
      resultModules.exposureAndSecrets ||
      resultModules.linksAndHygiene ||
      Boolean(result?.securityScorecard)
    ) {
      ids.add('security');
    }
    if (
      resultModules.business ||
      resultModules.registries ||
      resultModules.bankingAndLegal ||
      resultModules.commsAndTeam
    ) {
      ids.add('business');
    }
    if (resultModules.publicFiles || resultModules.wayback || resultModules.ecosystem) {
      ids.add('files');
    }
    if (resultModules.httpAndTech || resultModules.cloudAndCms) ids.add('http');
    if (
      resultModules.dns ||
      resultModules.tls ||
      resultModules.rdapDomain ||
      resultModules.network ||
      resultModules.tlsAndMailAudit ||
      resultModules.extendedDns
    ) {
      ids.add('dns_tls');
    }
    if (resultModules.ctSubdomains || resultModules.activeSubdomains) ids.add('subdomains');
    if (
      resultModules.emailIntel ||
      resultModules.saasAndTracking ||
      resultModules.documentMeta ||
      resultModules.reputation ||
      resultModules.dpoAndPrivacy ||
      resultModules.githubIntel ||
      resultModules.officeAndExif ||
      resultModules.reverseOsint
    ) {
      ids.add('deep');
    }
    return ids;
  }, [resultModules, result?.securityScorecard]);

  const activeSectionTab: ReconSectionTab = visibleTabIds.has(sectionTab) ? sectionTab : 'all';

  const showSection = (tab: Exclude<ReconSectionTab, 'all'>) =>
    activeSectionTab === 'all' || activeSectionTab === tab;

  return (
    <div className="space-y-8">
      {/* Header & Input Form */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="flex items-start gap-3.5 max-w-2xl">
            <AppLogo size={42} className="mt-0.5 hidden sm:inline-flex" />
            <div className="space-y-1.5 min-w-0">
              <div className="flex items-center gap-2.5">
                <AppLogo size={32} className="sm:hidden" />
                <h1
                  className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900"
                  style={{ textWrap: 'balance' }}
                >
                  Pasywny rekonesans domeny
                </h1>
              </div>
              <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed">
                Zbiera publiczne informacje o witrynie i jej właścicielu: dane kontaktowe (telefony,
                adresy) i identyfikatory firmowe (NIP, REGON, KRS, VAT-EU + Biała Lista VAT, KRS,
                VIES) z przeszukiwaniem do 1000 podstron partiami i wznawianiem serii, pliki
                publiczne, nagłówki HTTP, technologie, DNS, SSL/TLS, RDAP/WHOIS, IP/ASN, subdomeny
                CT oraz Wayback Machine.
              </p>
            </div>
          </div>

          {/* Workspace Mode Switch */}
          <div
            role="tablist"
            aria-label="Tryb wprowadzania danych w rekonesansie"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={reconInputMode === 'url'}
              onClick={() => setReconInputMode('url')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                reconInputMode === 'url'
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
              aria-selected={reconInputMode === 'manual'}
              onClick={() => {
                if (!manualLabel.trim() && (urlInput.trim() || result?.hostname)) {
                  setManualLabel(result?.hostname || urlInput.trim());
                }
                setReconInputMode('manual');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                reconInputMode === 'manual'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Wklej tekst / HTML</span>
            </button>
          </div>
        </div>

        {reconInputMode === 'url' ? (
        <form
          onSubmit={handleSubmit}
          className="p-5 border border-slate-200 rounded-xl bg-slate-50/60 space-y-4"
        >
          <div className="flex flex-col sm:flex-row gap-3">
            <label htmlFor="recon-target-url" className="sr-only">
              Adres strony internetowej do rekonesansu
            </label>
            <input
              id="recon-target-url"
              type="text"
              inputMode="url"
              value={urlInput}
              onChange={(e) => onUrlInputChange(e.target.value)}
              placeholder="https://przykladowa-firma.pl"
              disabled={loading}
              className="flex-1 min-w-0 px-4 py-3 text-sm sm:text-base font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 disabled:bg-slate-100 transition-colors"
            />
            {loading ? (
              <button
                type="button"
                onClick={onStopRecon}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Zatrzymaj</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={enabledModuleCount === 0}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:bg-slate-300 disabled:text-slate-500 transition-colors whitespace-nowrap shrink-0"
              >
                <span>
                  {skipVisited && visitedCount > 0 && pendingQueueCount > 0
                    ? 'Skanuj kolejne podstrony'
                    : 'Uruchom rekonesans'}
                </span>
              </button>
            )}
          </div>

          {/* Subpage Crawling Controls (matching Email Scanner up to 1000 pages) */}
          <div className="flex flex-col gap-3 pt-1 text-xs text-slate-600">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
                <div className="inline-flex items-center gap-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={crawlSubpages}
                      onChange={(e) => onCrawlSubpagesChange(e.target.checked)}
                      disabled={loading}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                    />
                    <span className="font-medium text-slate-700">
                      Przeszukaj podstrony (partiami)
                    </span>
                  </label>
                  <InfoPopover
                    title={RECON_TOGGLE_HELP.crawlSubpages.title}
                    description={RECON_TOGGLE_HELP.crawlSubpages.description}
                    details={RECON_TOGGLE_HELP.crawlSubpages.details}
                    tip={RECON_TOGGLE_HELP.crawlSubpages.tip}
                  />
                </div>

                {crawlSubpages && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-slate-500">Ilość podstron:</span>

                    <div
                      role="group"
                      aria-label="Szybki wybór liczby podstron w rekonesansie"
                      className="inline-flex items-center p-0.5 bg-slate-200/75 rounded-lg"
                    >
                      {RECON_SUBPAGE_PRESETS.map((preset) => {
                        const isActive = parsedMaxSubpages === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            disabled={loading}
                            onClick={() => onMaxSubpagesPresetSelect(preset)}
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
                      <label htmlFor="recon-custom-subpages" className="sr-only">
                        Wpisz własną liczbę podstron do rekonesansu
                      </label>
                      <input
                        id="recon-custom-subpages"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={RECON_MAX_SUBPAGES_LIMIT}
                        value={maxSubpagesInput}
                        onChange={(e) => onMaxSubpagesInputChange(e.target.value)}
                        onBlur={onMaxSubpagesBlur}
                        disabled={loading}
                        placeholder="np. 150"
                        className="w-20 px-2.5 py-1 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 disabled:bg-slate-100"
                      />
                      <span className="text-slate-400 whitespace-nowrap">
                        maks. {RECON_MAX_SUBPAGES_LIMIT}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={loading || enabledModuleCount === 0}
                onClick={() => {
                  const sample = 'https://www.ietf.org';
                  onUrlInputChange(sample);
                  onRunRecon(sample);
                }}
                className="font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap shrink-0 self-start lg:self-auto disabled:opacity-50"
              >
                Przetestuj na przykładowej domenie
              </button>
            </div>

            {/* Incremental / Resumable Crawl Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/80">
              <div className="inline-flex items-center gap-1">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={skipVisited}
                    onChange={(e) => onSkipVisitedChange(e.target.checked)}
                    disabled={loading}
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  <span>
                    Pomijaj już przeskanowane podstrony tej domeny (dobieraj tylko kolejne serie)
                  </span>
                </label>
                <InfoPopover
                  title={RECON_TOGGLE_HELP.skipVisited.title}
                  description={RECON_TOGGLE_HELP.skipVisited.description}
                  details={RECON_TOGGLE_HELP.skipVisited.details}
                  tip={RECON_TOGGLE_HELP.skipVisited.tip}
                />
              </div>

              {visitedCount > 0 && (
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
                  <span>
                    Już sprawdzone:{' '}
                    <strong className="font-mono font-medium text-slate-900">
                      {visitedCount}
                    </strong>
                    <span className="mx-1.5 text-slate-300">·</span>
                    Kolejne w kolejce:{' '}
                    <strong className="font-mono font-medium text-slate-900">
                      {pendingQueueCount}
                    </strong>
                  </span>
                  {!loading && (
                    <button
                      type="button"
                      onClick={onFreshRescan}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 underline whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Skanuj od zera</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Toggle Buttons: Zakres poszukiwań + Ustawienia crawlera */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1">
              <button
                type="button"
                onClick={() => setShowOptionsPanel((v) => !v)}
                aria-expanded={showOptionsPanel}
                className="inline-flex items-center gap-2 font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  Zakres poszukiwań ({enabledModuleCount}/{RECON_OPTION_SPECS.length} TAK)
                </span>
                {showOptionsPanel ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowCrawlerSettings((v) => !v)}
                aria-expanded={showCrawlerSettings}
                className="inline-flex items-center gap-2 font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  Ustawienia crawlera ({enabledCrawlerFeatureCount}/11 aktywne)
                </span>
                {showCrawlerSettings ? (
                  <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
            </div>

            {showOptionsPanel && (
              <ReconConfigPanel
                config={config}
                disabled={loading}
                onChange={onConfigChange}
              />
            )}

            {showCrawlerSettings && (
              <CrawlerSettingsPanel
                config={crawlerConfig}
                disabled={loading}
                onChange={onCrawlerConfigChange}
                onReset={onResetCrawlerConfig}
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
              htmlFor="recon-manual-content"
              className="block text-xs font-medium text-slate-700"
            >
              Wklej skopiowany tekst ze strony (np. zakładka Kontakt, Polityka prywatności, stopka)
              lub kod źródłowy HTML — przydatne, gdy strona jest chroniona przez Cloudflare / WAF
              albo wymaga logowania
            </label>
            <textarea
              id="recon-manual-content"
              rows={7}
              value={manualContent}
              onChange={(e) => setManualContent(e.target.value)}
              placeholder="np. Firma Sp. z o.o., ul. Przykładowa 10, 00-001 Warszawa&#10;Tel.: 123-123-123, NIP: 521-041-71-57, KRS: 0000000000&#10;lub wklej cały kod HTML strony skopiowany z przeglądarki..."
              disabled={loading}
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15"
            />
          </div>

          <div className="flex flex-col gap-3">
            <div className="inline-flex items-center gap-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={manualCheckRegistries}
                  onChange={(e) => setManualCheckRegistries(e.target.checked)}
                  disabled={loading}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <span>
                  Automatycznie sprawdź wykryte NIP / KRS / VAT-EU w rejestrach (Biała Lista VAT MF,
                  KRS, VIES)
                </span>
              </label>
              <InfoPopover
                title={RECON_TOGGLE_HELP.manualCheckRegistries.title}
                description={RECON_TOGGLE_HELP.manualCheckRegistries.description}
                details={RECON_TOGGLE_HELP.manualCheckRegistries.details}
                tip={RECON_TOGGLE_HELP.manualCheckRegistries.tip}
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
                <input
                  type="text"
                  value={manualLabel}
                  onChange={(e) => setManualLabel(e.target.value)}
                  placeholder={urlInput.trim() || 'Domena lub nazwa źródła (np. zerozaufania.pl)'}
                  disabled={loading}
                  className="sm:max-w-xs w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:border-blue-700"
                />
                {result && !result.finalUrl.startsWith('https://wklejona-tresc.local') && (
                  <span className="text-[11px] text-slate-500">
                    Podanie domeny <strong className="font-mono text-slate-700">{result.hostname}</strong> połączy
                    wyniki z aktywnym raportem DNS/TLS/RDAP.
                  </span>
                )}
              </div>

              {loading ? (
                <button
                  type="button"
                  onClick={onStopRecon}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Zatrzymaj</span>
                </button>
              ) : (
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Analizuj wklejoną treść</span>
                </button>
              )}
            </div>
          </div>
        </form>
        )}

        {/* Live Progress Bar Panel */}
        {loading && progress && (
          <div
            role="status"
            aria-live="polite"
            className="p-5 border border-slate-200 rounded-xl bg-white space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700 shrink-0" />
                <span className="text-sm font-medium text-slate-900">
                  {progress.currentStepLabel}
                </span>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="font-mono text-xs tabular-nums text-slate-700">
                  {progress.completedSteps} / {progress.totalSteps} etapów ·{' '}
                  <strong className="font-semibold text-slate-900">{progress.percent}%</strong>
                </span>
                <span className="font-mono text-xs tabular-nums text-slate-400">
                  {formatDuration(progress.elapsedMs)}
                </span>
              </div>
            </div>

            <div
              role="progressbar"
              aria-valuenow={progress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Postęp rekonesansu domeny"
              className="h-2 w-full bg-slate-100 rounded-full overflow-hidden"
            >
              <div
                className="h-full w-full bg-blue-700 origin-left transition-transform duration-200 ease-out"
                style={{
                  transform: `scaleX(${Math.max(0.05, Math.min(1, progress.percent / 100))})`,
                }}
              />
            </div>

            {progress.crawlTargetPages !== undefined && progress.crawlTargetPages > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums pt-0.5">
                <span>
                  Podstrony:{' '}
                  <strong className="font-mono text-slate-900">
                    {progress.crawlScannedPages ?? 0}/{progress.crawlTargetPages}
                  </strong>
                  {progress.crawlBatchIndex ? ` · Partia #${progress.crawlBatchIndex}` : ''}
                  {progress.crawlQueueSize !== undefined
                    ? ` · W kolejce: ${progress.crawlQueueSize}`
                    : ''}
                </span>
                <span>
                  Wykryto w tej serii:{' '}
                  <strong className="font-mono text-slate-900">
                    {progress.phonesFound ?? 0} tel.
                  </strong>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <strong className="font-mono text-slate-900">
                    {progress.idsFound ?? 0} ID (NIP/REGON/KRS)
                  </strong>
                </span>
              </div>
            )}

            {progress.currentUrls && progress.currentUrls.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500">
                <span className="font-sans text-slate-400">Aktualnie:</span>
                {progress.currentUrls.slice(0, 4).map((u) => (
                  <span key={u} className="truncate max-w-xs">
                    {formatShortPath(u)}
                  </span>
                ))}
              </div>
            )}

            {progress.completedLabels.length > 0 && (
              <ul className="pt-1 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">
                {progress.completedLabels.map((lbl, idx) => (
                  <li key={idx} className="flex items-center gap-1.5 min-w-0">
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span className="truncate">{lbl}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-4 border border-red-200 bg-red-50/70 rounded-lg flex items-start gap-2.5 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Loading Skeleton */}
      {loading && !result && (
        <section className="space-y-4 animate-pulse" aria-busy="true">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-6 py-4 border-y border-slate-200">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="h-3 w-24 bg-slate-200 rounded" />
                <div className="h-6 w-16 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
          <div className="h-44 border border-slate-200 rounded-lg bg-slate-50/70" />
          <div className="h-44 border border-slate-200 rounded-lg bg-slate-50/70" />
        </section>
      )}

      {/* Results */}
      {result && summaryStats && (
        <section className="space-y-7">
          {/* Flat Summary Metric Strip */}
          <div className="border-y border-slate-200 py-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-6">
            <div>
              <div className="text-xs text-slate-500">Przeskanowane strony</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
                {summaryStats.scannedCount > 0 ? summaryStats.scannedCount : '1'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Telefony / ID firmowe</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900">
                {resultModules.business ? (
                  <>
                    {result.business.phones.length}
                    <span className="text-slate-400 font-normal text-lg">
                      /{summaryStats.idCount}
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Nagłówki bezp.</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900">
                {resultModules.httpAndTech ? (
                  <>
                    {summaryStats.presentSecHeaders}
                    <span className="text-slate-400 font-normal text-lg">
                      /{summaryStats.totalSecHeaders}
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Pliki publiczne</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900">
                {resultModules.publicFiles ? (
                  <>
                    {summaryStats.foundFiles}
                    <span className="text-slate-400 font-normal text-lg">
                      /{summaryStats.totalFiles}
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Subdomeny (CT)</div>
              <div className="mt-1 font-display text-2xl font-bold tabular-nums text-slate-900">
                {resultModules.ctSubdomains && result.ctSubdomains.available
                  ? result.ctSubdomains.totalUniqueSubdomains
                  : '—'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Certyfikat TLS</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 leading-8">
                {!resultModules.tls
                  ? '—'
                  : result.tls.available
                    ? result.tls.isExpired
                      ? 'Wygasł'
                      : result.tls.daysRemaining !== null
                        ? `${result.tls.daysRemaining} dni`
                        : 'Aktywny'
                    : 'Brak'}
              </div>
            </div>
          </div>

          {/* Homepage Thumbnail & Quick Snapshot Card */}
          {(resultModules.screenshot || result.thumbnail?.available) && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="grid grid-cols-1 md:grid-cols-[320px_1fr]">
                <div className="bg-slate-50 border-b md:border-b-0 md:border-r border-slate-200 p-3 flex flex-col justify-between gap-2">
                  {result.thumbnail?.available && isSafeImageDataUrl(result.thumbnail.dataUrl) ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setThumbnailLightboxOpen(true)}
                        className="group relative block w-full aspect-[16/10] overflow-hidden rounded-lg border border-slate-200 bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                        title="Kliknij, aby powiększyć miniaturkę strony głównej"
                      >
                        <img
                          src={result.thumbnail.dataUrl}
                          alt={`Miniaturka strony głównej ${result.hostname}`}
                          className="w-full h-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                        <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-white bg-slate-900/80 rounded-md opacity-90 group-hover:opacity-100 transition-opacity">
                          <Maximize2 className="w-3 h-3" />
                          <span>Powiększ</span>
                        </span>
                      </button>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 px-0.5">
                        <span className="truncate">
                          Źródło: <strong className="font-medium text-slate-700">{result.thumbnail.provider}</strong>
                        </span>
                        <span className="font-mono uppercase shrink-0">
                          {result.thumbnail.mimeType === 'image/jpeg' ? 'JPG' : 'PNG'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="w-full aspect-[16/10] rounded-lg border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center p-4 text-center gap-2">
                      <ImageIcon className="w-6 h-6 text-slate-300" />
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {result.thumbnail?.note ||
                          'Miniaturka strony głównej nie została wygenerowana dla tego raportu.'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                        Podgląd strony głównej
                      </span>
                      {result.httpAndTech.statusCode > 0 && (
                        <span className="font-mono text-xs tabular-nums text-slate-500">
                          HTTP {result.httpAndTech.statusCode}
                        </span>
                      )}
                    </div>

                    <h2 className="font-display text-base font-bold text-slate-900 leading-snug">
                      {result.business.meta.title || result.hostname}
                    </h2>

                    {isSafeHttpUrl(result.finalUrl) &&
                      !result.finalUrl.startsWith('https://wklejona-tresc.local') && (
                        <a
                          href={result.finalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-xs text-blue-700 hover:underline break-all"
                        >
                          <span>{result.finalUrl}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      )}

                    {result.business.meta.description && (
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        {result.business.meta.description}
                      </p>
                    )}

                    {result.thumbnail?.note && result.thumbnail.available && (
                      <p className="text-[11px] text-slate-500">{result.thumbnail.note}</p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      {result.network.primaryIp && (
                        <span>
                          IP:{' '}
                          <strong className="font-mono font-medium text-slate-800">
                            {result.network.primaryIp}
                          </strong>
                        </span>
                      )}
                      {result.network.asnOrg && (
                        <span className="truncate max-w-xs">
                          Operator:{' '}
                          <strong className="font-medium text-slate-800">
                            {result.network.asnOrg}
                          </strong>
                        </span>
                      )}
                      {result.business.identifiers.nip.length > 0 && (
                        <span>
                          NIP:{' '}
                          <strong className="font-mono font-medium text-slate-800">
                            {result.business.identifiers.nip[0]}
                          </strong>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={onDownloadPdf}
                      disabled={pdfLoading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                    >
                      {pdfLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileDown className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {pdfLoading
                          ? 'Generowanie PDF...'
                          : matchedScannerContacts.length > 0 && includeScannerContactsInPdf
                            ? `Wspólny PDF (OSINT + ${matchedScannerContacts.length} e-maili)`
                            : 'Pobierz pełny raport PDF'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Warnings from crawler / circuit breaker / WAF / stop */}
          {result.warnings && result.warnings.length > 0 && (
            <div className="space-y-2">
              {result.warnings.map((w, idx) => {
                const suggestsManual = w.includes('Wklej tekst / HTML');
                return (
                  <div
                    key={idx}
                    className="p-3.5 border border-amber-200 bg-amber-50/70 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
                      <span>{w}</span>
                    </div>
                    {suggestsManual && reconInputMode === 'url' && (
                      <button
                        type="button"
                        onClick={() => handleSwitchToManualWithDomain(result.hostname)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-950 bg-white border border-amber-300 rounded-md hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Przejdź do „Wklej tekst / HTML”</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Resumable Series Action & Crawler Diagnostics Bar */}
          {(summaryStats.pendingCount > 0 || result.diagnostics || summaryStats.scannedCount > 0) && (
            <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/60 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-600 tabular-nums">
                <button
                  type="button"
                  onClick={() => setShowCheckedPages((v) => !v)}
                  className="inline-flex items-center gap-1.5 font-medium text-slate-800 hover:text-blue-700 transition-colors"
                >
                  <span>Przeskanowane podstrony ({summaryStats.scannedCount})</span>
                  {showCheckedPages ? (
                    <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                {summaryStats.pendingCount > 0 && (
                  <span>
                    Kolejne do sprawdzenia:{' '}
                    <strong className="font-mono text-slate-900">
                      {summaryStats.pendingCount}
                    </strong>
                  </span>
                )}

                {result.diagnostics?.robotsChecked && (
                  <span>
                    robots.txt:{' '}
                    <strong className="text-slate-800">
                      {result.diagnostics.robotsFound ? 'respektowany' : 'brak'}
                    </strong>
                    {result.diagnostics.robotsBlockedCount > 0
                      ? ` (pominięto ${result.diagnostics.robotsBlockedCount})`
                      : ''}
                    {result.diagnostics.robotsCrawlDelayMs
                      ? ` · opóźnienie ${(result.diagnostics.robotsCrawlDelayMs / 1000).toFixed(1)}s`
                      : ''}
                  </span>
                )}

                {result.diagnostics && result.diagnostics.retriesPerformed > 0 && (
                  <span>
                    Ponowienia 429/503:{' '}
                    <strong className="font-mono text-slate-900">
                      {result.diagnostics.retriesPerformed}
                    </strong>
                  </span>
                )}

                {result.diagnostics && result.diagnostics.cookiesStored > 0 && (
                  <span>
                    Ciasteczka sesji:{' '}
                    <strong className="font-mono text-slate-900">
                      {result.diagnostics.cookiesStored}
                    </strong>
                  </span>
                )}

                {result.diagnostics?.circuitBreakerTripped && (
                  <span className="font-medium text-amber-700">
                    Circuit Breaker aktywowany
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {summaryStats.pendingCount > 0 && !loading && (
                  <button
                    type="button"
                    onClick={onContinueNextBatch}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>
                      Skanuj kolejną serię (+
                      {Math.min(summaryStats.pendingCount, Math.max(1, parsedMaxSubpages || 30))})
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Expandable Scanned Subpages List */}
          {showCheckedPages && (result.pagesScanned?.length || result.business.extraPagesChecked.length) > 0 && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">
                  Lista przeskanowanych stron ({result.pagesScanned?.length ?? result.business.extraPagesChecked.length})
                </span>
                <button
                  type="button"
                  onClick={() => setShowCheckedPages(false)}
                  className="text-slate-500 hover:text-slate-900"
                >
                  Zwiń
                </button>
              </div>
              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50/50 border-b border-slate-200 text-slate-500 sticky top-0">
                    <tr>
                      <th className="py-2 px-4 font-medium">Adres URL</th>
                      <th className="py-2 px-3 font-medium">Tytuł / ścieżka</th>
                      <th className="py-2 px-3 font-medium text-right whitespace-nowrap">Nowe dane</th>
                      <th className="py-2 px-4 font-medium text-right whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(result.pagesScanned && result.pagesScanned.length > 0
                      ? result.pagesScanned
                      : result.business.extraPagesChecked.map((u) => ({
                          url: u,
                          title: formatShortPath(u),
                          status: 'ok' as const,
                          emailsFound: 0,
                          errorMessage: undefined,
                        }))
                    ).map((page) => (
                      <tr key={page.url} className="hover:bg-slate-50/60">
                        <td className="py-2 px-4 font-mono text-[11px] max-w-xs truncate">
                          {isSafeHttpUrl(page.url) ? (
                            <a
                              href={page.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-700 hover:underline inline-flex items-center gap-1"
                            >
                              <span className="truncate">{formatShortPath(page.url)}</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-slate-600">{page.url}</span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-700 max-w-xs truncate">
                          {page.title || '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                          {page.emailsFound > 0 ? `+${page.emailsFound}` : '0'}
                        </td>
                        <td className="py-2 px-4 text-right whitespace-nowrap">
                          {page.status === 'ok' ? (
                            <span className="text-emerald-700 font-medium">OK</span>
                          ) : (
                            <span className="text-amber-700" title={page.errorMessage}>
                              Błąd
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Custom Tags & Auditor Notes (saved locally and included in Markdown/PDF) */}
          {onUpdateRecordMeta && (
            <RecordTagsNotesBar tags={tags} notes={notes} onUpdate={onUpdateRecordMeta} />
          )}

          {/* Section Filter Tabs & Report Actions */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Sekcje rekonesansu"
              className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-lg self-start"
            >
              {(
                [
                  { id: 'all' as const, label: 'Wszystkie', visible: true },
                  {
                    id: 'security' as const,
                    label: result.securityScorecard
                      ? `Audyt i ocena (${result.securityScorecard.grade})`
                      : 'Audyt i ocena',
                    visible:
                      resultModules.securityScorecard ||
                      resultModules.exposureAndSecrets ||
                      resultModules.linksAndHygiene ||
                      Boolean(result.securityScorecard),
                  },
                  { id: 'graph' as const, label: 'Mapa powiązań', visible: true },
                  {
                    id: 'diff' as const,
                    label:
                      previousSnapshots.length > 0
                        ? `Porównanie zmian (${previousSnapshots.length})`
                        : 'Porównanie zmian',
                    visible: true,
                  },
                  {
                    id: 'business' as const,
                    label: '1. Firma, IBAN i zespół',
                    visible:
                      resultModules.business ||
                      resultModules.registries ||
                      resultModules.bankingAndLegal ||
                      resultModules.commsAndTeam,
                  },
                  {
                    id: 'files' as const,
                    label: '2. Pliki i archiwum',
                    visible:
                      resultModules.publicFiles || resultModules.wayback || resultModules.ecosystem,
                  },
                  {
                    id: 'http' as const,
                    label: '3. HTTP, CMS i chmura',
                    visible: resultModules.httpAndTech || resultModules.cloudAndCms,
                  },
                  {
                    id: 'dns_tls' as const,
                    label: '4. DNS, TLS i poczta',
                    visible:
                      resultModules.dns ||
                      resultModules.tls ||
                      resultModules.rdapDomain ||
                      resultModules.network ||
                      resultModules.tlsAndMailAudit ||
                      resultModules.extendedDns,
                  },
                  {
                    id: 'subdomains' as const,
                    label: `5. Subdomeny (${result.ctSubdomains.totalUniqueSubdomains})`,
                    visible: resultModules.ctSubdomains || resultModules.activeSubdomains,
                  },
                  {
                    id: 'deep' as const,
                    label: '6. Głęboki OSINT i pliki',
                    visible:
                      resultModules.emailIntel ||
                      resultModules.saasAndTracking ||
                      resultModules.documentMeta ||
                      resultModules.reputation ||
                      resultModules.dpoAndPrivacy ||
                      resultModules.githubIntel ||
                      resultModules.officeAndExif ||
                      resultModules.reverseOsint,
                  },
                ]
              )
                .filter((tab) => tab.visible)
                .map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeSectionTab === tab.id}
                    onClick={() => setSectionTab(tab.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activeSectionTab === tab.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <span className="text-xs font-mono tabular-nums text-slate-500 mr-1">
                {result.hostname} · {formatDuration(result.durationMs)}
              </span>
              {!result.finalUrl.startsWith('https://wklejona-tresc.local') && (
                <button
                  type="button"
                  onClick={() => onSendToEmailScanner(result.finalUrl)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Mail className="w-3.5 h-3.5 text-slate-500" />
                  <span>Skanuj e-maile domeny</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleExportMarkdown}
                title="Pobierz pełny raport w formacie Markdown (.md) do dokumentacji, Obsidian, Notion lub Wiki"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                <span>Markdown (.md)</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Eksportuj JSON</span>
              </button>

              {matchedScannerContacts.length > 0 && onIncludeScannerContactsInPdfChange && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-50/70 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={includeScannerContactsInPdf}
                      onChange={(e) => onIncludeScannerContactsInPdfChange(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-emerald-300 text-blue-700 focus:ring-blue-700"
                    />
                    <span className="font-medium">
                      Dołącz e-maile ze Skanera ({matchedScannerContacts.length})
                    </span>
                  </label>
                  <InfoPopover
                    title={RECON_TOGGLE_HELP.includeScannerEmailsInPdf.title}
                    description={RECON_TOGGLE_HELP.includeScannerEmailsInPdf.description}
                    details={RECON_TOGGLE_HELP.includeScannerEmailsInPdf.details}
                    tip={RECON_TOGGLE_HELP.includeScannerEmailsInPdf.tip}
                  />
                </div>
              )}

              <button
                type="button"
                onClick={onDownloadPdf}
                disabled={pdfLoading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {pdfLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                <span>
                  {pdfLoading
                    ? 'Generowanie PDF...'
                    : matchedScannerContacts.length > 0 && includeScannerContactsInPdf
                      ? `Wspólny PDF (OSINT + ${matchedScannerContacts.length} e-maili)`
                      : 'Pobierz PDF'}
                </span>
              </button>
            </div>
          </div>

          {/* Security Scorecard, Exposure & Secret Hygiene, Extended DNS & Links/Hygiene Audits */}
          <ReconSecurityAuditSections
            result={result}
            showScorecard={
              showSection('security') &&
              (resultModules.securityScorecard || Boolean(result.securityScorecard))
            }
            showExposure={showSection('security') && resultModules.exposureAndSecrets}
            showExtendedDns={
              (showSection('dns_tls') || activeSectionTab === 'security') &&
              resultModules.extendedDns
            }
            showLinksHygiene={showSection('security') && resultModules.linksAndHygiene}
          />

          {/* Interactive OSINT Relationship Graph */}
          {showSection('graph') && (
            <OsintGraph result={result} matchedContacts={matchedScannerContacts} />
          )}

          {/* Scan Diff Comparator (dedicated tab) */}
          {activeSectionTab === 'diff' && (
            <ReconDiffView
              current={result}
              previousSnapshots={previousSnapshots}
              allReconHistory={allReconHistory}
            />
          )}

          {/* ================================================================= */}
          {/* SECTION 1: Dane kontaktowe i firmowe ze strony                    */}
          {/* ================================================================= */}
          {showSection('business') && resultModules.business && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-slate-500" />
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    1. Dane kontaktowe, firmowe i metadane strony
                  </h2>
                </div>
                {summaryStats.scannedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowCheckedPages((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-blue-700 transition-colors"
                  >
                    <span>
                      Przeszukane podstrony ({summaryStats.scannedCount})
                    </span>
                    {showCheckedPages ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
              <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
                {RECON_DESCRIPTIONS.businessSection}
              </p>

              <div className="p-5 space-y-6">
                {/* Identifiers + Phones + Addresses */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Identyfikatory firmowe
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.identifiers}
                      </p>
                    </div>
                    {summaryStats.idCount === 0 ? (
                      <p className="text-xs text-slate-500">
                        Nie wykryto numerów NIP, REGON, KRS ani VAT-EU na badanych stronach.
                      </p>
                    ) : (
                      <dl className="space-y-2 text-xs">
                        {result.business.identifiers.nip.length > 0 && (
                          <div>
                            <dt className="text-slate-500">NIP</dt>
                            <dd className="font-mono font-medium text-slate-900 tabular-nums">
                              {result.business.identifiers.nip.join(', ')}
                            </dd>
                          </div>
                        )}
                        {result.business.identifiers.vatEu.length > 0 && (
                          <div>
                            <dt className="text-slate-500">VAT-EU</dt>
                            <dd className="font-mono font-medium text-slate-900 tabular-nums">
                              {result.business.identifiers.vatEu.join(', ')}
                            </dd>
                          </div>
                        )}
                        {result.business.identifiers.regon.length > 0 && (
                          <div>
                            <dt className="text-slate-500">REGON</dt>
                            <dd className="font-mono font-medium text-slate-900 tabular-nums">
                              {result.business.identifiers.regon.join(', ')}
                            </dd>
                          </div>
                        )}
                        {result.business.identifiers.krs.length > 0 && (
                          <div>
                            <dt className="text-slate-500">KRS</dt>
                            <dd className="font-mono font-medium text-slate-900 tabular-nums">
                              {result.business.identifiers.krs.join(', ')}
                            </dd>
                          </div>
                        )}
                        <div className="pt-2 border-t border-slate-100 space-y-1.5">
                          <div className="text-[11px] text-slate-500">
                            Oficjalne wyszukiwarki rejestrów:
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <a
                              href="https://aplikacja.ceidg.gov.pl/ceidg/ceidg.public.ui/search.aspx"
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                const firstNip = result.business.identifiers.nip[0]?.replace(/\D/g, '');
                                if (firstNip) void handleCopy('ceidg-nip', firstNip);
                              }}
                              title="Otwórz oficjalną wyszukiwarkę CEIDG (skopiowano NIP)"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-white border border-slate-200 rounded hover:border-blue-300 hover:bg-blue-50/40"
                            >
                              <span>CEIDG</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                            <a
                              href="https://wyszukiwarkaregon.stat.gov.pl/appBIR/index.aspx"
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                const val =
                                  result.business.identifiers.regon[0] ||
                                  result.business.identifiers.nip[0]?.replace(/\D/g, '');
                                if (val) void handleCopy('regon-id', val);
                              }}
                              title="Otwórz oficjalną bazę GUS REGON (skopiowano REGON/NIP)"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-white border border-slate-200 rounded hover:border-blue-300 hover:bg-blue-50/40"
                            >
                              <span>GUS REGON</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                            <a
                              href="https://wyszukiwarka-krs.ms.gov.pl/"
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                const val =
                                  result.business.identifiers.krs[0] ||
                                  result.business.identifiers.nip[0]?.replace(/\D/g, '');
                                if (val) void handleCopy('krs-id', val);
                              }}
                              title="Otwórz oficjalną wyszukiwarkę KRS (skopiowano KRS/NIP)"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-700 bg-white border border-slate-200 rounded hover:border-blue-300 hover:bg-blue-50/40"
                            >
                              <span>KRS</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        </div>
                      </dl>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Numery telefonów
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.phones}
                      </p>
                    </div>
                    {result.business.phones.length === 0 ? (
                      <p className="text-xs text-slate-500">Brak wykrytych numerów telefonów.</p>
                    ) : (
                      <ul className="space-y-1.5 text-xs font-mono tabular-nums text-slate-800">
                        {result.business.phones.map((phone) => (
                          <li key={phone} className="flex items-center justify-between gap-2">
                            <span>{phone}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(`phone:${phone}`, phone)}
                              aria-label={`Kopiuj numer ${phone}`}
                              className="p-1 text-slate-400 hover:text-slate-800 rounded"
                            >
                              {copiedId === `phone:${phone}` ? (
                                <Check className="w-3 h-3 text-emerald-700" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Adresy i godziny otwarcia
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.addresses}
                      </p>
                    </div>
                    {result.business.addresses.length === 0 &&
                    result.business.openingHours.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Brak adresów fizycznych lub godzin w danych strukturalnych.
                      </p>
                    ) : (
                      <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
                        {result.business.addresses.map((addr, idx) => (
                          <p key={idx}>{addr}</p>
                        ))}
                        {result.business.openingHours.length > 0 && (
                          <div className="pt-1 border-t border-slate-100 text-slate-600">
                            <span className="font-medium text-slate-700">Godziny: </span>
                            {result.business.openingHours.join('; ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Social profiles & RSS/Atom feeds */}
                <div className="pt-5 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Profile społecznościowe ({result.business.socialLinks.length})
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.socialLinks}
                      </p>
                    </div>
                    {result.business.socialLinks.length === 0 ? (
                      <p className="text-xs text-slate-500">Nie wykryto linków do mediów społecznościowych.</p>
                    ) : (
                      <ul className="divide-y divide-slate-100 text-xs">
                        {result.business.socialLinks.map((item) => (
                          <li key={item.url} className="py-1.5 flex items-center justify-between gap-3">
                            <span className="font-medium text-slate-700 shrink-0">
                              {item.platform}
                            </span>
                            {isSafeHttpUrl(item.url) ? (
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono text-blue-700 hover:underline truncate inline-flex items-center gap-1"
                              >
                                <span className="truncate">{item.url}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="font-mono text-slate-500 truncate">{item.url}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Kanały RSS / Atom ({result.business.feeds.length})
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.feeds}
                      </p>
                    </div>
                    {result.business.feeds.length === 0 ? (
                      <p className="text-xs text-slate-500">Brak zadeklarowanych kanałów RSS/Atom.</p>
                    ) : (
                      <ul className="divide-y divide-slate-100 text-xs">
                        {result.business.feeds.map((feed) => (
                          <li key={feed.url} className="py-1.5 flex items-center justify-between gap-3">
                            <span className="font-medium text-slate-700 truncate">{feed.title}</span>
                            {isSafeHttpUrl(feed.url) ? (
                              <a
                                href={feed.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono text-blue-700 hover:underline truncate inline-flex items-center gap-1"
                              >
                                <span className="truncate">{feed.url}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="font-mono text-slate-500 truncate">{feed.url}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Meta / OpenGraph / Twitter & Schema.org JSON-LD */}
                <div className="pt-5 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Metatagi, OpenGraph i Twitter
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.metaTags}
                      </p>
                    </div>
                    <dl className="divide-y divide-slate-100 text-xs">
                      {(
                        [
                          ['Tytuł strony', result.business.meta.title],
                          ['Opis (meta description)', result.business.meta.description],
                          ['Język (<html lang>)', result.business.meta.language],
                          ['Canonical URL', result.business.meta.canonical],
                          ['Generator', result.business.meta.generator],
                          ['og:site_name', result.business.meta.ogSiteName],
                          ['og:type', result.business.meta.ogType],
                          ['og:title', result.business.meta.ogTitle],
                          ['twitter:card / site', [result.business.meta.twitterCard, result.business.meta.twitterSite].filter(Boolean).join(' · ')],
                        ] as const
                      )
                        .filter(([, val]) => Boolean(val))
                        .map(([label, val]) => (
                          <div key={label} className="py-1.5 grid grid-cols-3 gap-2">
                            <dt className="text-slate-500">{label}</dt>
                            <dd className="col-span-2 text-slate-800 break-words font-mono text-[11px]">
                              {val}
                            </dd>
                          </div>
                        ))}
                    </dl>
                  </div>

                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Dane strukturalne Schema.org / JSON-LD ({result.business.schemaEntities.length})
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.schemaOrg}
                      </p>
                    </div>
                    {result.business.schemaEntities.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Nie znaleziono bloków JSON-LD na stronie głównej.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100 text-xs">
                        {result.business.schemaEntities.map((entity, idx) => (
                          <li key={`${entity.type}-${idx}`} className="py-2 space-y-0.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-medium text-slate-900">{entity.name}</span>
                              <span className="font-mono text-[11px] text-slate-500 shrink-0">
                                {entity.type}
                              </span>
                            </div>
                            {entity.description && (
                              <p className="text-slate-600 line-clamp-2">{entity.description}</p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* SECTION 2: Standardowe pliki publiczne domeny                     */}
          {/* ================================================================= */}
          {showSection('files') && resultModules.publicFiles && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  2. Standardowe pliki publiczne domeny
                </h2>
              </div>
              <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
                {RECON_DESCRIPTIONS.publicFilesSection}
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/40 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-5 font-medium">Plik</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                      <th className="py-2.5 px-4 font-medium">Podsumowanie i znaczenie</th>
                      <th className="py-2.5 px-5 font-medium text-right">Zawartość</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80">
                    {result.publicFiles.map((file) => (
                      <tr key={file.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-5 font-mono font-medium text-slate-900 whitespace-nowrap align-top">
                          {file.name}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap align-top">
                          {file.found ? (
                            <span className="font-medium text-emerald-700">
                              Znaleziono{file.statusCode ? ` (${file.statusCode})` : ''}
                            </span>
                          ) : (
                            <span className="text-slate-500">
                              Brak{file.statusCode ? ` (${file.statusCode})` : ''}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 space-y-1">
                          <div>{file.summary}</div>
                          {RECON_DESCRIPTIONS.publicFileHints[file.id] && (
                            <div className="text-[11px] text-slate-500 leading-relaxed">
                              {RECON_DESCRIPTIONS.publicFileHints[file.id]}
                            </div>
                          )}
                          {file.found && isSafeHttpUrl(file.url) && (
                            <a
                              href={file.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-0.5 font-mono text-[11px] text-slate-500 hover:text-blue-700 hover:underline inline-flex items-center gap-1"
                            >
                              <span>{file.url}</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          {file.found ? (
                            <button
                              type="button"
                              onClick={() => setPreviewFile(file)}
                              className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-md hover:border-blue-300 hover:bg-blue-50/50 transition-colors"
                            >
                              Pokaż treść
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* SECTION 3: Nagłówki HTTP, bezpieczeństwo, technologie, ciasteczka */}
          {/* ================================================================= */}
          {showSection('http') && resultModules.httpAndTech && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center gap-2">
                <Server className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  3. Nagłówki HTTP, bezpieczeństwo, stos technologiczny i ciasteczka
                </h2>
              </div>
              <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
                {RECON_DESCRIPTIONS.httpSection}
              </p>

              <div className="p-5 space-y-6">
                {/* Detected Technologies */}
                <div className="space-y-3">
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Rozpoznany stos technologiczny ({result.httpAndTech.technologies.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {RECON_DESCRIPTIONS.technologies}
                    </p>
                  </div>
                  {result.httpAndTech.technologies.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Nie rozpoznano jednoznacznych sygnatur CMS ani frameworków w nagłówkach i HTML.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {result.httpAndTech.technologies.map((tech) => (
                        <div
                          key={tech.name}
                          className="p-3 border border-slate-200 rounded-lg bg-slate-50/50 space-y-1"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900">{tech.name}</span>
                            <span className="text-[11px] text-slate-500 whitespace-nowrap">
                              {tech.category}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-600 break-words">
                            {tech.evidence}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Security Headers Table */}
                <div className="pt-5 border-t border-slate-200 space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Nagłówki bezpieczeństwa HTTP
                      </h3>
                      <span className="text-xs font-mono tabular-nums text-slate-600">
                        Obecne: {summaryStats.presentSecHeaders}/{summaryStats.totalSecHeaders}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {RECON_DESCRIPTIONS.securityHeaders}
                    </p>
                  </div>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2.5 px-3.5 font-medium">Nagłówek</th>
                          <th className="py-2.5 px-3.5 font-medium whitespace-nowrap">Stan</th>
                          <th className="py-2.5 px-3.5 font-medium">Wartość / opis</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80">
                        {result.httpAndTech.securityHeaders.map((h) => (
                          <tr key={h.name} className="align-top">
                            <td className="py-2.5 px-3.5 font-mono font-medium text-slate-800 whitespace-nowrap">
                              {h.name}
                            </td>
                            <td className="py-2.5 px-3.5 whitespace-nowrap">
                              {h.present ? (
                                <span className="font-medium text-emerald-700">Ustawiony</span>
                              ) : (
                                <span className="font-medium text-amber-700">Brak</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3.5 space-y-1">
                              {h.present && (
                                <div className="font-mono text-[11px] text-slate-800 break-all">
                                  {h.value}
                                </div>
                              )}
                              <div className="text-slate-500">{h.description}</div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Server Headers + Redirect Chain */}
                <div className="pt-5 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Nagłówki serwera i odpowiedzi
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.serverHeaders}
                      </p>
                    </div>
                    {result.httpAndTech.serverHeaders.length === 0 ? (
                      <p className="text-xs text-slate-500">Brak dodatkowych nagłówków serwera.</p>
                    ) : (
                      <dl className="divide-y divide-slate-100 text-xs">
                        {result.httpAndTech.serverHeaders.map((h) => (
                          <div key={h.name} className="py-1.5 grid grid-cols-3 gap-2">
                            <dt className="font-mono text-slate-500">{h.name}</dt>
                            <dd className="col-span-2 font-mono text-[11px] text-slate-800 break-all">
                              {h.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                        Łańcuch przekierowań ({result.httpAndTech.redirectChain.length})
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.redirectChain}
                      </p>
                    </div>
                    {result.httpAndTech.redirectChain.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Bezpośrednia odpowiedź bez przekierowań (HTTP {result.httpAndTech.statusCode}).
                      </p>
                    ) : (
                      <ol className="space-y-2 text-xs font-mono">
                        {result.httpAndTech.redirectChain.map((hop, idx) => (
                          <li key={idx} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                            <div className="text-slate-500">
                              Przeskok {idx + 1} · HTTP {hop.status}
                            </div>
                            <div className="text-slate-700 break-all">{hop.from}</div>
                            <div className="text-blue-700 break-all">→ {hop.to}</div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>

                {/* Cookies Analysis */}
                <div className="pt-5 border-t border-slate-200 space-y-3">
                  <div className="space-y-1">
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Analiza ciasteczek (Set-Cookie: {result.httpAndTech.cookies.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {RECON_DESCRIPTIONS.cookies}
                    </p>
                  </div>
                  {result.httpAndTech.cookies.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Serwer nie wysłał nagłówków Set-Cookie przy pierwszym żądaniu GET.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                          <tr>
                            <th className="py-2 px-3 font-medium">Nazwa</th>
                            <th className="py-2 px-3 font-medium">HttpOnly</th>
                            <th className="py-2 px-3 font-medium">Secure</th>
                            <th className="py-2 px-3 font-medium">SameSite</th>
                            <th className="py-2 px-3 font-medium">Ścieżka / Ważność</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 font-mono text-[11px]">
                          {result.httpAndTech.cookies.map((c) => (
                            <tr key={c.name}>
                              <td className="py-2 px-3 font-medium text-slate-900">{c.name}</td>
                              <td className="py-2 px-3">
                                <span className={c.httpOnly ? 'text-emerald-700' : 'text-amber-700'}>
                                  {c.httpOnly ? 'Tak' : 'Nie'}
                                </span>
                              </td>
                              <td className="py-2 px-3">
                                <span className={c.secure ? 'text-emerald-700' : 'text-amber-700'}>
                                  {c.secure ? 'Tak' : 'Nie'}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-slate-700">{c.sameSite}</td>
                              <td className="py-2 px-3 text-slate-600">
                                {c.path} · {c.expires}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================= */}
          {/* SECTION 4: DNS i certyfikat SSL/TLS                               */}
          {/* ================================================================= */}
          {showSection('dns_tls') && (resultModules.dns || resultModules.tls) && (
            <div
              className={`grid grid-cols-1 gap-6 ${
                resultModules.dns && resultModules.tls ? 'lg:grid-cols-2' : ''
              }`}
            >
              {/* DNS Panel */}
              {resultModules.dns && (
                <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Network className="w-4 h-4 text-slate-500" />
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      4A. Rekordy DNS
                    </h2>
                  </div>
                  <span className="font-mono text-xs text-slate-500">{result.dns.queriedHost}</span>
                </div>
                <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
                  {RECON_DESCRIPTIONS.dnsSection}
                </p>

                <div className="p-5 space-y-5 text-xs">
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.dnsIpAndNs}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                        Adresy IP (A / AAAA)
                      </div>
                      {result.dns.a.length === 0 && result.dns.aaaa.length === 0 ? (
                        <div className="text-slate-500">Brak</div>
                      ) : (
                        <ul className="font-mono space-y-1 text-slate-800">
                          {result.dns.a.map((ip) => (
                            <li key={ip}>A: {ip}</li>
                          ))}
                          {result.dns.aaaa.map((ip) => (
                            <li key={ip} className="break-all">
                              AAAA: {ip}
                            </li>
                          ))}
                        </ul>
                      )}
                      {result.dns.cname.length > 0 && (
                        <div className="font-mono text-slate-600 pt-1">
                          CNAME: {result.dns.cname.join(', ')}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                        Serwery nazw (NS)
                      </div>
                      {result.dns.ns.length === 0 ? (
                        <div className="text-slate-500">Brak</div>
                      ) : (
                        <ul className="font-mono space-y-1 text-slate-800">
                          {result.dns.ns.map((ns) => (
                            <li key={ns} className="break-all">
                              {ns}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {/* MX + Mail Provider */}
                  <div className="pt-4 border-t border-slate-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                        Poczta (MX · {result.dns.mailDomain})
                      </span>
                      {result.dns.mailProviderHint && (
                        <span className="font-medium text-blue-700">
                          Dostawca: {result.dns.mailProviderHint}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {RECON_DESCRIPTIONS.dnsMx}
                    </p>
                    {result.dns.mx.length === 0 ? (
                      <div className="text-slate-500">Brak rekordów MX.</div>
                    ) : (
                      <ul className="font-mono space-y-1 text-slate-800 tabular-nums">
                        {result.dns.mx.map((m) => (
                          <li key={`${m.priority}-${m.exchange}`}>
                            <span className="text-slate-400 mr-2">[{m.priority}]</span>
                            <span>{m.exchange}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* SPF & DMARC */}
                  <div className="pt-4 border-t border-slate-200 space-y-3">
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                        Uwierzytelnianie poczty (SPF / DMARC)
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.dnsSpfDmarc}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-700">SPF</span>
                        <span
                          className={
                            result.dns.spf ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'
                          }
                        >
                          {result.dns.spf ? 'Obecny' : 'Brak'}
                        </span>
                      </div>
                      {result.dns.spf && (
                        <div className="p-2 bg-slate-50 border border-slate-200 rounded font-mono text-[11px] text-slate-800 break-all">
                          {result.dns.spf}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-700">DMARC (_dmarc)</span>
                        <span
                          className={
                            result.dns.dmarc.record
                              ? 'text-emerald-700 font-medium'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {result.dns.dmarc.record
                            ? `Polityka: ${result.dns.dmarc.policy || 'ustawiona'}`
                            : 'Brak'}
                        </span>
                      </div>
                      {result.dns.dmarc.record && (
                        <div className="p-2 bg-slate-50 border border-slate-200 rounded font-mono text-[11px] text-slate-800 break-all">
                          {result.dns.dmarc.record}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* CAA & TXT verification */}
                  {(result.dns.caa.length > 0 || result.dns.txt.length > 0) && (
                    <div className="pt-4 border-t border-slate-200 space-y-3">
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.dnsCaaTxt}
                      </p>
                      {result.dns.caa.length > 0 && (
                        <div className="space-y-1">
                          <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                            Rekordy CAA ({result.dns.caa.length})
                          </div>
                          <ul className="font-mono text-[11px] text-slate-700 space-y-0.5">
                            {result.dns.caa.map((c, idx) => (
                              <li key={idx}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {result.dns.txt.length > 0 && (
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            onClick={() => setShowAllTxt((v) => !v)}
                            className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-blue-700 text-[11px] uppercase tracking-wider"
                          >
                            <span>
                              Wszystkie rekordy TXT ({result.dns.txt.length})
                              {result.dns.verificationTokens.length > 0
                                ? ` · weryfikacje usług: ${result.dns.verificationTokens.length}`
                                : ''}
                            </span>
                            {showAllTxt ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {showAllTxt && (
                            <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                              {result.dns.txt.map((t, idx) => (
                                <li
                                  key={idx}
                                  className="p-2 bg-slate-50 border border-slate-200 rounded font-mono text-[11px] text-slate-700 break-all"
                                >
                                  {t}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                </div>
              )}

              {/* SSL / TLS Certificate Panel */}
              {resultModules.tls && (
                <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
                <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-slate-500" />
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      4B. Certyfikat SSL / TLS
                    </h2>
                  </div>
                  {result.tls.available && (
                    <span className="font-mono text-xs text-slate-600">
                      {result.tls.protocol}
                    </span>
                  )}
                </div>
                <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
                  {RECON_DESCRIPTIONS.tlsSection}
                </p>

                <div className="p-5 space-y-5 text-xs">
                  {!result.tls.available ? (
                    <p className="text-slate-600">
                      {result.tls.error || 'Brak dostępnego certyfikatu TLS na porcie 443.'}
                    </p>
                  ) : (
                    <>
                      <dl className="divide-y divide-slate-100">
                        <div className="py-2 grid grid-cols-3 gap-2">
                          <dt className="text-slate-500">Status zaufania</dt>
                          <dd className="col-span-2 font-medium">
                            {result.tls.authorized && !result.tls.isExpired ? (
                              <span className="text-emerald-700">Prawidłowy i zaufany</span>
                            ) : (
                              <span className="text-red-700">
                                Ostrzeżenie ({result.tls.authorizationError || 'wygasł'})
                              </span>
                            )}
                          </dd>
                        </div>
                        <div className="py-2 grid grid-cols-3 gap-2">
                          <dt className="text-slate-500">Podmiot (CN / O)</dt>
                          <dd className="col-span-2 font-mono text-slate-900 break-all">
                            {[result.tls.subjectCn, result.tls.subjectOrg].filter(Boolean).join(' · ') || '—'}
                          </dd>
                        </div>
                        <div className="py-2 grid grid-cols-3 gap-2">
                          <dt className="text-slate-500">Wystawca (CA)</dt>
                          <dd className="col-span-2 text-slate-900">
                            {[result.tls.issuerOrg, result.tls.issuerCn].filter(Boolean).join(' — ') || '—'}
                          </dd>
                        </div>
                        <div className="py-2 grid grid-cols-3 gap-2">
                          <dt className="text-slate-500">Ważność</dt>
                          <dd className="col-span-2 font-mono text-[11px] tabular-nums text-slate-800 space-y-0.5">
                            <div>Od: {result.tls.validFrom}</div>
                            <div>
                              Do: {result.tls.validTo}{' '}
                              {result.tls.daysRemaining !== null && (
                                <span
                                  className={
                                    result.tls.daysRemaining < 14
                                      ? 'text-red-700 font-semibold'
                                      : 'text-slate-500'
                                  }
                                >
                                  ({result.tls.daysRemaining} dni)
                                </span>
                              )}
                            </div>
                          </dd>
                        </div>
                        <div className="py-2 grid grid-cols-3 gap-2">
                          <dt className="text-slate-500">Protokół / szyfr</dt>
                          <dd className="col-span-2 font-mono text-[11px] text-slate-800 break-all">
                            {[result.tls.protocol, result.tls.cipher].filter(Boolean).join(' · ')}
                          </dd>
                        </div>
                        {result.tls.fingerprint256 && (
                          <div className="py-2 grid grid-cols-3 gap-2">
                            <dt className="text-slate-500">SHA-256</dt>
                            <dd className="col-span-2 font-mono text-[10px] text-slate-600 break-all">
                              {result.tls.fingerprint256}
                            </dd>
                          </div>
                        )}
                      </dl>

                      {/* SAN Domains List */}
                      <div className="pt-4 border-t border-slate-200 space-y-2.5">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                              Domeny w certyfikacie (SAN: {result.tls.sanTotalCount})
                            </span>
                            {result.tls.san.length > 12 && (
                              <button
                                type="button"
                                onClick={() => setShowAllSan((v) => !v)}
                                className="text-blue-700 hover:underline font-medium"
                              >
                                {showAllSan ? 'Zwiń listę' : `Pokaż wszystkie (${result.tls.san.length})`}
                              </button>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 leading-relaxed">
                            {RECON_DESCRIPTIONS.tlsSan}
                          </p>
                        </div>

                        {result.tls.san.length === 0 ? (
                          <p className="text-slate-500">Brak wpisów SAN.</p>
                        ) : (
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
                            <ul className="font-mono text-[11px] text-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                              {(showAllSan ? result.tls.san : result.tls.san.slice(0, 12)).map(
                                (domain) => (
                                  <li key={domain} className="truncate" title={domain}>
                                    {domain}
                                  </li>
                                )
                              )}
                            </ul>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
              )}
            </div>
          )}

          {/* Extended OSINT, Registries, RDAP/ASN, Wayback, Ecosystem & Subdomains */}
          <ReconExtendedSections
            result={result}
            showRegistries={showSection('business') && resultModules.registries}
            showWayback={showSection('files') && resultModules.wayback}
            showEcosystem={showSection('files') && resultModules.ecosystem}
            showRdap={showSection('dns_tls') && resultModules.rdapDomain}
            showNetwork={showSection('dns_tls') && resultModules.network}
            showSubdomains={showSection('subdomains') && resultModules.ctSubdomains}
          />

          {/* Deep Keyless OSINT: Email Intel, SaaS/Tracking/SSO/Favicon, PDF Metadata, DNSBL & GLEIF */}
          <ReconDeepOsintSections
            result={result}
            showEmailIntel={showSection('deep') && resultModules.emailIntel}
            showSaasAndTracking={showSection('deep') && resultModules.saasAndTracking}
            showDocumentMeta={showSection('deep') && resultModules.documentMeta}
            showReputation={showSection('deep') && resultModules.reputation}
          />

          {/* Advanced OSINT: Active Subdomains (HTTP/Takeover), DPO/IOD & GDPR, GitHub Orgs & Repos */}
          <ReconAdvancedSections
            result={result}
            showActiveSubdomains={
              showSection('subdomains') && Boolean(resultModules.activeSubdomains)
            }
            showDpoPrivacy={showSection('deep') && Boolean(resultModules.dpoAndPrivacy)}
            showGithubIntel={showSection('deep') && Boolean(resultModules.githubIntel)}
            copiedId={copiedId}
            onCopy={handleCopy}
            onSendToEmailScanner={onSendToEmailScanner}
          />

          {/* Extended Intelligence (v1.10): IBAN/BDO/E-commerce, Messengers/Team, TLS & Mail Grade, Cloud/CMS, Office/EXIF, Reverse OSINT */}
          <ReconIntelligenceSections
            result={result}
            allReconHistory={allReconHistory}
            showBankingAndLegal={
              showSection('business') && Boolean(resultModules.bankingAndLegal)
            }
            showCommsAndTeam={showSection('business') && Boolean(resultModules.commsAndTeam)}
            showTlsAndMailAudit={
              showSection('dns_tls') && Boolean(resultModules.tlsAndMailAudit)
            }
            showCloudAndCms={showSection('http') && Boolean(resultModules.cloudAndCms)}
            showOfficeAndExif={showSection('deep') && Boolean(resultModules.officeAndExif)}
            showReverseOsint={showSection('deep') && Boolean(resultModules.reverseOsint)}
            copiedId={copiedId}
            onCopy={handleCopy}
            onSendToEmailScanner={onSendToEmailScanner}
          />
        </section>
      )}

      {/* Initial Empty State */}
      {!loading && !result && (
        <section className="pt-2">
          <div className="border-t border-slate-200 pt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900">
                <Building2 className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold">Dane firmowe i meta</h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Telefony, adresy, NIP, REGON, KRS, VAT-EU, profile społecznościowe, RSS/Atom,
                OpenGraph oraz dane Schema.org JSON-LD.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900">
                <FileCode2 className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold">Pliki publiczne</h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Sprawdza i umożliwia podgląd robots.txt, security.txt, sitemap.xml, humans.txt,
                ads.txt oraz manifest.json.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900">
                <ShieldCheck className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold">HTTP i technologie</h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Audyt nagłówków bezpieczeństwa (HSTS, CSP, X-Frame-Options), pasywne rozpoznanie CMS
                i frameworków oraz flagi ciasteczek.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900">
                <Globe className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold">DNS i SSL/TLS</h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Rekordy A, AAAA, MX (dostawca poczty), NS, TXT, SPF, DMARC, CAA oraz pełny podgląd
                certyfikatu TLS i listy domen SAN.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Modal preview for any discovered public file */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
          onClick={() => setPreviewFile(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="recon-file-modal-title"
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <h3
                  id="recon-file-modal-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Zawartość pliku <span className="font-mono text-blue-700">{previewFile.name}</span>
                </h3>
                <p className="mt-0.5 text-xs font-mono text-slate-500 truncate">
                  {previewFile.url}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopy(`file:${previewFile.id}`, previewFile.content)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  {copiedId === `file:${previewFile.id}` ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Skopiowano</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                      <span>Kopiuj treść</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  aria-label="Zamknij podgląd pliku"
                  className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {previewFile.sitemapSampleUrls && previewFile.sitemapSampleUrls.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    Przykładowe adresy z mapy witryny (pierwsze {previewFile.sitemapSampleUrls.length}{' '}
                    z {previewFile.sitemapUrlCount})
                  </div>
                  <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs max-h-48 overflow-y-auto">
                    {previewFile.sitemapSampleUrls.map((entry, idx) => (
                      <li
                        key={`${entry.loc}-${idx}`}
                        className="px-3 py-1.5 flex items-center justify-between gap-3"
                      >
                        {isSafeHttpUrl(entry.loc) ? (
                          <a
                            href={entry.loc}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-mono text-blue-700 hover:underline truncate"
                          >
                            {entry.loc}
                          </a>
                        ) : (
                          <span className="font-mono text-slate-700 truncate">{entry.loc}</span>
                        )}
                        {entry.lastmod && (
                          <span className="font-mono text-[11px] tabular-nums text-slate-400 shrink-0">
                            {entry.lastmod}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <pre className="p-4 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap break-words overflow-x-auto">
                {previewFile.content || '(Plik jest pusty)'}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Homepage Thumbnail Full-Size Lightbox */}
      {thumbnailLightboxOpen &&
        result?.thumbnail?.available &&
        isSafeImageDataUrl(result.thumbnail.dataUrl) && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Powiększony podgląd strony ${result.hostname}`}
            className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-[1px] flex items-center justify-center p-4"
            onClick={() => setThumbnailLightboxOpen(false)}
          >
            <div
              className="w-full max-w-4xl max-h-[90vh] bg-white rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    Miniaturka strony głównej · {result.hostname}
                  </div>
                  <div className="text-xs font-mono text-slate-500 truncate">
                    {result.thumbnail.capturedUrl || result.finalUrl} ({result.thumbnail.provider})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setThumbnailLightboxOpen(false)}
                  aria-label="Zamknij podgląd miniaturki"
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-auto p-4 bg-slate-100 flex items-center justify-center">
                <img
                  src={result.thumbnail.dataUrl}
                  alt={`Podgląd strony głównej ${result.hostname}`}
                  className="max-w-full h-auto rounded-lg border border-slate-200 shadow-sm bg-white"
                />
              </div>
            </div>
          </div>
        )}
    </div>
  );
}
