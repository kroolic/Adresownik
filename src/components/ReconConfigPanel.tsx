import type { ReconConfig } from '../types.ts';
import { RECON_MODULE_HELP } from '../utils/optionHelp.ts';
import { InfoPopover } from './InfoPopover.tsx';

interface ReconOptionSpec {
  key: keyof ReconConfig;
  label: string;
  description: string;
}

export const RECON_OPTION_SPECS: ReconOptionSpec[] = [
  {
    key: 'screenshot',
    label: 'Miniaturka strony głównej',
    description: 'Zrzut ekranu strony głównej wstawiany do raportu oraz eksportu PDF',
  },
  {
    key: 'securityScorecard',
    label: 'Ocena bezpieczeństwa (Scorecard A+–F) i gotowe poprawki',
    description: 'Zbiorcza punktacja 0–100 w 5 filarach oraz gotowe fragmenty konfiguracji (Nginx, Apache, SPF/DMARC, Cookie)',
  },
  {
    key: 'exposureAndSecrets',
    label: 'Wystawione pliki (.env/.git) i wycieki sekretów w HTML/JS',
    description: 'Pasywny audyt wrażliwych ścieżek, Directory Listing oraz zamaskowany skan kluczy API/tokenów w kodzie',
  },
  {
    key: 'extendedDns',
    label: 'Rozszerzony DNS (propagacja DoH, SRV, DANE/TLSA, IPv6)',
    description: 'Porównanie 1.1.1.1 / 8.8.8.8 / 9.9.9.9, rekordy SRV, TLSA oraz test gotowości strony na IPv6',
  },
  {
    key: 'linksAndHygiene',
    label: 'Audyt linków (404), Mixed Content, TTFB i SEO/A11y',
    description: 'Zepsute linki, łańcuchy przekierowań, zasoby HTTP na HTTPS, czas TTFB oraz tagi title/canonical/alt',
  },
  {
    key: 'business',
    label: 'Dane firmowe, kontakt i metadane',
    description: 'Telefony, adresy, NIP/REGON/KRS/VAT-EU, social media, RSS, OpenGraph i JSON-LD',
  },
  {
    key: 'registries',
    label: 'Publiczne rejestry firmowe',
    description: 'Biała Lista VAT (NIP/REGON), KRS Open API, automatyczny EU VIES (PL+NIP) oraz linki CEIDG/REGON',
  },
  {
    key: 'bankingAndLegal',
    label: 'Rachunki IBAN, BDO, regulaminy, e-commerce i BIP',
    description: 'Numery kont bankowych + weryfikacja na Białej Liście VAT, BDO, kapitał, bramki płatności, kurierzy i BIP/dotacje',
  },
  {
    key: 'commsAndTeam',
    label: 'Komunikatory, rezerwacje, wsparcie i zespół',
    description: 'WhatsApp, Telegram, Discord, Calendly, Booksy, Zendesk/LiveChat oraz tabela osób i stanowisk',
  },
  {
    key: 'dpoAndPrivacy',
    label: 'Inspektor Ochrony Danych (IOD / DPO) i RODO',
    description: 'Wykrywanie IOD, adresów iod@/rodo@, telefonów i administratora danych z polityk prywatności',
  },
  {
    key: 'githubIntel',
    label: 'Organizacje i repozytoria GitHub',
    description: 'Pasywne wyszukiwanie powiązanej organizacji GitHub, publicznych repozytoriów i języków kodu',
  },
  {
    key: 'emailIntel',
    label: 'Analiza e-maili, Gravatar, PGP i DKIM/MTA-STS',
    description: 'Wzorzec adresacji firmy, obce domeny e-mail, profile Gravatar, klucze OpenPGP, selektory DKIM, MTA-STS i TLS-RPT',
  },
  {
    key: 'tlsAndMailAudit',
    label: 'Audyt poczty (ocena A–F, BIMI SVG) i TLS / HSTS Preload',
    description: 'Ocena dostarczalności poczty, limit 10 lookupów SPF, logo BIMI, wersje TLS 1.0–1.3, HTTP/2/3 i HSTS Preload',
  },
  {
    key: 'saasAndTracking',
    label: 'Ekosystem SaaS (SPF/TXT), ID śledzące, SSO i Favicon',
    description: 'Rozwinięcie SPF i tokenów TXT na narzędzia SaaS, ID GTM/GA4/Pixel/AdSense, OpenID SSO, llms.txt i hash favicon',
  },
  {
    key: 'cloudAndCms',
    label: 'Chmura (S3/Azure/Firebase), API i wersje CMS / JS',
    description: 'Wykrywanie bucketów chmurowych, GraphQL/Swagger/.js.map, wtyczek WordPress oraz przestarzałych bibliotek JS',
  },
  {
    key: 'documentMeta',
    label: 'Metadane publicznych dokumentów PDF',
    description: 'Autor, program i daty utworzenia publicznych plików PDF linkowanych na stronie (regulaminy, cenniki)',
  },
  {
    key: 'officeAndExif',
    label: 'Metadane Office (DOCX/XLSX/PPTX) i zdjęć EXIF',
    description: 'Autor, firma i historia edycji plików Office oraz aparat, oprogramowanie i współrzędne GPS ze zdjęć JPG',
  },
  {
    key: 'reputation',
    label: 'Reputacja DNSBL i rejestr GLEIF (LEI)',
    description: 'Sprawdzenie IP i domeny na publicznych listach blokad (Spamhaus/SORBS/SURBL) oraz kod prawny LEI w GLEIF',
  },
  {
    key: 'reverseOsint',
    label: 'Powiązania domen (Reverse IP / SAN) i historia Wayback',
    description: 'Wspólne domeny na IP/SSL, analiza zmian na historycznych migawkach Wayback oraz pivoty lokalnej historii',
  },
  {
    key: 'publicFiles',
    label: 'Standardowe pliki publiczne',
    description: 'robots.txt, security.txt, sitemap.xml, humans.txt, ads.txt oraz manifest.json',
  },
  {
    key: 'httpAndTech',
    label: 'Nagłówki HTTP, technologie i ciasteczka',
    description: 'Audyt HSTS/CSP/X-Frame-Options, stos technologiczny, przekierowania i Set-Cookie',
  },
  {
    key: 'dns',
    label: 'Rekordy DNS i poczta',
    description: 'A, AAAA, CNAME, MX (dostawca poczty), NS, TXT, SPF, DMARC i CAA',
  },
  {
    key: 'tls',
    label: 'Certyfikat SSL/TLS i domeny SAN',
    description: 'Wystawca, termin ważności, protokół, szyfr i lista powiązanych domen SAN',
  },
  {
    key: 'rdapDomain',
    label: 'RDAP / WHOIS domeny',
    description: 'Rejestrator, abonent, daty rejestracji i wygaśnięcia, DNSSEC oraz statusy',
  },
  {
    key: 'network',
    label: 'Sieć IP, ASN i Reverse DNS (PTR)',
    description: 'Operator/hosting, numer ASN, prefiks BGP/CIDR, kraj i rekordy PTR',
  },
  {
    key: 'ctSubdomains',
    label: 'Subdomeny (Certificate Transparency)',
    description: 'Pasywne odkrywanie subdomen z logów certyfikatów i pasywnego DNS',
  },
  {
    key: 'activeSubdomains',
    label: 'Aktywne sprawdzenie subdomen (HTTP / Takeover)',
    description: 'Kod HTTP, tytuł, adres IP, CNAME oraz wykrywanie porzuconych subdomen (subdomain takeover)',
  },
  {
    key: 'wayback',
    label: 'Historia witryny (Wayback Machine)',
    description: 'Najstarsza i najnowsza migawka domeny w archiwum Internet Archive',
  },
  {
    key: 'ecosystem',
    label: 'Aplikacje mobilne, zasoby trzecie i BIMI',
    description: 'iOS/Android (.well-known), domeny zewnętrznych skryptów oraz rekord DNS BIMI',
  },
];

