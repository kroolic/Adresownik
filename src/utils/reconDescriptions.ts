/**
 * Shared plain-Polish explanations ("what this data is and what it means")
 * used identically in the interactive Recon UI and the exported PDF report.
 */

export const RECON_DESCRIPTIONS = {
  // Section 1: Business, contacts, metadata
  businessSection:
    'Dane jawnie opublikowane na stronie głównej i podstronach (np. Kontakt, Polityka prywatności, Regulamin). Pozwalają ustalić, jaki podmiot prowadzi witrynę, jak się z nim skontaktować oraz jak opisuje się w wyszukiwarkach.',
  identifiers:
    'Oficjalne numery identyfikacyjne podmiotu (NIP — podatkowy, REGON — statystyczny GUS, KRS — sądowy dla spółek i fundacji, VAT-EU — do transakcji unijnych). Służą do weryfikacji firmy w rejestrach państwowych.',
  phones:
    'Numery telefoniczne wykryte w linkach „tel:”, stopce, danych strukturalnych i treści podstron. Pomagają potwierdzić realny kontakt oraz powiązać ze sobą różne strony tego samego podmiotu.',
  addresses:
    'Adresy siedziby, oddziałów lub punktów obsługi oraz godziny otwarcia odczytane ze znaczników HTML i danych Schema.org. Pozwalają zweryfikować fizyczną lokalizację firmy.',
  socialLinks:
    'Linki prowadzące do oficjalnych profili w mediach społecznościowych (LinkedIn, Facebook, X, GitHub itd.). Ułatwiają sprawdzenie aktywności marki, wielkości zespołu i powiązanych osób.',
  feeds:
    'Kanały RSS/Atom publikujące automatyczną listę aktualności lub wpisów. Wskazują, czy serwis regularnie aktualizuje treści i jaki system je generuje.',
  metaTags:
    'Ukryte znaczniki w nagłówku HTML (tytuł, opis, język, kanoniczny adres, OpenGraph/Twitter). Pokazują, jak strona przedstawia się w Google i mediach społecznościowych oraz czasem ujawniają użyty CMS (pole Generator).',
  schemaOrg:
    'Ustrukturyzowane dane JSON-LD (Schema.org) przygotowane specjalnie dla wyszukiwarek. Często zawierają oficjalną nazwę organizacji, powiązane profile, adresy i dane kontaktowe.',

  // Section 1B / PDF 02: Public Registries
  registriesSection:
    'Automatyczna weryfikacja wykrytych numerów NIP, REGON, KRS i VAT-EU w oficjalnych, bezkluczowych rejestrach państwowych i unijnych. Pozwala potwierdzić, czy firma istnieje, działa aktywnie i kto ją reprezentuje.',
  vatWhitelist:
    'Rejestr Ministerstwa Finansów (Biała Lista VAT). Pokazuje aktualny status podatnika („Czynny” oznacza aktywną firmę rozliczającą VAT), datę rejestracji, liczbę zgłoszonych rachunków bankowych i ewentualnych reprezentantów.',
  krsRegistry:
    'Oficjalny rejestr spółek prawa handlowego, stowarzyszeń i fundacji (Ministerstwo Sprawiedliwości). Zawiera formę prawną, kapitał zakładowy, główne PKD (branżę) oraz imienny skład zarządu i osób uprawnionych do reprezentacji.',
  viesRegistry:
    'System Komisji Europejskiej sprawdzający ważność numeru VAT-EU w transakcjach wewnątrzunijnych. Status „Aktywny” potwierdza, że podmiot jest zarejestrowany do rozliczeń z kontrahentami z UE.',

  // Section 2 / PDF 03: Public files, Wayback, Ecosystem
  publicFilesSection:
    'Standardowe pliki konfiguracyjne udostępniane publicznie w katalogu głównym domeny. Ujawniają strukturę serwisu, zasady dla robotów, procedury zgłaszania luk oraz powiązania reklamowe.',
  publicFileHints: {
    robots:
      'Instrukcje dla robotów wyszukiwarek — ujawnia ukryte lub wykluczone ścieżki (Disallow) oraz adres mapy witryny.',
    security:
      'Standard RFC 9116 z kontaktem do zespołu bezpieczeństwa (CSIRT/CERT) i kluczem PGP do zgłaszania podatności.',
    sitemap:
      'Mapa wszystkich indeksowanych podstron serwisu — pokazuje skalę witryny i daty ostatnich modyfikacji.',
    humans:
      'Nieformalny plik z informacją o twórcach, agencji lub zespole odpowiedzialnym za budowę strony.',
    ads: 'Lista autoryzowanych sprzedawców reklam (IAB) — ujawnia konta wydawcy w sieciach reklamowych (np. Google AdSense).',
    manifest:
      'Konfiguracja aplikacji webowej (PWA) zawierająca jej nazwę, ikony i sposób uruchamiania na urządzeniach mobilnych.',
  } as Record<string, string>,
  waybackSection:
    'Archiwum historycznych wersji witryny w Internet Archive. Data najstarszej migawki pozwala ocenić realny wiek serwisu, ciągłość działalności i dawne zmiany właściciela lub treści.',
  ecosystemSection:
    'Powiązania domeny z oficjalnymi aplikacjami mobilnymi, pocztowym logo marki (BIMI) oraz zewnętrznymi domenami ładowanymi podczas otwierania strony.',
  mobileAndBimi:
    'Pliki .well-known potwierdzają, które aplikacje iOS i Android należą oficjalnie do właściciela domeny. Rekord DNS BIMI definiuje zweryfikowane logo marki wyświetlane w skrzynkach odbiorczych.',
  thirdPartyDomains:
    'Zewnętrzne serwery (CDN, analityka, czaty, reklamy, mapy), z których strona pobiera skrypty lub zasoby. Pokazują dostawców technologicznych firmy oraz potencjalne punkty przekazywania danych użytkowników.',

  // Section 3 / PDF 04: HTTP, Security Headers, Tech, Cookies
  httpSection:
    'Analiza odpowiedzi serwera WWW na żądanie HTTP. Pokazuje, jakie oprogramowanie obsługuje witrynę, czy połączenie jest odpowiednio utwardzone nagłówkami bezpieczeństwa oraz jakie ciasteczka ustawia strona.',
  technologies:
    'Pasywnie rozpoznane systemy CMS, frameworki, serwery WWW, zapory WAF i sieci CDN. Informują, na jakiej platformie zbudowano serwis i jak nowoczesna jest jego architektura.',
  securityHeaders:
    'Nagłówki HTTP chroniące użytkowników w przeglądarce przed atakami (np. podmianą połączenia, clickjackingiem, wstrzyknięciem skryptów XSS). Większa liczba obecnych nagłówków oznacza wyższy poziom higieny bezpieczeństwa.',
  serverHeaders:
    'Surowe nagłówki identyfikacyjne zwracane przez serwer lub proxy (np. Server, X-Powered-By, Via). Czasem ujawniają dostawcę chmury, użyty język programowania lub warstwę cache.',
  redirectChain:
    'Kolejność automatycznych przekierowań (np. HTTP -> HTTPS lub domena bez www -> www). Pokazuje, czy ruch trafia docelowo na szyfrowany adres i czy domena przekierowuje na inną markę.',
  cookies:
    'Ciasteczka (Set-Cookie) ustawiane przy pierwszej wizycie. Flagi HttpOnly (ochrona przed odczytem przez JS), Secure (tylko HTTPS) i SameSite (ochrona przed CSRF) określają bezpieczeństwo sesji użytkownika.',

  // Section 4 / PDF 05: DNS, TLS, RDAP, Network
  infraSection:
    'Dane techniczne infrastruktury sieciowej: konfiguracja strefy DNS, certyfikat szyfrowania SSL/TLS, dane rejestracyjne domeny (RDAP/WHOIS) oraz operator hostingu (IP/ASN).',
  dnsSection:
    'Rekordy w systemie nazw domen (DNS) kierujące ruchem WWW i pocztą. Pozwalają ustalić adresy IP serwerów, dostawcę poczty oraz poziom zabezpieczeń anty-spoofingowych (SPF, DMARC, CAA).',
  dnsIpAndNs:
    'Rekordy A (IPv4) i AAAA (IPv6) wskazują fizyczne serwery strony, CNAME oznacza alias do innej domeny, a NS określa operatora utrzymującego strefę DNS.',
  dnsMx:
    'Rekordy MX wskazują serwery odbierające pocztę e-mail dla domeny (niższy priorytet = serwer główny). Ujawniają platformę pocztową firmy (np. Microsoft 365, Google Workspace, własny serwer).',
  dnsSpfDmarc:
    'SPF określa, które serwery mogą legalnie wysyłać e-maile w imieniu domeny. DMARC definiuje, co odbiorca ma zrobić z fałszywymi wiadomościami (none = tylko raportuj, quarantine = spam, reject = odrzuć).',
  dnsCaaTxt:
    'CAA ogranicza listę urzędów certyfikacji uprawnionych do wydania certyfikatu SSL dla domeny. Rekordy TXT zawierają m.in. tokeny weryfikacyjne zewnętrznych usług (chmury, CRM, marketingu).',
  tlsSection:
    'Certyfikat kryptograficzny zapewniający szyfrowanie HTTPS. Pokazuje, czy połączenie jest zaufane, ile dni pozostało do wygaśnięcia, kto wystawił certyfikat oraz jakie dodatkowe domeny (SAN) są nim objęte.',
  tlsSan:
    'Lista Subject Alternative Names (SAN) — wszystkie domeny i subdomeny zabezpieczone tym samym certyfikatem. Często ujawnia siostrzane serwisy, środowiska testowe lub inne marki tego samego właściciela.',
  rdapSection:
    'Nowoczesny następca protokołu WHOIS. Zwraca oficjalne dane rejestracyjne domeny: rejestratora, daty rejestracji i wygaśnięcia, statusy blokad transferu oraz obecność podpisu kryptograficznego DNSSEC.',
  networkSection:
    'Informacje o właścicielu adresu IP, na którym działa strona: numer sieci autonomicznej (ASN), operator hostingu/chmury, pula adresowa (CIDR) oraz nazwa odwrotna Reverse DNS (PTR).',

  // Section 5 / PDF 06: CT Subdomains
  ctSubdomainsSection:
    'Publiczne rejestry Certificate Transparency (crt.sh) zapisują każdy wystawiony certyfikat SSL/TLS. Lista subdomen pokazuje całą widoczną powierzchnię usług firmy (np. poczta, panele, API, sklepy, środowiska testowe) — również te niepodlinkowane ze strony głównej.',

  // Section 6A / PDF 07: Email Intel & Mail Security
  emailIntelSection:
    'Pasywna analiza adresów e-mail odkrytych na stronie oraz zaawansowanych zabezpieczeń poczty. Pomaga poznać strukturę adresacji firmowej, powiązane domeny, publiczne profile oraz odporność poczty na podszywanie się i podsłuch.',
  emailPattern:
    'Automatycznie wykryty schemat tworzenia firmowych skrzynek (np. imie.nazwisko@domena) oraz lista unikalnych adresów znalezionych w kodzie strony i podstron.',
  relatedEmailDomains:
    'Domeny pocztowe inne niż badana witryna, które pojawiły się w adresach kontaktowych. Mogą wskazywać na zewnętrzną obsługę prawną/IT, spółkę-matkę albo używanie darmowych skrzynek.',
  gravatar:
    'Publiczne profile z serwisu Gravatar dopasowane pasywnie po skrócie SHA-256 adresu e-mail. Jeśli pracownik używa Gravatara, może ujawnić nazwisko, stanowisko lub krótki opis.',
  openPgp:
    'Sprawdzenie, czy dla wykrytych adresów opublikowano klucze szyfrowania OpenPGP (przez firmowy standard WKD lub serwer keys.openpgp.org). Świadczy o możliwości bezpiecznej korespondencji szyfrowanej.',
  dkim:
    'DKIM to cyfrowy podpis kryptograficzny dodawany do wychodzących e-maili. Wykryte selektory (np. google, selector1) potwierdzają, że poczta jest podpisywana i wskazują konkretnego dostawcę wysyłki.',
  mtaSts:
    'Standard RFC 8461 wymuszający szyfrowane połączenie TLS między serwerami pocztowymi. Tryb „enforce” chroni korespondencję przed atakami downgrade (przechwyceniem nieszyfrowanego ruchu).',
  tlsRpt:
    'Standard RFC 8460 informujący inne serwery, na jaki adres wysyłać raporty o błędach szyfrowania TLS podczas dostarczania poczty do tej domeny.',

  // Section 6B / PDF 08: SaaS, Tracking IDs, SSO, llms.txt, Favicon
  saasSection:
    'Rozpoznawanie chmurowego zaplecza firmy (SaaS, marketing, logowanie SSO) bez wysyłania inwazyjnych zapytań — wyłącznie na podstawie rekordów DNS, kodu HTML oraz plików .well-known.',
  saasServices:
    'Narzędzia biznesowe i chmurowe wykryte po tokenach weryfikacyjnych DNS TXT oraz rekurencyjnie rozwiniętym łańcuchu SPF. Limit RFC 7208 to maksymalnie 10 zapytań DNS w SPF — przekroczenie może powodować odrzucanie e-maili firmy.',
  trackingIds:
    'Publiczne kody narzędzi analitycznych i reklamowych (Google Tag Manager, GA4, Google Ads, Meta Pixel, Clarity, Hotjar). Identyczne ID na innych witrynach pozwalają powiązać serwisy zarządzane przez ten sam podmiot lub agencję.',
  openidAndWellKnown:
    'Plik openid-configuration ujawnia system logowania korporacyjnego SSO (np. Microsoft Entra ID, Okta, Keycloak). Plik llms.txt zawiera instrukcje dla modeli AI, gpc.json obsługę prywatności GPC, a change-password standardowy link zmiany hasła.',
  faviconHash:
    'Kryptograficzny skrót SHA-256 oraz skrót MurmurHash3 (mmh3) ikony strony. Filtr „http.favicon.hash:…” pozwala wyszukać w bazach typu Shodan inne serwery i urządzenia używające dokładnie tej samej ikony (np. panele administracyjne lub klony strony).',

  // Section 6C / PDF 09: Public PDF Metadata
  documentMetaSection:
    'Metadane zaszyte wewnątrz publicznych plików PDF udostępnianych na stronie (np. regulaminów, raportów, cenników). Pola Autor, Creator i Producer często ujawniają używane oprogramowanie biurowe, system operacyjny, a czasem imię i nazwisko lub dział twórcy dokumentu.',

  // Section 6D / PDF 10: Reputation DNSBL & GLEIF LEI
  reputationSection:
    'Ocena reputacji technicznej adresu IP i domeny w międzynarodowych listach blokad (DNSBL) oraz sprawdzenie globalnego identyfikatora prawnego podmiotu (GLEIF LEI).',
  dnsbl:
    'Listy DNSBL (Spamhaus, SpamCop, Barracuda, SORBS, SURBL) rejestrują adresy IP i domeny powiązane ze spamem, phishingiem lub infekcjami. „Czysty” oznacza brak zgłoszeń, „Na liście” wymaga ostrożności, a „Pominięto” oznacza limit zapytań z publicznego resolvera DNS (nie jest to blokada).',
  gleifLei:
    '20-znakowy międzynarodowy identyfikator podmiotu prawnego (Legal Entity Identifier) z bazy GLEIF. Posiadają go przede wszystkim instytucje finansowe, spółki giełdowe i duże przedsiębiorstwa uczestniczące w transakcjach na rynkach kapitałowych.',

  // Section 5B: Active Subdomains & Potential Takeover
  activeSubdomainsSection:
    'Weryfikacja aktywności subdomen odkrytych w rejestrach Certificate Transparency. Pokazuje, które subdomeny faktycznie odpowiadają przez HTTP/HTTPS (wraz z tytułem strony, adresem IP i CNAME) oraz wykrywa porzucone rekordy CNAME wskazujące na nieprzypisane usługi chmurowe (potencjalny subdomain takeover).',

  // Section 6E: DPO / IOD & GDPR Privacy
  dpoPrivacySection:
    'Automatyczna analiza polityk prywatności, klauzul RODO i podstron kontaktowych w poszukiwaniu danych Inspektora Ochrony Danych (IOD / DPO) oraz Administratora Danych Osobowych. Ułatwia formalny kontakt w sprawach prywatności oraz weryfikację podmiotu odpowiedzialnego za dane.',

  // Section 6F: GitHub Organization & Repositories
  githubIntelSection:
    'Pasywne sprawdzenie powiązanych publicznych organizacji i repozytoriów Open-Source w serwisie GitHub (bez klucza API). Ujawnia używane języki programowania, publiczne projekty techniczne oraz potwierdzone powiązanie konta z badaną domeną.',

  // Visual OSINT Graph
  osintGraphSection:
    'Interaktywna mapa powiązań łącząca badaną domenę z odkrytymi subdomenami, infrastrukturą (IP/ASN/MX), wykrytymi usługami SaaS i kodami śledzącymi, podmiotami z rejestrów (VAT/KRS/IOD/GitHub) oraz kontaktami e-mail. Kliknij dowolny węzeł, aby zobaczyć jego szczegóły.',

  // Combined PDF: Scanner Contacts
  combinedContactsSection:
    'Połączony wykaz publicznych adresów e-mail, dopasowanych adresatów, stanowisk oraz statusów weryfikacji MX pobranych w Skanerze strony dla tej samej domeny — zintegrowany w jednym raporcie audytowym PDF.',

  // PDF 11: Scanned subpages
  scannedPagesSection:
    'Wykaz adresów podstron pobranych i przeanalizowanych przez crawler w trakcie tego badania. Kolumna „Nowe dane” pokazuje, ile nowych numerów telefonów lub identyfikatorów firmowych (NIP/REGON/KRS) wykryto na danej podstronie.',
} as const;
