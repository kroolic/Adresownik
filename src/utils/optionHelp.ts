import type { ReconConfig } from '../types.ts';

export interface OptionHelpEntry {
  title: string;
  description: string;
  details?: string;
  tip?: string;
}

export const SCANNER_OPTION_HELP = {
  crawlSubpages: {
    title: 'Przeszukaj podstrony (partiami po 5)',
    description:
      'Po przeanalizowaniu strony głównej skaner podąża za wewnętrznymi linkami tej samej domeny (priorytetowo: Kontakt, Zespół, Redakcja, Zarząd, O nas) i wyciąga z nich adresy e-mail wraz z nazwiskami i stanowiskami.',
    details:
      'Podstrony pobierane są równolegle partiami (domyślnie po 5 na raz) z paskiem postępu na żywo. Możesz ustawić limit do 1000 podstron na jedno uruchomienie i w dowolnej chwili zatrzymać skanowanie bez utraty zebranych kontaktów.',
    tip: 'Wyłącz tę opcję, jeśli interesuje Cię wyłącznie jedna konkretna strona (np. wklejony bezpośredni link do zakładki /kontakt).',
  },
  scanCtSubdomains: {
    title: 'Pobieraj e-maile z subdomen (crt.sh)',
    description:
      'Automatycznie odpytuje publiczne logi Certificate Transparency (crt.sh / CertSpotter) dla badanej domeny, wybiera aktywne subdomeny WWW i wyciąga z nich adresy e-mail.',
    details:
      'System odfiltrowuje techniczne subdomeny pocztowe i sieciowe (np. smtp, ns, cdn), sprawdza wybraną przez Ciebie liczbę najbardziej obiecujących subdomen (gotowe progi: 10, 20, 50, 100 lub dowolna własna wartość od 1 do 100) oraz do 2 ich najważniejszych podstron kontaktowych. Każdy adres z subdomeny ma w tabeli wyraźnie wskazaną źródłową subdomenę.',
    tip: 'Wyłącz, jeśli chcesz skanować wyłącznie główny adres witryny bez sprawdzania powiązanych subdomen organizacji.',
  },
  skipVisited: {
    title: 'Pomijaj już przeskanowane podstrony',
    description:
      'Zapamiętuje w przeglądarce adresy odwiedzone podczas poprzednich skanowań tej samej domeny i przy kolejnym uruchomieniu pobiera wyłącznie nowe, nieodwiedzone podstrony.',
    details:
      'Dzięki temu możesz skanować duże serwisy etapami (np. po 30 lub 100 podstron), a nowe kontakty są automatycznie dopisywane do istniejącej listy bez duplikatów.',
    tip: 'Odznacz lub kliknij „Skanuj od zera”, jeśli strona została zaktualizowana i chcesz ponownie sprawdzić już odwiedzone adresy.',
  },
} satisfies Record<string, OptionHelpEntry>;

export const RECON_TOGGLE_HELP = {
  crawlSubpages: {
    title: 'Przeszukaj podstrony (partiami)',
    description:
      'Rozszerza pasywny rekonesans poza stronę główną o podstrony prawne, kontaktowe i informacyjne tej samej domeny (do 1000 stron w serii).',
    details:
      'Priorytetowo analizuje ścieżki takie jak /kontakt, /polityka-prywatnosci, /rodo, /regulamin, /o-nas i /dane-firmy, gdzie najczęściej publikowane są numery NIP, REGON, KRS, telefony, adresy siedziby oraz linki do dokumentów PDF.',
    tip: 'Wyłącz, jeśli potrzebujesz błyskawicznego audytu wyłącznie infrastruktury (DNS, TLS, RDAP, IP/ASN) i strony głównej.',
  },
  skipVisited: {
    title: 'Pomijaj już przeskanowane podstrony',
    description:
      'Przy ponownym rekonesansie tej samej domeny pomija już sprawdzone podstrony i przechodzi od razu do kolejnej partii adresów z kolejki.',
    details:
      'Nowo wykryte telefony, identyfikatory NIP/REGON/KRS oraz wpisy rejestrów są łączone z dotychczasowym raportem domeny bez ponownego uruchamiania już wykonanych zapytań zewnętrznych.',
    tip: 'Odznacz lub użyj „Skanuj od zera”, aby odświeżyć wszystkie moduły oraz ponownie pobrać wcześniej sprawdzone podstrony.',
  },
  manualCheckRegistries: {
    title: 'Automatyczne sprawdzenie NIP / KRS / VAT-EU w rejestrach',
    description:
      'Po wykryciu identyfikatorów firmowych we wklejonym tekście lub kodzie HTML automatycznie odpytuje bezkluczowe rejestry publiczne: Białą Listę VAT MF, otwarte API KRS oraz unijny system EU VIES.',
    details:
      'Pozwala w kilka sekund uzyskać oficjalną nazwę podmiotu, status podatnika VAT, adres siedziby, reprezentantów/zarząd, główny kod PKD i kapitał zakładowy — nawet gdy sama strona WWW blokuje automatyczne roboty (Cloudflare/WAF).',
    tip: 'Wyłącz, jeśli chcesz jedynie szybko wyciągnąć surowe numery telefonów i NIP z tekstu bez wykonywania zapytań do rejestrów.',
  },
  includeScannerEmailsInPdf: {
    title: 'Wspólny raport PDF (OSINT + e-maile ze Skanera)',
    description:
      'Dołącza do generowanego raportu PDF rekonesansu pełną tabelę adresów e-mail, adresatów, stanowisk i wyników weryfikacji MX zapisanych w Skanerze dla tej samej domeny.',
    details:
      'Jeśli najpierw przeskanowałeś stronę w zakładce „Skaner strony”, oba wyniki łączą się automatycznie w jeden spójny dokument audytowy PDF.',
    tip: 'Możesz wyłączyć tę opcję, jeśli chcesz wyeksportować sam raport techniczny/rejestrowy bez listy adresów e-mail.',
  },
} satisfies Record<string, OptionHelpEntry>;

