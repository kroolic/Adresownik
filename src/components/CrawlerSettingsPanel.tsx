import { Info, RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DEFAULT_CRAWLER_CONFIG, type CrawlerConfig } from '../types.ts';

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
  detailedInfo: string;
  checked: boolean;
  disabled: boolean;
  infoOpen: boolean;
  onToggleInfo: () => void;
  onCloseInfo: () => void;
  onToggle: (checked: boolean) => void;
  children?: React.ReactNode;
}

function ToggleRow({
  id,
  label,
  description,
  detailedInfo,
  checked,
  disabled,
  infoOpen,
  onToggleInfo,
  onCloseInfo,
  onToggle,
  children,
}: ToggleRowProps) {
  return (
    <div className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor={id}
              className="text-sm font-medium text-slate-900 cursor-pointer leading-snug"
            >
              {label}
            </label>
            <button
              type="button"
              onClick={onToggleInfo}
              aria-expanded={infoOpen}
              aria-label={`Szczegółowy opis: ${label}`}
              title="Kliknij, aby przeczytać szerszy opis"
              className={`p-1 rounded-full transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                infoOpen
                  ? 'text-blue-700 bg-blue-50'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
            </button>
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

      {infoOpen && (
        <div
          role="region"
          aria-label={`Opis funkcji ${label}`}
          className="relative p-3.5 pr-9 bg-white border border-slate-200 rounded-lg shadow-xs text-xs text-slate-700 leading-relaxed"
        >
          <button
            type="button"
            onClick={onCloseInfo}
            aria-label="Zamknij opis"
            className="absolute right-2 top-2 p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <p>{detailedInfo}</p>
        </div>
      )}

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
  const [openInfoId, setOpenInfoId] = useState<string | null>(null);

  useEffect(() => {
    if (!openInfoId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenInfoId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openInfoId]);

  const patch = (partial: Partial<CrawlerConfig>) => {
    onChange({ ...config, ...partial });
  };

  const toggleInfo = (id: string) => {
    setOpenInfoId((curr) => (curr === id ? null : id));
  };

  return (
    <div className="border-t border-slate-200 pt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Ustawienia zgodności i protokołu crawlera
          </h2>
          <p className="text-xs text-slate-500">
            Kliknij ikonę informacji obok dowolnej funkcji, aby zobaczyć jej dokładny opis.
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
            detailedInfo="Przed rozpoczęciem analizy domeny crawler pobiera plik /robots.txt i zapisuje go w pamięci podręcznej na 15 minut. Zgodnie ze standardem RFC 9309 sprawdza reguły dopasowane do nazwy bota (lub ogólnej sekcji *), automatycznie pomija zabronione ścieżki (Disallow), uwzględnia wyjątki (Allow) oraz zwalnia tempo zapytań, gdy administrator ustawił dyrektywę Crawl-delay. Zalecane pozostawienie włączonej opcji dla zgodności ze standardami sieciowymi."
            checked={config.respectRobotsTxt}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-robots'}
            onToggleInfo={() => toggleInfo('cfg-robots')}
            onCloseInfo={() => setOpenInfoId(null)}
            onToggle={(v) => patch({ respectRobotsTxt: v })}
          />

          <ToggleRow
            id="cfg-ratelimit"
            label="Rate Limiter (per domena) i równoległość"
            description="Ogranicza tempo zapytań do jednego hosta i liczbę równoległych połączeń."
            detailedInfo="Kontroluje intensywność ruchu wysyłanego do jednego serwera docelowego. Parametr „Odstęp (ms)” określa minimalną przerwę między kolejnymi partiami żądań (150–5000 ms), a „Równoległość” ustala, ile podstron jest pobieranych jednocześnie (1–5). Mniejsza równoległość (1–2) i dłuższy odstęp (1000–2000 ms) zmniejszają obciążenie małych serwerów i ryzyko otrzymania kodu 429 Too Many Requests."
            checked={config.rateLimitEnabled}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-ratelimit'}
            onToggleInfo={() => toggleInfo('cfg-ratelimit')}
            onCloseInfo={() => setOpenInfoId(null)}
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
            detailedInfo="Gdy serwer docelowy chwilowo przeciąży się (503 Service Unavailable) lub poprosi o zwolnienie (429 Too Many Requests), crawler zamiast od razu porzucać stronę odczytuje nagłówek HTTP Retry-After (w sekundach lub jako datę) i odczekuje wskazany czas przed ponowną próbą. Jeśli nagłówka brak, stosuje wykładnicze wydłużanie przerw (Exponential Backoff, maksymalnie 2 ponowienia na adres). Wyłączenie opcji przyspiesza skanowanie kosztem pomijania chwilowo niedostępnych podstron."
            checked={config.retryBackoffEnabled}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-backoff'}
            onToggleInfo={() => toggleInfo('cfg-backoff')}
            onCloseInfo={() => setOpenInfoId(null)}
            onToggle={(v) => patch({ retryBackoffEnabled: v })}
          />

          <ToggleRow
            id="cfg-breaker"
            label="Automatyczny wyłącznik (Circuit Breaker)"
            description="Wstrzymuje skanowanie po serii błędów 403/429/503, chroniąc reputację IP."
            detailedInfo="Monitoruje kolejne nieudane odpowiedzi z kodami 403 Forbidden, 429 Too Many Requests oraz 503 Service Unavailable. Jeśli wystąpi seria 5 takich błędów z rzędu bez ani jednego udanego pobrania, wyłącznik automatycznie przerywa dalsze skanowanie domeny i bezpiecznie zachowuje wszystkie zebrane dotąd kontakty. Zapobiega to bezcelowemu wysyłaniu kolejnych zapytań do serwera, który wyraźnie ogranicza ruch."
            checked={config.circuitBreakerEnabled}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-breaker'}
            onToggleInfo={() => toggleInfo('cfg-breaker')}
            onCloseInfo={() => setOpenInfoId(null)}
            onToggle={(v) => patch({ circuitBreakerEnabled: v })}
          />

          <ToggleRow
            id="cfg-api"
            label="Warstwa integracji z API (JSON / security.txt)"
            description="Sprawdza publiczne źródła strukturalne (/.well-known/security.txt i JSON/WP REST)."
            detailedInfo="Zamiast polegać wyłącznie na parsowaniu HTML, crawler sprawdza ustandaryzowany plik /.well-known/security.txt (RFC 9116 — oficjalne kontakty bezpieczeństwa) oraz jawnie ogłoszone w nagłówku strony publiczne interfejsy JSON (np. znaczniki link rel='alternate' typu application/json lub publiczne katalogi REST CMS). Pozwala to szybko i dokładnie odczytać dane strukturalne tam, gdzie witryna udostępnia je oficjalnie."
            checked={config.apiDiscoveryEnabled}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-api'}
            onToggleInfo={() => toggleInfo('cfg-api')}
            onCloseInfo={() => setOpenInfoId(null)}
            onToggle={(v) => patch({ apiDiscoveryEnabled: v })}
          />
        </div>

        {/* Column 2: HTTP Protocol, Session, Redirects & Normalization */}
        <div className="divide-y divide-slate-200/80">
          <ToggleRow
            id="cfg-ua"
            label="Przejrzysty i konfigurowalny User-Agent"
            description="Wysyła jawną nazwę bota z adresem kontaktowym dla administratorów."
            detailedInfo="Pozwala zdefiniować własny nagłówek HTTP User-Agent identyfikujący aplikację (np. nazwa Twojej firmy, adres strony informacyjnej lub e-mail kontaktowy). Przejrzysty User-Agent jest dobrą praktyką sieciową — umożliwia administratorom serwerów rozpoznanie legalnego ruchu i ewentualne dodanie bota do białej listy. Po wyłączeniu opcji wysyłany jest domyślny identyfikator AdresownikBot/1.0."
            checked={config.customUserAgentEnabled}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-ua'}
            onToggleInfo={() => toggleInfo('cfg-ua')}
            onCloseInfo={() => setOpenInfoId(null)}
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
            detailedInfo="Informuje serwer docelowy o preferowanym języku odpowiedzi (Accept-Language: pl, en) oraz obsłudze nowoczesnych algorytmów kompresji (gzip, deflate, br/Brotli). Skompresowane dokumenty HTML są nawet 4–6 razy mniejsze w transferze, co przyspiesza skanowanie dużych witryn i oszczędza pasmo zarówno po stronie serwera docelowego, jak i aplikacji."
            checked={config.compressionEnabled}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-compression'}
            onToggleInfo={() => toggleInfo('cfg-compression')}
            onCloseInfo={() => setOpenInfoId(null)}
            onToggle={(v) => patch({ compressionEnabled: v })}
          />

          <ToggleRow
            id="cfg-cookies"
            label="Zarządzanie sesją i ciasteczkami (Cookie Jar)"
            description="Przechowuje i odsyła ciasteczka w ramach jednej sesji skanowanej domeny."
            detailedInfo="Tworzy odizolowany, tymczasowy magazyn ciasteczek w pamięci na czas pojedynczego skanowania. Jeśli serwer ustawi ciasteczko sesyjne lub językowe (Set-Cookie), kolejne żądania do tej samej domeny odeślą je z zachowaniem atrybutów Domain, Path, Secure i Expires. Ciasteczka nigdy nie wyciekają między różnymi domenami i są usuwane natychmiast po zakończeniu skanowania."
            checked={config.cookieJarEnabled}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-cookies'}
            onToggleInfo={() => toggleInfo('cfg-cookies')}
            onCloseInfo={() => setOpenInfoId(null)}
            onToggle={(v) => patch({ cookieJarEnabled: v })}
          />

          <ToggleRow
            id="cfg-redirects"
            label="Kontrola przekierowań (301 / 302)"
            description="Podąża za przekierowaniami ze sztywnym limitem głębokości przeskoków."
            detailedInfo="Wiele witryn przekierowuje adresy np. z wersji bez www na www lub ze starej ścieżki /kontakt na /o-nas/kontakt (kody 301, 302, 307, 308). Ta funkcja podąża za każdym przeskokiem z ponowną weryfikacją bezpieczeństwa docelowego adresu, zatrzymując się po osiągnięciu ustawionego limitu (1–10), co chroni przed nieskończonymi pętlami przekierowań. Po wyłączeniu każde przekierowanie kończy się błędem dla danego URL."
            checked={config.followRedirects}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-redirects'}
            onToggleInfo={() => toggleInfo('cfg-redirects')}
            onCloseInfo={() => setOpenInfoId(null)}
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
            detailedInfo="Zapobiega wielokrotnemu pobieraniu dokładnie tej samej podstrony pod różnymi wariantami linku. Przed dodaniem adresu do kolejki usuwa kotwice (#sekcja), zbędne ukośniki na końcu ścieżki oraz parametry kampanii marketingowych (utm_source, utm_medium, fbclid, gclid, mc_cid, ref), a pozostałe parametry sortuje alfabetycznie. Dzięki temu limit podstron nie marnuje się na duplikaty."
            checked={config.urlNormalizationEnabled}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-normalize'}
            onToggleInfo={() => toggleInfo('cfg-normalize')}
            onCloseInfo={() => setOpenInfoId(null)}
            onToggle={(v) => patch({ urlNormalizationEnabled: v })}
          />

          <ToggleRow
            id="cfg-timeouts"
            label="Timeouty połączeń (Connect / Read Timeout)"
            description="Osobny limit czasu na nawiązanie połączenia i odczyt odpowiedzi serwera."
            detailedInfo="Chroni kolejkę skanowania przed zablokowaniem przez wolne lub zawieszone serwery. „Połączenie (s)” to maksymalny czas oczekiwania na nawiązanie połączenia i pierwsze nagłówki odpowiedzi HTTP, natomiast „Odczyt (s)” ogranicza czas pobierania samej treści strony HTML. Dla bardzo wolnych serwisów możesz wydłużyć te wartości (do 15 s / 20 s), a dla szybkiego skanowania dużych witryn skrócić do 3–5 s."
            checked={config.timeoutsEnabled}
            disabled={disabled}
            infoOpen={openInfoId === 'cfg-timeouts'}
            onToggleInfo={() => toggleInfo('cfg-timeouts')}
            onCloseInfo={() => setOpenInfoId(null)}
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
