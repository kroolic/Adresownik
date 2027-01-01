import { RotateCcw } from 'lucide-react';
import { DEFAULT_CRAWLER_CONFIG, type CrawlerConfig } from '../types.ts';
import { CRAWLER_OPTION_HELP, type CrawlerOptionHelpItem } from '../utils/optionHelp.ts';
import { InfoPopover } from './InfoPopover.tsx';

interface CrawlerSettingsPanelProps {
  config: CrawlerConfig;
  disabled: boolean;
  onChange: (next: CrawlerConfig) => void;
  onReset: () => void;
}

interface ToggleRowProps {
  id: string;
  label: string;
  description: string;
  help: CrawlerOptionHelpItem;
  align?: 'left' | 'right';
  checked: boolean;
  disabled: boolean;
  onToggle: (checked: boolean) => void;
  children?: React.ReactNode;
}

function ToggleRow({
  id,
  label,
  description,
  help,
  align = 'left',
  checked,
  disabled,
  onToggle,
  children,
}: ToggleRowProps) {
  return (
    <div className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <label
              htmlFor={id}
              className="text-sm font-medium text-slate-900 cursor-pointer leading-snug"
            >
              {label}
            </label>
            <InfoPopover
              title={help.label}
              description={help.summary}
              details={help.details}
              tip={help.tip}
              align={align}
            />
          </div>
          <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">{description}</p>
        </div>

        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={checked}
          disabled={disabled}
          onClick={() => onToggle(!checked)}
          className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 disabled:opacity-50 ${
            checked ? 'bg-blue-700 border-blue-700' : 'bg-slate-200 border-slate-300'
          }`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow-2xs transition-transform duration-150 ${
              checked ? 'translate-x-4' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {checked && children && <div className="pt-0.5">{children}</div>}
    </div>
  );
}

export function countEnabledCrawlerFeatures(config: CrawlerConfig): number {
  const flags = [
    config.respectRobotsTxt,
    config.rateLimitEnabled,
    config.retryBackoffEnabled,
    config.circuitBreakerEnabled,
    config.customUserAgentEnabled,
    config.compressionEnabled,
    config.cookieJarEnabled,
    config.followRedirects,
    config.urlNormalizationEnabled,
    config.timeoutsEnabled,
    config.apiDiscoveryEnabled,
  ];
  return flags.filter(Boolean).length;
}

export function CrawlerSettingsPanel({
  config,
  disabled,
  onChange,
  onReset,
}: CrawlerSettingsPanelProps) {
  const patch = (partial: Partial<CrawlerConfig>) => {
    onChange({ ...config, ...partial });
  };

  return (
    <div className="border-t border-slate-200 pt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Ustawienia zgodności i protokołu crawlera
          </h2>
          <p className="text-xs text-slate-500">
            Kliknij ikonę <span className="font-semibold">(i)</span> obok dowolnej opcji, aby
            otworzyć dymek z jej szczegółowym opisem.
          </p>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={onReset}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Przywróć domyślne</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-6">
        {/* Column 1: Traffic Etiquette, Limits & Resilience */}
        <div className="divide-y divide-slate-200/80">
          <ToggleRow
            id="cfg-robots"
            label="Parser pliku robots.txt"
            description="Pobiera i cachuje robots.txt; respektuje Disallow, Allow oraz Crawl-delay."
            help={CRAWLER_OPTION_HELP.robots}
            checked={config.respectRobotsTxt}
            disabled={disabled}
            onToggle={(v) => patch({ respectRobotsTxt: v })}
          />

          <ToggleRow
            id="cfg-ratelimit"
            label="Rate Limiter (per domena) i równoległość"
            description="Ogranicza tempo zapytań do jednego hosta i liczbę równoległych połączeń."
            help={CRAWLER_OPTION_HELP.ratelimit}
            checked={config.rateLimitEnabled}
            disabled={disabled}
            onToggle={(v) => patch({ rateLimitEnabled: v })}
          >
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <label className="inline-flex items-center gap-2">
                <span>Odstęp (ms):</span>
                <input
                  type="number"
                  min={150}
                  max={5000}
                  step={100}
                  value={config.requestDelayMs}
                  disabled={disabled}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isFinite(v)) {
                      patch({ requestDelayMs: Math.max(150, Math.min(5000, v)) });
                    }
                  }}
                  className="w-20 px-2 py-1 font-mono tabular-nums bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-blue-700"
                />
              </label>

              <label className="inline-flex items-center gap-2">
                <span>Równoległość:</span>
                <select
                  value={config.concurrency}
                  disabled={disabled}
                  onChange={(e) => patch({ concurrency: Number(e.target.value) })}
                  className="px-2 py-1 font-mono tabular-nums bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-blue-700"
                >
                  <option value={1}>1 połączenie</option>
                  <option value={2}>2 połączenia</option>
                  <option value={3}>3 połączenia</option>
                  <option value={4}>4 połączenia</option>
                  <option value={5}>5 połączeń</option>
                </select>
              </label>
            </div>
          </ToggleRow>

          <ToggleRow
            id="cfg-backoff"
            label="Obsługa 429 i 503 (Exponential Backoff + Retry-After)"
            description="Ponawia żądania po 429/503 z wydłużanym czasem oczekiwania i Retry-After."
            help={CRAWLER_OPTION_HELP.backoff}
            checked={config.retryBackoffEnabled}
            disabled={disabled}
            onToggle={(v) => patch({ retryBackoffEnabled: v })}
          />

          <ToggleRow
            id="cfg-breaker"
            label="Automatyczny wyłącznik (Circuit Breaker)"
            description="Wstrzymuje skanowanie po serii błędów 403/429/503, chroniąc reputację IP."
            help={CRAWLER_OPTION_HELP.breaker}
            checked={config.circuitBreakerEnabled}
            disabled={disabled}
            onToggle={(v) => patch({ circuitBreakerEnabled: v })}
          />

          <ToggleRow
            id="cfg-api"
            label="Warstwa integracji z API (JSON / security.txt)"
            description="Sprawdza publiczne źródła strukturalne (/.well-known/security.txt i JSON/WP REST)."
            help={CRAWLER_OPTION_HELP.api}
            checked={config.apiDiscoveryEnabled}
            disabled={disabled}
            onToggle={(v) => patch({ apiDiscoveryEnabled: v })}
          />
        </div>

        {/* Column 2: HTTP Protocol, Session, Redirects & Normalization */}
        <div className="divide-y divide-slate-200/80">
          <ToggleRow
            id="cfg-ua"
            label="Przejrzysty i konfigurowalny User-Agent"
            description="Wysyła jawną nazwę bota z adresem kontaktowym dla administratorów."
            help={CRAWLER_OPTION_HELP.ua}
            align="right"
            checked={config.customUserAgentEnabled}
            disabled={disabled}
            onToggle={(v) => patch({ customUserAgentEnabled: v })}
          >
            <input
              type="text"
              value={config.userAgent}
              maxLength={200}
              disabled={disabled}
              onChange={(e) => patch({ userAgent: e.target.value })}
              placeholder={DEFAULT_CRAWLER_CONFIG.userAgent}
              aria-label="Własny nagłówek User-Agent"
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-blue-700"
            />
          </ToggleRow>

          <ToggleRow
            id="cfg-compression"
            label="Kompresja (gzip / br) i standardowe nagłówki HTTP"
            description="Wysyła Accept, Accept-Language i obsługuje kompresję gzip, deflate oraz Brotli."
            help={CRAWLER_OPTION_HELP.compression}
            align="right"
            checked={config.compressionEnabled}
            disabled={disabled}
            onToggle={(v) => patch({ compressionEnabled: v })}
          />

          <ToggleRow
            id="cfg-cookies"
            label="Zarządzanie sesją i ciasteczkami (Cookie Jar)"
            description="Przechowuje i odsyła ciasteczka w ramach jednej sesji skanowanej domeny."
            help={CRAWLER_OPTION_HELP.cookies}
            align="right"
            checked={config.cookieJarEnabled}
            disabled={disabled}
            onToggle={(v) => patch({ cookieJarEnabled: v })}
          />

          <ToggleRow
            id="cfg-redirects"
            label="Kontrola przekierowań (301 / 302)"
            description="Podąża za przekierowaniami ze sztywnym limitem głębokości przeskoków."
            help={CRAWLER_OPTION_HELP.redirects}
            align="right"
            checked={config.followRedirects}
            disabled={disabled}
            onToggle={(v) => patch({ followRedirects: v })}
          >
            <label className="inline-flex items-center gap-2 text-xs text-slate-600">
              <span>Maks. przeskoków:</span>
              <select
                value={config.maxRedirects}
                disabled={disabled}
                onChange={(e) => patch({ maxRedirects: Number(e.target.value) })}
                className="px-2 py-1 font-mono tabular-nums bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-blue-700"
              >
                {[1, 2, 3, 5, 8, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </ToggleRow>

          <ToggleRow
            id="cfg-normalize"
            label="Deduplikacja i normalizacja adresów URL"
            description="Usuwa parametry śledzące (utm_*, fbclid, gclid) i ujednolica ścieżki."
            help={CRAWLER_OPTION_HELP.normalize}
            align="right"
            checked={config.urlNormalizationEnabled}
            disabled={disabled}
            onToggle={(v) => patch({ urlNormalizationEnabled: v })}
          />

          <ToggleRow
            id="cfg-timeouts"
            label="Timeouty połączeń (Connect / Read Timeout)"
            description="Osobny limit czasu na nawiązanie połączenia i odczyt odpowiedzi serwera."
            help={CRAWLER_OPTION_HELP.timeouts}
            align="right"
            checked={config.timeoutsEnabled}
            disabled={disabled}
            onToggle={(v) => patch({ timeoutsEnabled: v })}
          >
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <label className="inline-flex items-center gap-2">
                <span>Połączenie (s):</span>
                <select
                  value={Math.round(config.connectTimeoutMs / 1000)}
                  disabled={disabled}
                  onChange={(e) => patch({ connectTimeoutMs: Number(e.target.value) * 1000 })}
                  className="px-2 py-1 font-mono tabular-nums bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-blue-700"
                >
                  {[3, 5, 8, 10, 15].map((s) => (
                    <option key={s} value={s}>
                      {s} s
                    </option>
                  ))}
                </select>
              </label>

              <label className="inline-flex items-center gap-2">
                <span>Odczyt (s):</span>
                <select
                  value={Math.round(config.readTimeoutMs / 1000)}
                  disabled={disabled}
                  onChange={(e) => patch({ readTimeoutMs: Number(e.target.value) * 1000 })}
                  className="px-2 py-1 font-mono tabular-nums bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:border-blue-700"
                >
                  {[4, 6, 10, 15, 20].map((s) => (
                    <option key={s} value={s}>
                      {s} s
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </ToggleRow>
        </div>
      </div>
    </div>
  );
}
