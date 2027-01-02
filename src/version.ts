/**
 * Semantic Versioning convention for Adresownik:
 * - Start at 1.0.0
 * - Small update (bugfix, minor tweak): increment patch (after second dot), e.g. 1.0.0 -> 1.0.1
 * - Larger update (new feature / major UI change): increment minor (after first dot), e.g. 1.0.1 -> 1.1.0
 */
export interface VersionEntry {
  version: string;
  date: string;
  title: string;
  notes: string[];
}

export const APP_VERSION = '1.11.0';

export const APP_VERSION_HISTORY: VersionEntry[] = [
  {
    version: '1.11.0',
    date: '2027-01-02',
    title:
      'Ocena bezpieczeństwa (Scorecard A+–F + poprawki), higiena plików/sekretów, panel alertów (Watchlist), rozszerzony DNS, audyt linków/SEO oraz kopie JSON, tagi, notatki, Markdown i vCard',
    notes: [
      'Dodano moduł „Ocena bezpieczeństwa (Scorecard A+–F) i gotowe poprawki”: wylicza zbiorczą ocenę 0–100 w 5 filarach (TLS i HTTPS, Nagłówki i ciasteczka, Poczta i reputacja, Higiena plików i kodu, DNS i infrastruktura) oraz generuje gotowe do skopiowania fragmenty konfiguracyjne (Nginx, Apache .htaccess, DNS SPF/DMARC, Set-Cookie, CSP).',
      'Dodano moduł „Higiena plików wrażliwych i wycieków sekretów”: sprawdza przypadkowe wystawienie plików konfiguracyjnych (/.env, /.git/HEAD, /phpinfo.php, /.DS_Store, /server-status, /wp-config.php.bak, /backup.zip, /.htaccess), otwarte indeksy katalogów (Directory Listing) oraz pasywnie wykrywa wzorce kluczy/tokenów w HTML i pierwszych 6 plikach JS — z obowiązkowym maskowaniem wartości.',
      'Dodano widok „Alerty i wygasanie” (Watchlist) w panelu bocznym z licznikiem alertów: automatycznie monitoruje lokalną historię rekonesansów pod kątem wygasających certyfikatów SSL i domen RDAP (≤7/30/60 dni), wystawionych plików, wycieków sekretów, ryzyk Subdomain Takeover, DNSBL, rozbieżności DNS i zmian Diff — z filtrem tagów i przyciskiem szybkiego ponownego skanowania.',
      'Dodano moduł „Rozszerzony audyt DNS (propagacja DoH, SRV, DANE/TLSA, IPv6)”: porównuje rekordy A/AAAA/MX/NS w 3 niezależnych resolverach DoH (Cloudflare 1.1.1.1, Google 8.8.8.8, Quad9 9.9.9.9), wyszukuje rekordy usługowe SRV, sprawdza rekordy DANE/TLSA (HTTPS 443 i MX 25) oraz testuje osiągalność strony po HTTPS nad IPv6.',
      'Dodano moduł „Audyt linków (404), Mixed Content, TTFB i SEO”: mierzy TTFB i rozmiar HTML, wykrywa uszkodzone linki (4xx/5xx) i łańcuchy/pętle przekierowań, identyfikuje aktywny i pasywny Mixed Content (http:// na stronie https://) oraz podstawy SEO/dostępności (title, meta description, canonical, lang, viewport, H1, hreflang, obrazy bez alt) z oceną 0–100.',
      'Rozszerzono ergonomię i eksporty (29 modułów OSINT łącznie): pełny Eksport i Import kopii zapasowej przestrzeni roboczej (adresownik-backup-v1 JSON) w Historii, własne Tagi i Notatki audytora (zapisywane lokalnie i osadzane w raportach Markdown oraz PDF), eksport raportu OSINT do Markdown (.md) oraz eksport kontaktów ze Skanera do formatu książki adresowej vCard 3.0 (.vcf).',
    ],
  },
  {
    version: '1.10.3',
    date: '2027-01-01',
    title: 'Klauzula edukacyjna (wyłączenie odpowiedzialności), neutralny User-Agent i usunięcie danych autora',
    notes: [
      'Dodano w README.md, instrukcji obsługi PDF oraz oknie wersji wyraźną klauzulę informującą, że aplikacja służy wyłącznie do celów edukacyjnych, badawczych oraz sprawdzania własnych stron lub środowisk laboratoryjnych, z pełnym wyłączeniem odpowiedzialności twórcy za sposób wykorzystania narzędzia.',
      'Ukryto nazwę aplikacji w wychodzących zapytaniach HTTP — wszystkie moduły skanera i rekonesansu używają teraz neutralnego, standardowego nagłówka przeglądarki (z automatyczną migracją zapisanych wcześniej ustawień).',
      'Usunięto z aplikacji, dokumentów PDF, plików konfiguracyjnych i README wszelkie odnośniki do repozytorium GitHub oraz dane mogące identyfikować autora.',
    ],
  },
  {
    version: '1.10.2',
    date: '2027-01-01',
    title: 'Rozszerzona dokumentacja uruchomienia lokalnego i wymagań hostingu (README + instrukcja PDF)',
    notes: [
      'Dodano w README.md oraz w instrukcji obsługi PDF (Rozdział 07) szczegółowy poradnik krok po kroku, jak uruchomić Adresownika lokalnie na własnym komputerze (Windows, macOS, Linux) bez potrzeby posiadania hostingu.',
      'Dodano kompletną listę wymagań technicznych dla hostingu (Node.js 22 LTS / Docker, stały proces Express, ruch wychodzący HTTP/HTTPS/DNS/TLS, reverse proxy pod /api/*, RAM, czcionki PDF, weryfikacja /api/health oraz wyjaśnienie, dlaczego zwykły hosting PHP/FTP nie wystarczy).',
    ],
  },
  {
    version: '1.10.1',
    date: '2027-01-01',
    title: 'Poprawki niezawodności na hostingu: dynamiczne ścieżki API, keepalive i automatyczny fallback bez strumieniowania',
    notes: [
      'Zmieniono budowanie zasobów frontendu na ścieżki względne (./) oraz dynamiczne wyznaczanie ścieżki API na podstawie aktualnego adresu URL, dzięki czemu aplikacja działa bez przebudowywania zarówno w katalogu głównym (/), jak i w /adresownik/ czy dowolnym innym podkatalogu.',
      'Dodano automatyczny mechanizm podtrzymywania połączenia (keepalive co 8 s) dla strumieni NDJSON oraz automatyczne przełączanie (fallback) na klasyczne zapytania JSON (/api/extract i /api/recon), jeśli serwer proxy na hostingu (Nginx, LiteSpeed, Apache, Cloudflare) przerwie połączenie strumieniowe.',
      'Dodano endpoint diagnostyczny GET /api/health oraz czytelne komunikaty błędów wskazujące dokładny kod HTTP lub odpowiedź HTML w przypadku braku uruchomionego procesu Node.js (server.ts) na hostingu.',
    ],
  },
  {
    version: '1.10.0',
    date: '2027-01-01',
    title: '6 nowych modułów OSINT (25 łącznie): IBAN/BDO/e-commerce, komunikatory i zespół, audyt poczty i TLS, chmura/CMS/JS, metadane Office i EXIF/GPS, Reverse OSINT oraz porównywarka zmian (Diff)',
    notes: [
      'Dodano moduł „Rachunki bankowe (IBAN), BDO, e-commerce i zamówienia”: wykrywa polskie NRB i unijne IBAN z walidacją sumy kontrolnej MOD-97, rozpoznaniem banku i automatycznym porównaniem z Białą Listą VAT MF, wyodrębnia numery BDO, sąd rejestrowy, kapitał zakładowy, licencje regulacyjne (KNF/UOKiK/MRiT), bramki płatności (Przelewy24, PayU, BLIK, Stripe, Tpay i in.), kurierów (InPost, DPD, DHL, Orlen Paczka), linki BIP, zamówienia publiczne (e-Zamówienia, Baza Konkurencyjności, TED) oraz wzmianki o dotacjach UE.',
      'Dodano moduł „Komunikatory, rezerwacje, helpdesk i zespół”: wykrywa kanały WhatsApp, Telegram, Signal, Discord, Messenger, Teams, systemy rezerwacji/helpdesk/live-chat (Calendly, Cal.com, Booksy, ZnanyLekarz, Zendesk, Intercom, Freshdesk, LiveChat, Tawk.to, Crisp, Tidio), generuje linki Google Maps / OpenStreetMap dla wykrytych adresów fizycznych oraz buduje tabelę kluczowych osób (imię i nazwisko, rola, e-mail, telefon, LinkedIn).',
      'Dodano moduł „Audyt dostarczalności poczty (A+–F) i protokołów TLS”: przyznaje ocenę 0–100 (A+–F), zlicza zapytania DNS rekordu SPF względem limitu RFC 7208 (max 10), weryfikuje plik SVG z rekordu BIMI, sprawdza aktywne wersje TLS 1.0/1.1/1.2/1.3, siłę klucza, łańcuch certyfikatów, HTTP/2 ALPN, HTTP/3 (Alt-Svc) oraz status na liście HSTS Preload (hstspreload.org).',
      'Dodano moduł „Chmura, otwarte API, wtyczki CMS i biblioteki JS”: wykrywa publiczne zasoby AWS S3, Azure Blob, GCS, Firebase, Supabase, Cloudflare R2/Workers i DO Spaces, odpytuje endpointy /.well-known (nostr.json, atproto-did, Apple Pay), /graphql, /swagger.json, /openapi.json, /wp-json/ i mapy źródeł *.js.map, rozpoznaje motywy i wtyczki WordPress oraz wersje bibliotek JS (jQuery, Bootstrap, Lodash, Moment, Vue, React) z pasywnymi ostrzeżeniami o przestarzałych wydaniach.',
      'Dodano moduł „Metadane plików Office (DOCX/XLSX/PPTX) i zdjęć EXIF/GPS”: bez zewnętrznych zależności odczytuje autora, ostatniego edytora, nazwę firmy i program z publicznych dokumentów Office oraz wyodrębnia z publicznych zdjęć JPEG dane EXIF (model aparatu, oprogramowanie, datę wykonania) i ostrzega o pozostawionych współrzędnych GPS (z linkiem na mapę).',
      'Dodano moduł „Reverse OSINT i ewolucja historyczna” oraz „Porównywarkę zmian (Diff)”: prezentuje inne domeny ze wspólnego certyfikatu TLS (SAN), sąsiadów z tego samego IP (Reverse IP), historyczne migawki z Wayback Machine (zmiany tytułu, CMS, NIP i telefonów w czasie), automatyczne powiązania między domenami w lokalnej historii przeglądarki (wspólny IP, NIP, GTM/GA4/Pixel, hash Favicon) oraz zakładkę „Porównanie zmian” z automatyczną archiwizacją do 4 poprzednich skanów domeny. Wszystkie 6 modułów zostało w pełni uwzględnionych w Grafie OSINT, raporcie PDF oraz instrukcji PDF.',
    ],
  },
  {
    version: '1.9.0',
    date: '2027-01-01',
    title: 'Weryfikacja e-maili MX (bez wysyłki), eksport Excel (.xlsx), rozszerzony OSINT (HTTP/Takeover, IOD/RODO, GitHub), wspólny PDF i Graf OSINT',
    notes: [
      'Dodano bezwysyłkową weryfikację jakości znalezionych adresów e-mail w Skanerze (przycisk „Zweryfikuj e-maile (MX)”): sprawdza składnię, aktywne rekordy DNS MX (oraz Null MX / A/AAAA), tymczasowe domeny (disposable), darmową pocztę (webmail), adresy no-reply i skrzynki działowe, przyznając ocenę 0–100 z sortowalną kolumną „Jakość (MX)”.',
      'Dodano eksport kontaktów do natywnego skoroszytu Microsoft Excel (.xlsx) z czterema gotowymi arkuszami („Wszystkie kontakty”, „Osoby”, „Działy i ogólne”, „Podsumowanie”), automatycznym dopasowaniem szerokości kolumn i ochroną przed CSV/Formula Injection.',
      'Rozszerzono rekonesans OSINT do 19 modułów TAK/NIE: aktywne sprawdzenie subdomen z crt.sh (status HTTP/HTTPS, IP, CNAME, tytuł strony i wykrywanie ryzyka Subdomain Takeover dla 14 dostawców), automatyczne wykrywanie Inspektora Ochrony Danych (IOD/DPO) i polityki RODO oraz wyszukiwanie powiązanych organizacji i publicznych repozytoriów GitHub (bez klucza API).',
      'Dodano wspólny raport PDF (OSINT + znalezione kontakty e-mail ze Skanera wraz z weryfikacją MX) z przełącznikiem „Dołącz e-maile ze Skanera” dostępnym przy wynikach rekonesansu tej samej domeny.',
      'Dodano interaktywną wizualną mapę powiązań (Graf OSINT) w Rekonesansie domeny: prezentuje powiązania domeny głównej z subdomenami, infrastrukturą IP/ASN/MX/NS, narzędziami SaaS/Tracking, rejestrami/IOD/GitHub oraz kontaktami e-mail — z przybliżaniem, przesuwaniem, filtrowaniem kategorii, podglądem szczegółów węzła oraz eksportem do pliku SVG.',
    ],
  },
  {
    version: '1.8.1',
    date: '2027-01-01',
    title: 'Klikalne logo powrotu na stronę główną w górnym panelu',
    notes: [
      'Dodano w górnym pasku nawigacyjnym (na komputerach i urządzeniach mobilnych) klikalny przycisk z logo Adresownika, który z dowolnego widoku natychmiast przenosi użytkownika na stronę główną aplikacji i przewija widok do góry.',
    ],
  },
  {
    version: '1.8.0',
    date: '2027-01-01',
    title: 'Limit subdomen crt.sh (10–100), logo na stronie głównej i automatyczna historia w PDF',
    notes: [
      'Dodano wybór maksymalnej liczby dodatkowych subdomen z crt.sh w Skanerze e-maili: gotowe progi 10, 20, 50, 100 oraz pole do wpisania własnej liczby (od 1 do 100 subdomen).',
      'Umieszczono logo wektorowe aplikacji bezpośrednio w nagłówku strony głównej (Skanera strony i Rekonesansu domeny), poza panelem bocznym, ikoną favicon i dokumentami PDF.',
      'Rozszerzono instrukcję obsługi PDF o automatycznie synchronizowany rozdział „Historia zmian i nowości w kolejnych wersjach” oraz bieżący opis wszystkich funkcji aplikacji, zachowując przechowywanie historii wyłącznie lokalnie w przeglądarce i eksport wyników na dysk (CSV, JSON, PDF).',
    ],
  },
  {
    version: '1.7.0',
    date: '2027-01-01',
    title: 'Instrukcja obsługi w PDF, logo aplikacji, tryb noc/dzień i dymki (i) przy wszystkich opcjach',
    notes: [
      'Dodano pobieranie pełnej, wielorozdziałowej instrukcji obsługi aplikacji w formacie PDF (z górnego paska, panelu bocznego oraz okna wersji), opisującej wszystkie funkcje Skanera, 11 ustawień crawlera, 16 modułów rekonesansu OSINT i wdrożenie w podkatalogu /adresownik.',
      'Dodano dedykowane logo wektorowe aplikacji (w panelu bocznym, nagłówku mobilnym, ikonie przeglądarki favicon oraz nagłówku dokumentów PDF).',
      'Dodano przełącznik „Tryb nocny / Tryb dzienny” w górnym pasku z automatycznym zapamiętywaniem wyboru w przeglądarce i pełną paletą ciemną bez migotania przy ładowaniu.',
      'Dodano szczegółowe dymki informacyjne po kliknięciu w ikonę (i) przy każdej włączanej i wyłączanej opcji zarówno w Skanerze (podstrony, subdomeny crt.sh, pomijanie odwiedzonych, 11 ustawień crawlera), jak i w Rekonesansie (wszystkie 16 przełączników TAK/NIE, opcje podstron oraz weryfikacja rejestrów w trybie ręcznym).',
    ],
  },
  {
    version: '1.6.0',
    date: '2027-01-01',
    title: 'E-maile z subdomen crt.sh i wsparcie podkatalogu na hostingu',
    notes: [
      'Skaner e-maili dla domeny głównej automatycznie odpytuje Certificate Transparency (crt.sh / CertSpotter), wybiera aktywne subdomeny WWW i pobiera z nich adresy e-mail (wraz z ich podstronami kontaktowymi), wyraźnie oznaczając subdomenę źródłową w tabeli wyników.',
      'Dodano wsparcie publikacji aplikacji w podkatalogu na hostingu (np. /adresownik/) dzięki względnym ścieżkom zasobów i zapytań API oraz obsłudze zmiennej środowiskowej BASE_PATH po stronie serwera.',
    ],
  },
  {
    version: '1.5.1',
    date: '2026-12-31',
    title: 'Opisy znaczenia danych dla każdego punktu raportu i w eksporcie PDF',
    notes: [
      'Dodano przejrzyste opisy po polsku wyjaśniające co to za dane i co oznaczają przy każdej sekcji i podpunkcie raportu rekonesansu (dane firmowe, rejestry, pliki publiczne, HTTP, DNS, TLS, RDAP, IP/ASN, subdomeny CT, e-mail/DKIM/MTA-STS, SaaS/SPF/ID analityczne/Favicon, metadane PDF, DNSBL i GLEIF LEI).',
      'Te same spójne opisy zostały wbudowane bezpośrednio w generowany raport PDF w formie wyraźnych bloków objaśniających z zachowaniem składu bez pustych stron.',
    ],
  },
  {
    version: '1.5.0',
    date: '2026-12-31',
    title: 'Rozszerzony rekonesans OSINT bez kluczy (e-mail, SaaS, PDF, DNSBL, GLEIF)',
    notes: [
      'Dodano analizę wykrytych e-maili (wzorzec firmowy, powiązane domeny, profile Gravatar, klucze OpenPGP WKD / keys.openpgp.org) oraz rozszerzony audyt poczty: 16 selektorów DKIM, MTA-STS i TLS-RPT.',
      'Dodano rozpoznawanie narzędzi SaaS z rekurencyjnego SPF i DNS TXT, wykrywanie ID analitycznych (GTM, GA4, Ads, Meta Pixel, Clarity, Hotjar), OpenID Connect SSO, llms.txt, gpc.json oraz odcisk Favicon (SHA-256 i Shodan MurmurHash3).',
      'Dodano analizę metadanych publicznych dokumentów PDF (autor, program, daty), sprawdzanie list reputacyjnych DNSBL (IP i domena) oraz bezkluczowy rejestr GLEIF (LEI).',
      'Rozszerzono bezkluczowe rejestry PL/UE o wyszukiwanie w Białej Liście VAT także po numerze REGON, listę reprezentantów z MF, automatyczne sprawdzenie PL-NIP w EU VIES oraz szybkie skróty do oficjalnych wyszukiwarek CEIDG, GUS REGON i KRS.',
      'Wszystkie nowe moduły są sterowane przełącznikami TAK/NIE i w pełni uwzględniane w raporcie PDF.',
    ],
  },
  {
    version: '1.4.1',
    date: '2026-12-31',
    title: 'Poprawka składu raportu PDF i usunięcie pustych stron',
    notes: [
      'Usunięto przyczynę powstawania pustych stron w generowanym raporcie PDF (ręczne zarządzanie paginacją z pełnym pomiarem wysokości wierszy oraz bezpieczne rysowanie stopek bez wywoływania nowych stron).',
      'Odświeżono układ graficzny raportu PDF: dodano ramkę podglądu przeglądarki dla miniaturki strony, naprzemienne wiersze w tabelach klucz-wartość, kolorowe etykiety statusów (OBECNY/BRAK/AKTYWNY), 3-kolumnową siatkę subdomen CT oraz przejrzystą tabelę przeskanowanych stron.',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-31',
    title: 'Miniaturka strony głównej w raporcie i eksport pełnego raportu PDF',
    notes: [
      'Dodano automatyczne pobieranie miniaturki (zrzutu ekranu) strony głównej z podglądem powiększenia bezpośrednio w raporcie rekonesansu oraz osobnym przełącznikiem TAK/NIE w zakresie poszukiwań.',
      'Dodano eksport pełnego raportu rekonesansu do pliku PDF z pełną obsługą polskich znaków, osadzoną miniaturką strony głównej, metrykami podsumowującymi, danymi firmowymi, rejestrami, plikami publicznymi, nagłówkami HTTP, DNS, RDAP, IP/ASN, SSL/TLS, subdomenami CT oraz numeracją stron.',
    ],
  },
  {
    version: '1.3.1',
    date: '2026-12-31',
    title: 'Wykrywanie blokad Cloudflare/WAF i tryb „Wklej tekst / HTML” w rekonesansie',
    notes: [
      'Dodano automatyczne rozpoznawanie stron blokujących roboty (Cloudflare Managed Challenge, WAF, HTTP 403) — rekonesans nie marnuje zapytań na puste pętle i wyświetla jasny komunikat, zachowując przy tym pełne dane DNS, TLS, RDAP, IP/ASN oraz subdomeny CT.',
      'Dodano zakładkę „Wklej tekst / HTML” w panelu Rekonesansu domeny: umożliwia wklejenie treści skopiowanej z przeglądarki w celu wydobycia telefonów (w tym 123-123-123), NIP, REGON, KRS, VAT-EU oraz automatycznej weryfikacji w Białej Liście VAT MF, KRS i VIES (z automatycznym łączeniem z raportem tej samej domeny).',
      'Rozszerzono dopasowanie zapisu NIP o wariant z kropką po skrócie (np. „NIP. 5261040828”).',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-31',
    title: 'Crawler podstron do 1000 stron i wznawianie serii w rekonesansie',
    notes: [
      'Rozszerzono wykrywanie numerów telefonów o dowolne kombinacje z myślnikami (np. 123-123-123, 123 - 123 - 123, 22-123-45-67, 501-23-45-67, 48-123-123-123) z ochroną przed fałszywymi trafieniami.',
      'Przeszukiwanie rekonesansu działa teraz tym samym mechanizmem partii do 1000 podstron co skaner e-maili — z priorytetem dla podstron prawnych i kontaktowych, zapisem odwiedzonych adresów, przyciskiem „Skanuj kolejną serię” oraz zachowaniem wyników po zatrzymaniu.',
      'Dodano pełne 11 zabezpieczeń crawlera bezpośrednio w rekonesansie (robots.txt + Crawl-delay, Rate Limiter, Exponential Backoff 429/503, Circuit Breaker, Cookie Jar, przekierowania, normalizacja URL i limity czasu).',
    ],
  },
  {
    version: '1.2.3',
    date: '2026-12-31',
    title: 'Głębsze wykrywanie NIP, KRS i REGON na podstronach prawnych',
    notes: [
      'Rekonesans przeszukuje teraz do 8 podstron z czterech kategorii (polityka prywatności / RODO, regulamin / nota prawna, kontakt, o nas), a w razie braku NIP sprawdza także linki drugiego poziomu i najczęstsze ścieżki (/polityka-prywatnosci, /regulamin, /rodo, /kontakt, /o-nas, /dane-firmy).',
      'Poprawiono ekstrakcję tekstu z tabel i sąsiadujących znaczników HTML oraz dodano obsługę wariantów zapisu (np. „(NIP)”, „NIP/VAT”, „numer identyfikacji podatkowej”, myślniki typograficzne i JSON-LD taxID/vatID).',
      'Dodano rozwijaną listę sprawdzonych podstron prawnych i kontaktowych w raporcie oraz pełne przeszukiwanie podstron również przy samodzielnym module rejestrów firmowych.',
    ],
  },
  {
    version: '1.2.2',
    date: '2026-12-31',
    title: 'Ulepszone wykrywanie numerów telefonów w rekonesansie',
    notes: [
      'Rozszerzono wykrywanie numerów telefonów o samodzielne ciągi cyfr z myślnikami, spacjami, kropkami lub pisane ciągiem (np. 501234567, 501-234-567, 22-123-45-67, 48501234567, 0048 501 234 567, (22) 123-45-67).',
      'Dodano filtrowanie fałszywych trafień (numery kont IBAN/NRB, daty, adresy IP oraz wykryte NIP, REGON i KRS) oraz inteligentną deduplikację tych samych numerów w różnych formatach.',
    ],
  },
  {
    version: '1.2.1',
    date: '2026-12-31',
    title: 'Wybór zakresu rekonesansu przełącznikami TAK / NIE',
    notes: [
      'Dodano panel wyboru zakresu poszukiwań w zakładce Rekonesans domeny z przesuwanymi przełącznikami TAK / NIE dla każdego z 11 modułów (z przyciskami „Wszystkie TAK” i „Wszystkie NIE”).',
      'Wyłączone moduły są pomijane po stronie serwera oraz w pasku postępu, co przyspiesza skanowanie, a wybrane ustawienia zapisują się automatycznie w przeglądarce.',
    ],
  },
  {
    version: '1.2.0',
    date: '2026-12-31',
    title: 'Rozbudowany rekonesans OSINT z paskiem postępu na żywo',
    notes: [
      'Dodano strumieniowy pasek postępu rekonesansu (10 etapów na żywo z listą ukończonych kroków i przyciskiem zatrzymania).',
      'RDAP / WHOIS domeny (rejestrator, abonent, daty rejestracji i wygaśnięcia, DNSSEC, statusy) oraz analiza sieci IP / ASN / Reverse DNS (PTR).',
      'Pasywne odkrywanie subdomen z Certificate Transparency (crt.sh) z filtrowaniem i kopiowaniem listy.',
      'Automatyczna weryfikacja wykrytych NIP / KRS / VAT-EU w rejestrach publicznych: Biała Lista VAT MF, otwarte API KRS (zarząd, PKD, kapitał) oraz EU VIES.',
      'Historia witryny z Wayback Machine (Internet Archive), wykrywanie powiązanych aplikacji mobilnych iOS/Android (.well-known), lista zewnętrznych domen trzecich i rekord DNS BIMI.',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-31',
    title: 'Moduł pasywnego rekonesansu domeny',
    notes: [
      'Dodano osobną zakładkę „Rekonesans domeny” z pełnym raportem pasywnym oraz eksportem do JSON.',
      'Dane firmowe i metadane: numery telefonów, adresy, godziny otwarcia, NIP, REGON, KRS, VAT-EU, profile społecznościowe, RSS/Atom, OpenGraph/Twitter oraz Schema.org JSON-LD.',
      'Standardowe pliki publiczne: sprawdzanie i podgląd treści robots.txt, security.txt, sitemap.xml (z listą adresów), humans.txt, ads.txt oraz manifest.json.',
      'Nagłówki HTTP i stos technologiczny: audyt nagłówków bezpieczeństwa (HSTS, CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy), pasywne wykrywanie CMS/frameworków/CDN/analityki oraz flagi ciasteczek Set-Cookie.',
      'DNS i SSL/TLS: rekordy A, AAAA, CNAME, MX (z rozpoznaniem dostawcy poczty), NS, TXT, SPF, DMARC, CAA oraz pełny podgląd certyfikatu TLS i listy domen SAN.',
    ],
  },
  {
    version: '1.0.2',
    date: '2026-12-31',
    title: 'Podgląd zawartości robots.txt i security.txt',
    notes: [
      'Dodano przyciski podglądu plików robots.txt oraz security.txt (zarówno w pasku formularza URL, jak i przy diagnostyce wyników) z możliwością skopiowania i odświeżenia zawartości.',
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-31',
    title: 'Przywrócenie naturalnego przewijania strony',
    notes: [
      'Usunięto blokowanie górnej części strony oraz wewnętrzne przewijanie samej tabeli wyników i panelu ustawień — cała strona przewija się teraz swobodnie.',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-31',
    title: 'Pierwsze wydanie produkcyjne',
    notes: [
      'Ekstrakcja adresów e-mail oraz dopasowanie nazw adresatów i stanowisk (HTML, mailto:, dane strukturalne, Cloudflare, tryb wklejania treści).',
      'Skanowanie partiami do 1000 podstron z paskiem postępu na żywo i przyrostowym pomijaniem już odwiedzonych adresów.',
      '11 przełączalnych ustawień crawlera (robots.txt, Rate Limiter, Backoff 429/503, Circuit Breaker, User-Agent, kompresja, Cookie Jar, przekierowania, normalizacja URL, timeouty, API/security.txt) z opisami w dymkach.',
      'Niezależne sortowanie wyników po każdej kolumnie, edycja nazw w tabeli oraz eksport do plików CSV i JSON.',
    ],
  },
];