export const RECON_MODULE_HELP: Record<keyof ReconConfig, OptionHelpEntry> = {
  screenshot: {
    title: 'Miniaturka strony głównej',
    description:
      'Pobiera wizualny podgląd (zrzut ekranu) strony głównej lub obrazek OpenGraph (og:image) i osadza go zarówno na górze raportu w aplikacji, jak i na pierwszej stronie eksportowanego PDF.',
    details:
      'Ułatwia błyskawiczną identyfikację witryny w archiwum raportów oraz sprawdzenie, czy pod domeną działa realna strona firmowa, strona zaparkowana czy komunikat blokady.',
    tip: 'Wyłączenie skraca czas skanowania o 2–5 sekund i zmniejsza rozmiar wynikowego pliku PDF.',
  },
  business: {
    title: 'Dane firmowe, kontakt i metadane',
    description:
      'Ekstrahuje ze strony głównej oraz podstron prawnych i kontaktowych numery telefonów, adresy siedziby, godziny otwarcia, NIP, REGON, KRS, VAT-EU, profile społecznościowe, kanały RSS/Atom, OpenGraph i Schema.org JSON-LD.',
    details:
      'Rozpoznaje polskie i międzynarodowe zapisy telefonów (z myślnikami, spacjami, nawiasami) z odfiltrowaniem fałszywych trafień (np. numerów kont bankowych, dat czy IP) oraz weryfikuje sumy kontrolne NIP.',
    tip: 'Pozostaw włączone, jeśli chcesz automatycznie zasilać moduł rejestrów publicznych (VAT / KRS / VIES).',
  },
  registries: {
    title: 'Publiczne rejestry firmowe (VAT / KRS / VIES)',
    description:
      'Automatycznie weryfikuje wykryte identyfikatory NIP, REGON, KRS i VAT-EU w oficjalnych, darmowych bazach bez wymagania klucza API.',
    details:
      'Sprawdza Białą Listę VAT Ministerstwa Finansów (status czynnego podatnika VAT, liczba rachunków, reprezentanci), otwarte API KRS (zarząd, PKD, kapitał zakładowy, forma prawna) oraz system EU VIES (aktywność VAT-UE). Generuje też gotowe skróty do wyszukiwarek CEIDG i GUS REGON.',
    tip: 'Wymaga włączonego modułu „Dane firmowe” (skąd pobierane są NIP/REGON/KRS) lub wklejenia danych w trybie ręcznym.',
  },
  dpoAndPrivacy: {
    title: 'Inspektor Ochrony Danych (IOD / DPO) i RODO',
    description:
      'Analizuje politykę prywatności, klauzule informacyjne RODO i podstrony kontaktowe w poszukiwaniu wyznaczonego Inspektora Ochrony Danych (IOD/DPO) oraz Administratora Danych.',
    details:
      'Wyciąga imię i nazwisko IOD, dedykowane adresy e-mail (np. iod@, rodo@, dpo@), numery telefonów, linki do dokumentów prywatności oraz dokładne cytaty kontekstowe ze strony.',
    tip: 'Najlepsze wyniki daje przy włączonym przeszukiwaniu podstron (wtedy skaner dociera również do /polityka-prywatnosci i /rodo).',
  },
  githubIntel: {
    title: 'Powiązane organizacje i repozytoria GitHub',
    description:
      'Pasywnie sprawdza bez klucza API, czy badana domena lub firma posiada publiczną organizację lub repozytoria Open-Source w serwisie GitHub.',
    details:
      'Weryfikuje linki github.com znalezione na stronie oraz dopasowuje profil organizacji po nazwie domeny (sprawdzając zgodność strony WWW lub adresu e-mail, aby uniknąć fałszywych trafień). Pokazuje najpopularniejsze publiczne repozytoria, używane języki programowania i statystyki.',
    tip: 'Publiczne repozytoria często ujawniają stos technologiczny firmy, dokumentację techniczną oraz otwarte projekty zespołu.',
  },
  emailIntel: {
    title: 'Analiza e-maili, Gravatar, PGP i DKIM/MTA-STS',
    description:
      'Bada znalezione na stronie adresy e-mail oraz zaawansowane zabezpieczenia poczty domeny.',
    details:
      'Wykrywa schemat firmowych adresów (np. imie.nazwisko@domena.pl), obce domeny używane w kontaktach, publiczne profile Gravatar, klucze szyfrowania OpenPGP (WKD oraz keys.openpgp.org), 16 popularnych selektorów DKIM, politykę wymuszania szyfrowania MTA-STS oraz raportowanie TLS-RPT.',
    tip: 'Świetne do oceny higieny poczty i powiązań osobowych/organizacyjnych bez aktywnego odpytywania skrzynek.',
  },
  saasAndTracking: {
    title: 'Ekosystem SaaS (SPF/TXT), ID śledzące, SSO i Favicon',
    description:
      'Identyfikuje zewnętrzne narzędzia biznesowe, chmurowe i marketingowe używane przez właściciela domeny.',
    details:
      'Rekurencyjnie rozwija rekordy SPF i weryfikacyjne wpisy DNS TXT (wykrywając np. Google Workspace, Microsoft 365, HubSpot, Mailchimp, Atlassian, Zendesk), wyciąga identyfikatory GTM, GA4, Google Ads, Meta Pixel, Clarity i Hotjar, sprawdza OpenID Connect SSO, pliki llms.txt i gpc.json oraz oblicza hashe Favicon (SHA-256 i MurmurHash3 używany m.in. w Shodan).',
    tip: 'Wspólne ID analityczne lub identyczny hash Favicon pozwalają w OSINT powiązać ze sobą różne domeny tego samego właściciela.',
  },
  documentMeta: {
    title: 'Metadane publicznych dokumentów PDF',
    description:
      'Pobiera nagłówki i metadane publicznych plików PDF linkowanych na stronie (np. regulaminów, cenników, katalogów, formularzy RODO).',
    details:
      'Odczytuje zapisane wewnątrz pliku pola: Autor, Program tworzący (np. Microsoft Word, Adobe InDesign, LibreOffice), Producent, Tytuł oraz daty utworzenia i modyfikacji — często ujawniające oprogramowanie lub nazwiska osób przygotowujących dokumenty.',
    tip: 'Analizuje wyłącznie niewielki, bezpieczny limit publicznych PDF-ów z tej samej domeny.',
  },
  reputation: {
    title: 'Reputacja DNSBL i rejestr GLEIF (LEI)',
    description:
      'Sprawdza reputację adresu IP i domeny na publicznych listach blokad antyspamowych (DNSBL) oraz wyszukuje globalny kod podmiotu prawnego LEI w bazie GLEIF.',
    details:
      'Listy DNSBL (np. Spamhaus, SORBS, SURBL) sygnalizują, czy dany serwer lub domena były zgłaszane za spam/nadużycia. Rejestr GLEIF ujawnia zweryfikowany status prawny większych spółek działających na rynkach finansowych i międzynarodowych.',
    tip: 'Wpis na liście DNSBL przy współdzielonym hostingu może dotyczyć sąsiedniej strony na tym samym IP — zawsze zestawiaj wynik z sekcją Sieć IP/ASN.',
  },
  publicFiles: {
    title: 'Standardowe pliki publiczne',
    description:
      'Sprawdza obecność i pobiera podgląd 6 ustandaryzowanych plików technicznych w katalogu głównym i /.well-known/.',
    details:
      'Obejmuje: robots.txt (reguły indeksowania i ukryte ścieżki), security.txt (kontakt bezpieczeństwa RFC 9116), sitemap.xml (mapa podstron i liczba URL-i), humans.txt (autorzy strony), ads.txt (autoryzowani sprzedawcy reklam) oraz manifest.json (konfiguracja PWA).',
    tip: 'W treści robots.txt i sitemap.xml często można odkryć panele, podstrony archiwalne lub strukturę całego serwisu.',
  },
  httpAndTech: {
    title: 'Nagłówki HTTP, technologie i ciasteczka',
    description:
      'Przeprowadza pasywny audyt odpowiedzi serwera HTTP, zabezpieczeń przeglądarkowych oraz stosu technologicznego witryny.',
    details:
      'Śledzi łańcuch przekierowań, wypisuje nagłówki serwera (Server, X-Powered-By), ocenia obecność 6 kluczowych nagłówków bezpieczeństwa (HSTS, CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy), rozpoznaje CMS/frameworki/CDN oraz sprawdza flagi bezpieczeństwa ciasteczek (HttpOnly, Secure, SameSite).',
    tip: 'Przydatne zarówno w rekonesansie technologicznym, jak i szybkim przeglądzie higieny bezpieczeństwa strony.',
  },
  dns: {
    title: 'Rekordy DNS i poczta',
    description:
      'Pobiera komplet kluczowych rekordów strefy DNS dla badanej domeny i analizuje konfigurację poczty.',
    details:
      'Sprawdza rekordy A (IPv4), AAAA (IPv6), CNAME, MX (wraz z automatycznym rozpoznaniem operatora poczty), NS (serwery nazw), TXT, polityki anty-spoofingowe SPF i DMARC oraz rekordy CAA ograniczające uprawnionych wystawców certyfikatów SSL.',
    tip: 'Brak SPF/DMARC lub polityka p=none wskazuje na słabszą ochronę domeny przed podszywaniem się w e-mailach.',
  },
  tls: {
    title: 'Certyfikat SSL/TLS i domeny SAN',
    description:
      'Łączy się bezpośrednio przez TLS z portem 443 i odczytuje szczegółowe parametry certyfikatu szyfrowania.',
    details:
      'Pokazuje wystawcę (CA), organizację w polu Subject, protokół TLS i szyfr, daty ważności (dni do wygaśnięcia), odcisk SHA-256 oraz pełną listę alternatywnych nazw domen (SAN) objętych tym samym certyfikatem.',
    tip: 'Lista SAN w certyfikacie często ujawnia inne domeny i subdomeny należące do tego samego podmiotu lub utrzymywane na tej samej infrastrukturze.',
  },
  rdapDomain: {
    title: 'RDAP / WHOIS domeny',
    description:
      'Odpytuje autorytatywny serwer RDAP (nowoczesny następca WHOIS) rejestru właściwego dla rozszerzenia domeny (np. NASK dla .pl, Verisign dla .com, EURid dla .eu).',
    details:
      'Zwraca nazwę rejestratora, datę pierwotnej rejestracji, ostatniej aktualizacji i wygaśnięcia domeny, serwery nazw (NS), statusy domenowe (np. clientTransferProhibited) oraz stan podpisu DNSSEC.',
    tip: 'Data rejestracji domeny pomaga ocenić wiarygodność i staż witryny (np. świeżo zarejestrowane domeny wymagają większej ostrożności).',
  },
  network: {
    title: 'Sieć IP, ASN i Reverse DNS (PTR)',
    description:
      'Identyfikuje operatora infrastruktury sieciowej, na której utrzymywana jest badana domena.',
    details:
      'Ustala główny adres IP, rekordy odwrotnego DNS (PTR — często ujawniające nazwę firmy hostingowej), numer systemu autonomicznego ASN, nazwę organizacji sieciowej, prefiks BGP/CIDR, kraj oraz rejestr regionalny (np. RIPE NCC).',
    tip: 'Pozwala odróżnić własną infrastrukturę firmy od chmury (AWS, Azure, GCP), CDN (Cloudflare) czy popularnych polskich hostingów współdzielonych.',
  },
  ctSubdomains: {
    title: 'Subdomeny (Certificate Transparency)',
    description:
      'Pasywnie wyszukuje historyczne i aktualne subdomeny, dla których kiedykolwiek wystawiono publiczny certyfikat SSL/TLS.',
    details:
      'Korzysta z publicznych logów Certificate Transparency (CertSpotter oraz crt.sh) bez wysyłania żadnych zapytań bezpośrednio do subdomen. Pokazuje liczbę certyfikatów, daty pierwszego i najnowszego wpisu oraz filtrowaną listę unikalnych nazw hostów.',
    tip: 'Wykryte subdomeny mogą wskazywać na dodatkowe usługi firmy (sklep, poczta, portal klienta, środowiska testowe, API).',
  },
  activeSubdomains: {
    title: 'Aktywne sprawdzenie subdomen (HTTP, IP, CNAME / Takeover)',
    description:
      'Weryfikuje najważniejsze subdomeny znalezione w crt.sh: sprawdza ich rekordy DNS (A/CNAME), kod odpowiedzi HTTP, tytuł strony oraz potencjalne ryzyko porzuconej subdomeny (subdomain takeover).',
    details:
      'Dla maksymalnie 25 priorytetowych subdomen wykonuje bezpieczne sprawdzenie DNS i szybkie zapytanie HTTP. Jeśli rekord CNAME wskazuje na zewnętrzną usługę chmurową (np. GitHub Pages, S3, Heroku, Azure, Netlify, Shopify), która zwraca komunikat nieprzypisanej domeny, aplikacja oznacza potencjalne ryzyko przejęcia subdomeny.',
    tip: 'Wyłącz, jeśli zależy Ci wyłącznie na w 100% pasywnym rekonesansie bez łączenia się z subdomenami.',
  },
  wayback: {
    title: 'Historia witryny (Wayback Machine)',
    description:
      'Sprawdza w archiwum Internet Archive (web.archive.org), od kiedy witryna jest zarchiwizowana i kiedy wykonano jej najnowszą kopię.',
    details:
      'Udostępnia bezpośrednie linki do najstarszej migawki, najnowszej migawki oraz pełnego kalendarza zmian historycznych witryny.',
    tip: 'W starych migawkach często znajdują się historyczne dane właściciela, dawne numery telefonów lub wcześniejsze przeznaczenie domeny.',
  },
  ecosystem: {
    title: 'Aplikacje mobilne, zasoby trzecie i BIMI',
    description:
      'Mapuje powiązania witryny z aplikacjami mobilnymi, zewnętrznymi dostawcami skryptów oraz zweryfikowanym logo w poczcie (BIMI).',
    details:
      'Sprawdza pliki /.well-known/apple-app-site-association (identyfikatory aplikacji iOS) oraz /.well-known/assetlinks.json (pakiety Android), kataloguje zewnętrzne domeny trzecie ładowane w kodzie HTML (CDN, analityka, czaty, płatności) oraz rekord DNS BIMI (Brand Indicators for Message Identification).',
    tip: 'Ujawnia ekosystem technologiczny marki poza samą stroną WWW — w tym oficjalne aplikacje mobilne i zintegrowane bramki płatności.',
  },
  bankingAndLegal: {
    title: 'Rachunki IBAN, BDO, regulaminy, e-commerce i BIP/dotacje',
    description:
      'Wydobywa ze strony i regulaminów numery rachunków bankowych (NRB/IBAN) wraz z rozpoznaniem banku i krzyżową weryfikacją na Białej Liście VAT, numery BDO, zapisy o kapitale zakładowym, sądzie rejestrowym, bramki płatnicze, kurierów oraz linki BIP i dotacji UE.',
    details:
      'Sprawdza poprawność sumy kontrolnej MOD-97 każdego wykrytego numeru konta, identyfikuje polski bank po kodzie rozliczeniowym i oznacza, czy rachunek pokrywa się z oficjalną Białą Listą VAT MF. Rozpoznaje także ekosystem sklepowy (Przelewy24, PayU, Stripe, Tpay, Blik, InPost, DPD, DHL) oraz ślady zamówień publicznych (e-Zamówienia, Baza Konkurencyjności, BIP).',
    tip: 'Niezastąpione przy weryfikacji kontrahentów i sklepów internetowych przed dokonaniem przelewu lub współpracy B2B.',
  },
  commsAndTeam: {
    title: 'Komunikatory, rezerwacje, wsparcie i struktura zespołu',
    description:
      'Odnajduje kanały szybkiego kontaktu (WhatsApp, Telegram, Signal, Discord, Messenger, Teams), systemy rezerwacji i helpdeski (Calendly, Booksy, Zendesk, Intercom, LiveChat) oraz buduje tabelę kluczowych osób ze strony.',
    details:
      'Analizuje linki komunikatorów, widżety obsługi klienta oraz dane o członkach zespołu / zarządu ze stron kontaktowych, podstron „O nas / Zespół” i danych strukturalnych Schema.org Person (imię, stanowisko, e-mail, telefon, LinkedIn). Adresy fizyczne zyskują gotowe linki do Google Maps i OpenStreetMap.',
    tip: 'Pozwala szybko dotrzeć do właściwych kanałów komunikacji i zmapować strukturę organizacyjną firmy.',
  },
  tlsAndMailAudit: {
    title: 'Audyt dostarczalności poczty (A–F, BIMI SVG) i protokołów TLS / HSTS Preload',
    description:
      'Wystawia zbiorczą ocenę konfiguracji poczty (od A+ do F) na podstawie SPF (z limitem 10 zapytań RFC 7208), DMARC, DKIM, MTA-STS, TLS-RPT i BIMI SVG oraz audytuje wersje TLS (1.0–1.3), siłę klucza, HTTP/2, HTTP/3 i listę HSTS Preload.',
    details:
      'Sprawdza, czy serwer przypadkiem nie akceptuje przestarzałych protokołów TLS 1.0/1.1, weryfikuje status domeny w publicznej bazie HSTS Preload, pobiera certyfikatowy łańcuch oraz plik logo BIMI SVG i przygotowuje gotowe, konkretne zalecenia naprawcze po polsku.',
    tip: 'Świetna diagnoza przed uruchomieniem kampanii mailingowych lub podczas audytu higieny bezpieczeństwa domeny.',
  },
  cloudAndCms: {
    title: 'Zasoby chmurowe, otwarte API, wersje CMS (WordPress) i bibliotek JS',
    description:
      'Wykrywa zasoby chmurowe (AWS S3, Azure Blob, GCS, Firebase, Supabase), publiczne punkty końcowe (GraphQL, Swagger/OpenAPI, .js.map, nostr.json, atproto-did) oraz wersje CMS, wtyczek i bibliotek JS.',
    details:
      'Dla stron WordPress odczytuje aktywne motywy, wtyczki (/wp-content/plugins/...) i metadane /wp-json/. Dla bibliotek front-endowych (jQuery, Bootstrap, React, Vue, Angular) sprawdza wykryte wersje i sygnalizuje potencjalnie przestarzałe wydania wymagające aktualizacji.',
    tip: 'Ułatwia szybki audyt powierzchni technologicznej i wykrycie nieużywanych lub nieaktualnych komponentów.',
  },
  officeAndExif: {
    title: 'Metadane dokumentów Office (DOCX, XLSX, PPTX) i zdjęć EXIF',
    description:
      'Analizuje publiczne pliki pakietu Office linkowane na stronie (autor, ostatnio modyfikujący, firma, program, daty) oraz nagłówki EXIF zdjęć JPG (aparat, oprogramowanie, ewentualne współrzędne GPS).',
    details:
      'Pobiera bezpiecznie ograniczone fragmenty publicznych dokumentów .docx/.xlsx/.pptx (odczyt docProps/core.xml bez makr) oraz nagłówki zdjęć JPEG, ostrzegając, jeśli na stronie opublikowano fotografie zawierające nieusunięte dane lokalizacyjne GPS.',
    tip: 'Często ujawnia wewnętrzne loginy pracowników, nazwy firm-wykonawców oraz przypadkowe wycieki metadanych.',
  },
  reverseOsint: {
    title: 'Powiązania międzydomenowe (Reverse IP, SAN) i historia zmian Wayback',
    description:
      'Identyfikuje sąsiednie domeny współdzielące certyfikat SSL (SAN) lub ten sam adres IP (Reverse IP), analizuje ewolucję strony na przestrzeni lat w Wayback Machine oraz wykrywa wspólne identyfikatory w Twojej lokalnej historii.',
    details:
      'Porównuje archiwalne migawki witryny pod kątem zmian tytułów, CMS-a, numerów telefonów i NIP-ów. Dodatkowo automatycznie krzyżuje zbadane domeny zapisane lokalnie w przeglądarce, wykrywając wspólne kody GTM/GA4/Pixel, adresy IP, NIP-y oraz identyczny hash Favicon.',
    tip: 'Idealny moduł do odkrywania sieci powiązanych serwisów i marek należących do tego samego właściciela.',
  },
  securityScorecard: {
    title: 'Karta oceny bezpieczeństwa (Security Scorecard 0–100 / A+–F) i poprawki',
    description:
      'Wystawia zbiorczą ocenę utwardzenia całej domeny w 5 filarach (HTTP, SSL/TLS, Poczta/DNS, Higiena kodu/plików, Infrastruktura/linki) wraz z gotowymi do skopiowania poprawkami.',
    details:
      'Łączy wyniki pozostałych włączonych modułów w jedną czytelną kartę punktową 0–100 (A+ do F) i generuje konkretne fragmenty konfiguracji (nagłówki Nginx/Apache, rekordy SPF/DMARC, blokada .env/.git, flagi Set-Cookie, CSP).',
    tip: 'Najlepszy punkt startowy przy audycie własnej strony WWW lub środowiska laboratoryjnego.',
  },
  exposureAndSecrets: {
    title: 'Audyt wystawionych plików konfiguracyjnych i wycieków w HTML/JS',
    description:
      'Pasywnie sprawdza, czy na testowanej stronie przypadkiem nie udostępniono wrażliwych plików (.env, .git/HEAD, phpinfo.php, .DS_Store, kopii zapasowych, Directory Listing) oraz czy publiczny kod HTML/JS nie zawiera przypadkowo zaszytych kluczy API.',
    details:
      'Każdy wynik jest weryfikowany pod kątem rzeczywistej sygnatury treści (odporność na fałszywe trafienia SPA/soft-404), a ewentualnie znalezione tokeny są automatycznie maskowane (redakcja) wyłącznie jako alert bezpieczeństwa dla właściciela strony.',
    tip: 'Używaj wyłącznie wobec własnych wdrożeń i laboratoriów, aby wyłapać przypadkowe błędy publikacji przed innymi.',
  },
  extendedDns: {
    title: 'Rozszerzony audyt DNS (propagacja DoH, SRV, DANE/TLSA i IPv6)',
    description:
      'Porównuje rekordy A, AAAA, MX i NS między trzema publicznymi resolverami DoH (Cloudflare 1.1.1.1, Google 8.8.8.8, Quad9 9.9.9.9), wyszukuje rekordy usług SRV oraz DANE/TLSA i sprawdza gotowość strony na IPv6.',
    details:
      'Pozwala natychmiast wykryć niespójności propagacji DNS po zmianie hostingu, odkryć usługi typu Autodiscover/SIP/XMPP/CalDAV (SRV), zweryfikować przypięcie certyfikatu w DNS (TLSA) oraz przetestować dostępność HTTPS po IPv6.',
    tip: 'Nieocenione po migracji domeny, zmianie serwera poczty lub wdrażaniu dual-stack IPv4/IPv6.',
  },
  linksAndHygiene: {
    title: 'Audyt linków (404 / przekierowania), Mixed Content, TTFB i SEO',
    description:
      'Mierzy czas pierwszej odpowiedzi serwera (TTFB), wykrywa zepsute linki (404/500), długie łańcuchy/pętle przekierowań, niezabezpieczone zasoby http:// na stronie https:// (Mixed Content) oraz braki podstawowych tagów SEO/dostępności.',
    details:
      'Sprawdza reprezentatywną próbkę linków wewnętrznych i zewnętrznych, analizuje długość <title> i meta description, obecność canonical, hreflang, atrybutu lang, viewport, nagłówków H1 oraz brakujących atrybutów alt na obrazkach.',
    tip: 'Szybka kontrola jakości technicznej witryny po wdrożeniu nowej wersji strony.',
  },
};