export function countEnabledReconModules(config: ReconConfig): number {
  return RECON_OPTION_SPECS.filter((opt) => config[opt.key]).length;
}

interface ReconConfigPanelProps {
  config: ReconConfig;
  disabled: boolean;
  onChange: (next: ReconConfig) => void;
}

export function ReconConfigPanel({ config, disabled, onChange }: ReconConfigPanelProps) {
  const enabledCount = countEnabledReconModules(config);
  const totalCount = RECON_OPTION_SPECS.length;

  const setAll = (value: boolean) => {
    const next = { ...config };
    for (const opt of RECON_OPTION_SPECS) {
      next[opt.key] = value;
    }
    onChange(next);
  };

  const toggleOne = (key: keyof ReconConfig) => {
    onChange({ ...config, [key]: !config[key] });
  };

  return (
    <div className="pt-3 border-t border-slate-200/80 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-slate-600">
          Zaznacz, które źródła mają zostać sprawdzone (
          <strong className="font-mono font-semibold text-slate-900">
            {enabledCount}/{totalCount}
          </strong>{' '}
          włączone) · kliknij <span className="font-semibold">(i)</span>, aby zobaczyć opis opcji
        </div>

        <div className="flex items-center gap-2 text-xs">
          <button
            type="button"
            disabled={disabled || enabledCount === totalCount}
            onClick={() => setAll(true)}
            className="px-2.5 py-1 font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-300 hover:text-blue-700 disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            Wszystkie TAK
          </button>
          <button
            type="button"
            disabled={disabled || enabledCount === 0}
            onClick={() => setAll(false)}
            className="px-2.5 py-1 font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-300 hover:text-slate-900 disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            Wszystkie NIE
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {RECON_OPTION_SPECS.map((opt, idx) => {
          const checked = config[opt.key];
          const switchId = `recon-opt-${opt.key}`;
          const help = RECON_MODULE_HELP[opt.key];
          const align = idx % 2 === 1 ? 'right' : 'left';
          return (
            <div
              key={opt.key}
              className={`px-3.5 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-3 ${
                checked
                  ? 'bg-white border-slate-200'
                  : 'bg-slate-100/70 border-slate-200/70'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1">
                  <label
                    htmlFor={switchId}
                    className={`text-xs font-semibold leading-snug cursor-pointer select-none ${
                      checked ? 'text-slate-900' : 'text-slate-500'
                    }`}
                  >
                    {opt.label}
                  </label>
                  <InfoPopover
                    title={help.title}
                    description={help.description}
                    details={help.details}
                    tip={help.tip}
                    align={align}
                  />
                </div>
                <label
                  htmlFor={switchId}
                  className="block text-[11px] text-slate-500 leading-snug line-clamp-2 cursor-pointer select-none"
                >
                  {opt.description}
                </label>
              </div>

              <button
                id={switchId}
                type="button"
                role="switch"
                aria-checked={checked}
                aria-label={`${opt.label}: ${checked ? 'TAK' : 'NIE'}`}
                disabled={disabled}
                onClick={() => toggleOne(opt.key)}
                className={`relative inline-flex h-6 w-14 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-1 disabled:opacity-50 ${
                  checked
                    ? 'bg-blue-700 border-blue-700'
                    : 'bg-slate-200 border-slate-300'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none w-full text-[10px] font-bold tracking-wide select-none transition-colors ${
                    checked
                      ? 'text-left pl-2 text-white'
                      : 'text-right pr-2 text-slate-600'
                  }`}
                >
                  {checked ? 'TAK' : 'NIE'}
                </span>
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute left-0.5 top-1/2 -translate-y-1/2 inline-block h-[18px] w-[18px] rounded-full bg-white shadow-xs transition-transform duration-150 ease-out ${
                    checked ? 'translate-x-8' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>

      {enabledCount === 0 && (
        <p className="text-xs font-medium text-amber-700">
          Przełącz przynajmniej jedną opcję na TAK, aby móc uruchomić rekonesans.
        </p>
      )}
    </div>
  );
}