export interface CrawlerOptionHelpItem {
  key: string;
  label: string;
  summary: string;
  details: string;
  tip: string;
}

export const CRAWLER_OPTION_HELP: Record<string, CrawlerOptionHelpItem> = {
  robots: {
    key: 'robots',
    label: 'Parser pliku robots.txt',
    summary:
      'Pobiera i cachuje plik /robots.txt (na 15 minut) zgodnie ze standardem RFC 9309, automatycznie respektując reguły Disallow, Allow oraz Crawl-delay.',
    details:
      'Sprawdza dyrektywy dopasowane do nazwy bota lub ogólnej sekcji „*”. Jeśli administrator zdefiniował opóźnienie Crawl-delay, crawler sam dostosowuje tempo zapytań i omija zabronione ścieżki.',
    tip: 'Zalecane pozostawienie włączonej opcji dla pełnej zgodności ze standardami sieciowymi.',
  },
  ratelimit: {
    key: 'ratelimit',
    label: 'Rate Limiter (per domena) i równoległość',
    summary:
      'Ogranicza tempo wysyłania żądań do jednego serwera oraz maksymalną liczbę jednoczesnych połączeń (1–5).',
    details:
      'Parametr „Odstęp (ms)” określa minimalną przerwę między kolejnymi partiami zapytań (150–5000 ms), a „Równoległość” steruje liczbą równolegle pobieranych podstron.',
    tip: 'Dla mniejszych serwerów ustaw 1–2 połączenia i odstęp 1000–2000 ms, aby uniknąć przeciążenia i blokad HTTP 429.',
  },
  backoff: {
    key: 'backoff',
    label: 'Obsługa 429 i 503 (Exponential Backoff + Retry-After)',
    summary:
      'Automatycznie ponawia żądania po odpowiedziach 429 Too Many Requests oraz 503 Service Unavailable z poszanowaniem nagłówka Retry-After.',
    details:
      'Gdy serwer chwilowo prosi o zwolnienie, crawler odczytuje nagłówek Retry-After lub wykładniczo wydłuża czas oczekiwania przed kolejną próbą (maksymalnie 2 ponowienia na adres).',
    tip: 'Wyłączenie przyspiesza skanowanie, ale powoduje natychmiastowe pomijanie chwilowo przeciążonych podstron.',
  },
  breaker: {
    key: 'breaker',
    label: 'Automatyczny wyłącznik (Circuit Breaker)',
    summary:
      'Wstrzymuje dalsze skanowanie po serii 5 kolejnych błędów 403/429/503, chroniąc serwer docelowy i reputację IP.',
    details:
      'Jeśli witryna konsekwentnie odrzuca ruch zaporą WAF lub limitem zapytań, wyłącznik bezpiecznie zatrzymuje kolejkę i zachowuje wszystkie zebrane dotychczas wyniki.',
    tip: 'Pozostaw włączone — szczególnie przy dużych skanach na 100–1000 podstron.',
  },
  api: {
    key: 'api',
    label: 'Warstwa integracji z API (JSON / security.txt)',
    summary:
      'Oprócz parsowania HTML sprawdza publiczne, ustandaryzowane źródła danych: /.well-known/security.txt oraz ogłoszone endpointy JSON / WP REST.',
    details:
      'Odczytuje oficjalne kontakty bezpieczeństwa (RFC 9116) oraz publiczne źródła strukturalne zadeklarowane w znacznikach <link> strony.',
    tip: 'Często pozwala wydobyć dodatkowe, oficjalne adresy e-mail, których nie ma w zwykłej stopce HTML.',
  },
  ua: {
    key: 'ua',
    label: 'Konfigurowalny nagłówek User-Agent',
    summary:
      'Wysyła standardowy, neutralny nagłówek HTTP User-Agent przeglądarki lub własny identyfikator zdefiniowany przez użytkownika.',
    details:
      'Domyślnie używany jest neutralny nagłówek przeglądarki bez ujawniania nazwy narzędzia. W razie potrzeby możesz wpisać tu własny User-Agent dla testowanego laboratorium.',
    tip: 'Pozostaw domyślny neutralny nagłówek przeglądarki dla najlepszej kompatybilności z serwerami WWW.',
  },
  compression: {
    key: 'compression',
    label: 'Kompresja (gzip / br) i standardowe nagłówki HTTP',
    summary:
      'Wysyła nagłówki Accept, Accept-Language (pl, en) i obsługuje kompresję gzip, deflate oraz Brotli.',
    details:
      'Skompresowane dokumenty HTML są nawet 4–6 razy mniejsze w przesyle, co wyraźnie przyspiesza skanowanie dużych witryn i oszczędza transfer.',
    tip: 'Zalecane pozostawienie włączonej opcji w niemal każdym scenariuszu.',
  },
  cookies: {
    key: 'cookies',
    label: 'Zarządzanie sesją i ciasteczkami (Cookie Jar)',
    summary:
      'Przechowuje ciasteczka zwracane przez serwer (Set-Cookie) i odsyła je w kolejnych zapytaniach w ramach tej samej sesji skanowania.',
    details:
      'Magazyn jest odizolowany per skanowanie (ciasteczka nigdy nie przechodzą między domenami) i znika z pamięci natychmiast po zakończeniu pracy.',
    tip: 'Pomaga na witrynach wymagających ciasteczka sesyjnego lub językowego do poprawnego wyświetlania podstron.',
  },
  redirects: {
    key: 'redirects',
    label: 'Kontrola przekierowań (301 / 302)',
    summary:
      'Automatycznie podąża za przekierowaniami HTTP (301, 302, 307, 308) z limitem głębokości przeskoków (1–10).',
    details:
      'Każdy kolejny adres przekierowania przechodzi ponowną weryfikację bezpieczeństwa (blokada sieci prywatnych/lokalnych). Chroni przed nieskończonymi pętlami przekierowań.',
    tip: 'Warto zostawić włączone (domyślnie maks. 5 przeskoków), bo większość witryn przekierowuje np. z http na https lub na www.',
  },
  normalize: {
    key: 'normalize',
    label: 'Deduplikacja i normalizacja adresów URL',
    summary:
      'Usuwa parametry śledzące (utm_*, fbclid, gclid, ref), kotwice (#) i zbędne ukośniki, zapobiegając wielokrotnemu pobieraniu tej samej strony.',
    details:
      'Ujednolica warianty linków i sortuje parametry zapytania przed dodaniem do kolejki, dzięki czemu limit podstron wykorzystujesz wyłącznie na unikalne treści.',
    tip: 'Zawsze warto mieć włączone — szczególnie w sklepach i serwisach z linkami kampanijnymi.',
  },
  timeouts: {
    key: 'timeouts',
    label: 'Timeouty połączeń (Connect / Read Timeout)',
    summary:
      'Ustawia oddzielne limity czasu na nawiązanie połączenia (3–15 s) oraz na pobranie treści strony (4–20 s).',
    details:
      'Chroni skaner przed wielominutowym zawieszeniem na pojedynczej wolnej lub niedziałającej podstronie.',
    tip: 'Dla bardzo wolnych serwerów zwiększ limity do 10–15 s; dla szybkiego skanowania dużych serwisów skróć do 3–5 s.',
  },
};


