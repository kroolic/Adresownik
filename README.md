# Adresownik

**Adresownik** to otwarte narzędzie (open-source) do automatycznego wyszukiwania publicznych adresów e-mail wraz z dopasowaniem nazw adresatów oraz do przeprowadzania **pasywnego rekonesansu OSINT domen internetowych** — całkowicie **bez płatnych kluczy API** i z możliwością wygenerowania kompletnego raportu **PDF** z opisem znaczenia każdej wykrytej informacji.

> **Wersja:** `1.11.0` · **Stack:** React 19, TypeScript, Vite, Tailwind CSS, Node.js, Express, PDFKit, write-excel-file (`.xlsx`)

---

## ⚠️ Ważna informacja prawna — wyłącznie cele edukacyjne i własne zasoby (Disclaimer)

**Niniejsza aplikacja została stworzona wyłącznie w celach edukacyjnych, badawczych, szkoleniowych oraz do testowania i audytowania własnych stron internetowych, własnej infrastruktury lub odizolowanych środowisk laboratoryjnych** (ewentualnie systemów, wobec których użytkownik posiada uprzednią, wyraźną i pisemną zgodę ich właściciela).

- **Wyłączenie odpowiedzialności twórcy:** Twórca oprogramowania nie zachęca, nie autoryzuje ani nie wspiera skanowania cudzych witryn bez zgody oraz **nie ponosi żadnej odpowiedzialności prawnej, karnej, administracyjnej ani cywilnej** za sposób wykorzystania tej aplikacji przez osoby trzecie ani za jakiekolwiek szkody, blokady lub roszczenia wynikające z jej użycia.
- **Wyłączna odpowiedzialność użytkownika:** Pełną odpowiedzialność za zgodność podejmowanych działań z obowiązującym prawem (w tym RODO/GDPR, przepisami o ochronie systemów informatycznych, prawem telekomunikacyjnym oraz regulaminami witryn) ponosi wyłącznie użytkownik końcowy.
- **Brak gwarancji („AS IS”):** Oprogramowanie jest udostępniane w stanie „tak jak jest”, bez jakichkolwiek gwarancji co do dokładności, kompletności lub przydatności do określonego celu.

---

## Najważniejsze możliwości

### 1. Skaner adresów e-mail i adresatów
- **Automatyczna ekstrakcja e-maili** ze stron WWW: zwykły tekst HTML, linki `mailto:`, dane strukturalne JSON-LD (Schema.org), zapisy zamaskowane (`[at]`, `(at)`, `[małpa]`, `[dot]`, `[kropka]`) oraz dekodowanie ochrony Cloudflare (`data-cfemail` / `/cdn-cgi/l/email-protection`).
- **Inteligentne dopasowanie adresatów**: rozpoznawanie imion, nazwisk, stanowisk oraz automatyczna klasyfikacja na **Osoby** i **Działy / Firmę**.
- **Weryfikacja jakości znalezionych e-maili (bez wysyłki)**: sprawdzanie składni, aktywnych rekordów DNS `MX` (oraz Null MX i rezerwowych `A`/`AAAA`), wykrywanie domen tymczasowych (`disposable`), darmowej poczty (`webmail`), adresów automatycznych (`no-reply`) i skrzynek działowych (`role-based`) z punktacją `0–100` oraz sortowalną kolumną **Jakość (MX)** — bez wysyłania żadnych wiadomości.
- **Pobieranie e-maili z subdomen `crt.sh` (limit `10 / 20 / 50 / 100` lub własna liczba)**: podczas skanowania domeny głównej aplikacja automatycznie odpytuje logi Certificate Transparency (`crt.sh` / CertSpotter), odfiltrowuje adresy techniczne (np. `smtp`, `ns`, `cdn`), sprawdza wybraną liczbę (od `1` do `100`) aktywnych subdomen WWW oraz ich główne podstrony kontaktowe i przypisuje znalezione kontakty do konkretnej subdomeny źródłowej.
- **Przyrostowe skanowanie partiami (do 1000 podstron)**: pasek postępu na żywo, zapamiętywanie już odwiedzonych adresów dla danej domeny, przycisk **„Skanuj kolejne”** oraz możliwość zatrzymania w dowolnym momencie z zachowaniem wyników.
- **Podgląd `robots.txt` i `security.txt`**: szybkie otwieranie i kopiowanie zawartości plików kontrolnych domeny bezpośrednio z formularza skanera.
- **Tryb „Wklej tekst / HTML”**: ręczna analiza skopiowanej treści dla stron wymagających logowania lub chronionych przez WAF/Cloudflare.
- **11 konfigurowalnych zabezpieczeń crawlera**: respektowanie `robots.txt` i `Crawl-delay`, Rate Limiter, Exponential Backoff dla `429`/`503`, Circuit Breaker, własny User-Agent, kompresja HTTP, Cookie Jar sesji, kontrola przekierowań, normalizacja URL (usuwanie `utm_*`), limity czasu oraz wykrywanie publicznych endpointów API / `security.txt`.
- **Edycja i eksport (Excel `.xlsx`, vCard `.vcf`, CSV, JSON)**: edycja nazw/stanowisk w tabeli, niezależne sortowanie po każdej kolumnie, wyszukiwanie i filtrowanie, lokalna historia w przeglądarce oraz eksport na dysk do wieloarkuszowego **Excela (`.xlsx` — 4 arkusze)**, książki adresowej **vCard 3.0 (`.vcf` — Outlook, Apple Contacts, Thunderbird, telefon)**, **CSV** (UTF-8 BOM) i **JSON**.

### 2. Rekonesans domeny (29 modułów OSINT bez kluczy API), Scorecard, Watchlist, Graf powiązań i Porównywarka zmian (Diff)
Każdy z **29 modułów** można niezależnie włączać/wyłączać przełącznikami **TAK / NIE**, a wyniki prezentowane są z **czytelnym opisem po polsku** (co to za dane i co oznaczają w praktyce):

| Obszar | Zakres analizowanych danych |
| --- | --- |
| **Ocena bezpieczeństwa (Scorecard A+–F) i gotowe poprawki** | Zbiorcza ocena `0–100` (`A+`–`F`) w 5 filarach (TLS/HTTPS, Nagłówki/ciasteczka, Poczta/reputacja, Higiena plików/kodu, DNS/infrastruktura), lista priorytetowych braków oraz gotowe do skopiowania fragmenty konfiguracyjne (Nginx, Apache `.htaccess`, DNS SPF/DMARC, `Set-Cookie`, CSP) |
| **Higiena plików wrażliwych i wycieków sekretów** | Bezpieczne sprawdzenie przypadkowego wystawienia plików (`/.env`, `/.git/HEAD`, `/phpinfo.php`, `/.DS_Store`, `/server-status`, `/wp-config.php.bak`, `/backup.zip`, `/.htaccess`), otwartych indeksów katalogów (*Directory Listing*) oraz pasywne wykrywanie wzorców kluczy/tokenów w HTML i pierwszych 6 plikach JS — z obowiązkowym maskowaniem wartości |
| **Rozszerzony audyt DNS (DoH, SRV, DANE/TLSA, IPv6)** | Porównanie propagacji rekordów `A`/`AAAA`/`MX`/`NS` w 3 niezależnych resolverach DoH (`1.1.1.1`, `8.8.8.8`, `9.9.9.9`), wykrywanie usług `SRV`, sprawdzenie rekordów `DANE/TLSA` (`_443._tcp` i `_25._tcp` dla głównego MX) oraz test osiągalności HTTPS po IPv6 |
| **Audyt linków (404), Mixed Content, TTFB i SEO** | Pomiar TTFB i rozmiaru HTML, wykrywanie uszkodzonych linków (`4xx`/`5xx`) oraz łańcuchów/pętli przekierowań, aktywny i pasywny *Mixed Content* (`http://` na `https://`) oraz podstawy SEO/dostępności (`title`, `meta description`, `canonical`, `lang`, `viewport`, `H1`, `hreflang`, obrazy bez `alt`) z oceną `0–100` |
| **Miniaturka strony** | Zrzut ekranu strony głównej (lub fallback `og:image`) z podglądem powiększenia i osadzeniem w PDF |
| **Dane firmowe i metadane** | Telefony (wszystkie formaty PL/UE), adresy (z linkami Google Maps / OpenStreetMap), godziny otwarcia, NIP, REGON, KRS, VAT-EU, profile social media, kanały RSS/Atom, OpenGraph/Twitter, Schema.org JSON-LD |
| **Rejestry publiczne PL/UE** | Biała Lista VAT MF (wyszukiwanie po NIP i REGON, reprezentanci, rachunki), otwarte API KRS (zarząd, PKD, kapitał), EU VIES + skróty do wyszukiwarek CEIDG, GUS REGON i KRS |
| **Rachunki bankowe (IBAN), BDO, e-commerce i zamówienia** | Polskie NRB i unijne IBAN z walidacją sumy MOD-97, rozpoznaniem banku i porównaniem z Białą Listą VAT MF; numery BDO, sąd rejestrowy, kapitał zakładowy, licencje regulacyjne (KNF/UOKiK/MRiT); bramki płatności (Przelewy24, PayU, BLIK, Stripe, Tpay i in.) oraz kurierzy (InPost, DPD, DHL, Orlen Paczka); BIP, przetargi (`e-Zamówienia`, `Baza Konkurencyjności`, `TED`) i dotacje UE |
| **Komunikatory, obsługa i zespół** | WhatsApp, Telegram, Signal, Discord, Messenger, Teams; systemy rezerwacji/helpdesk/live-chat (Calendly, Cal.com, Booksy, ZnanyLekarz, Zendesk, Intercom, Freshdesk, LiveChat, Tawk.to, Crisp, Tidio); strukturalna tabela kluczowych osób i zarządu (rola, e-mail, telefon, LinkedIn) |
| **Pliki publiczne** | `robots.txt`, `security.txt`, `sitemap.xml`, `humans.txt`, `ads.txt`, `manifest.json` |
| **Historia i ekosystem** | Wayback Machine (Internet Archive), aplikacje mobilne iOS/Android (`.well-known`), rekord BIMI, lista domen trzecich |
| **HTTP i technologia** | Łańcuch przekierowań, nagłówki serwera, audyt nagłówków bezpieczeństwa (HSTS, CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy), wykrywanie CMS/frameworków/CDN/analityki, analiza flag `Set-Cookie` |
| **Chmura, otwarte API, wtyczki CMS i biblioteki JS** | Publiczne zasoby AWS S3, Azure Blob, GCS, Firebase, Supabase, Cloudflare R2/Workers, DO Spaces; endpointy `/.well-known` (`nostr.json`, `atproto-did`, Apple Pay), `/graphql`, `/swagger.json`, `/openapi.json`, `/wp-json/`, `*.js.map`; motywy i wtyczki WordPress + wersje bibliotek JS (jQuery, Bootstrap, Lodash, Moment, Vue, React) z pasywnymi ostrzeżeniami o przestarzałych wydaniach |
| **DNS i SSL/TLS** | Rekordy A, AAAA, CNAME, MX (z rozpoznaniem dostawcy poczty), NS, TXT, SPF, DMARC, CAA; pełny certyfikat TLS i lista domen SAN |
| **Audyt dostarczalności poczty (A+–F) i protokołów TLS** | Ocena poczty `0–100` (`A+`–`F`), zliczanie zapytań DNS rekordu SPF względem limitu RFC 7208 (max 10), weryfikacja SVG BIMI, polskie rekomendacje; aktywne sprawdzanie TLS 1.0/1.1/1.2/1.3, klucza, łańcucha, HTTP/2 ALPN, HTTP/3 (`Alt-Svc`) oraz statusu HSTS Preload (`hstspreload.org`) |
| **RDAP / WHOIS i Sieć** | Rejestrator, abonent, daty rejestracji/wygaśnięcia, DNSSEC, statusy; IP, Reverse DNS (PTR), ASN, BGP, CIDR, kraj |
| **Subdomeny CT i aktywny skan HTTP** | Pasywne odkrywanie subdomen z `crt.sh` / CertSpotter oraz aktywne sprawdzanie żywych subdomen (kod HTTP, IP, CNAME, tytuł strony) z wykrywaniem ryzyka **Subdomain Takeover** dla 14 dostawców chmurowych |
| **Inspektor Ochrony Danych (IOD / RODO)** | Automatyczne wykrywanie danych IOD/DPO (imiona, e-maile `iod@`/`rodo@`/`dpo@`, telefony), wzmianek o Administratorze Danych Osobowych (ADO), linków do polityk prywatności i fragmentów klauzul |
| **GitHub — organizacje i repozytoria** | Bezkluczowe wyszukiwanie powiązanych organizacji/użytkowników GitHub, statystyk konta, głównych języków kodu oraz top publicznych repozytoriów |
| **Analityka e-mail i poczty** | Wzorzec firmowych e-maili, powiązane domeny, profile Gravatar, klucze OpenPGP (WKD / `keys.openpgp.org`), 16 selektorów DKIM, MTA-STS, TLS-RPT |
| **SaaS, analityka i odciski** | Rozpoznawanie usług SaaS z rekurencyjnego SPF i DNS TXT, wykrywanie ID śledzących (GTM, GA4, Ads, Meta Pixel, Clarity, Hotjar), OpenID Connect SSO, `llms.txt`, `gpc.json`, hash Favicon (SHA-256 i MurmurHash3) |
| **Metadane PDF, Office (DOCX/XLSX/PPTX) i zdjęć EXIF/GPS** | Analiza publicznych dokumentów PDF i Office (autor, ostatni edytor, firma, program, daty) oraz zdjęć JPEG pod kątem osadzonych metadanych EXIF (aparat, oprogramowanie, data) i współrzędnych GPS (z linkiem na mapę) |
| **Reputacja i GLEIF** | Sprawdzanie list reputacyjnych DNSBL (IP i domena) oraz bezkluczowy rejestr podmiotów prawnych GLEIF (LEI) |
| **Reverse OSINT i ewolucja historyczna** | Inne domeny ze wspólnego certyfikatu TLS (SAN), sąsiednie domeny na tym samym IP (Reverse IP), historyczne migawki z Wayback Machine (zmiany tytułu, CMS, NIP, telefonów w czasie) oraz automatyczne powiązania między domenami z lokalnej historii (wspólny IP, NIP, GTM/GA4/Pixel, Favicon `mmh3`) |
| **Porównywarka zmian (Diff)** | Automatyczna archiwizacja do 4 poprzednich migawek każdej domeny i interaktywne porównanie dowolnych dwóch skanów (dodane/usunięte subdomeny, zmiany IP/ASN/DNS/SSL, oceny poczty, nagłówków, wtyczek CMS, zarządu KRS, rachunków IBAN i telefonów) |
| **Wizualna mapa powiązań (Graf OSINT)** | Interaktywny graf wektorowy (zoom, przesuwanie, filtrowanie kategorii, inspektor szczegółów, eksport **SVG**) łączący domenę z subdomenami, domenami SAN/RevIP, IP/ASN/MX/SRV/chmurą, alertami plików, SaaS, rejestrami/IBAN/IOD/GitHub, e-mailami i komunikatorami |
| **Wspólny raport PDF, Markdown (`.md`) i JSON** | Pełny raport **PDF** (z polskimi znakami, logo, miniaturką, tagami/notatkami audytora i wszystkimi 29 modułami OSINT) z opcją dołączenia kontaktów e-mail ze Skanera, eksport do **Markdown (`.md`)** (Obsidian, Notion, Wiki) oraz surowy **JSON** |

### 3. Alerty i wygasanie (Watchlist), kopia zapasowa JSON, tagi/notatki i instrukcja PDF
- **Panel „Alerty i wygasanie” (Watchlist)**: monitoruje lokalną historię zbadanych domen pod kątem wygasających certyfikatów SSL i domen RDAP (`≤7 / 30 / 60 dni`), wystawionych plików wrażliwych, wycieków sekretów, ryzyk Subdomain Takeover, DNSBL, rozbieżności DNS i zmian Diff — z licznikiem alertów w panelu bocznym, filtrem tagów i przyciskiem ponownego skanowania.
- **Kopia zapasowa przestrzeni roboczej (JSON)**: w zakładce „Historia skanowań” jednym kliknięciem wyeksportujesz lub przywrócisz pełną kopię (`adresownik-backup-v1`) zawierającą historię skanów, raporty OSINT z migawkami Diff, tagi, notatki oraz ustawienia.
- **Tagi i notatki audytora**: każdą domenę w rekonesansie można oznaczyć własnymi tagami (np. `Własna`, `Lab`, `Do poprawy`, `Monitoring`) i opisać notatką, która automatycznie trafia do eksportu **Markdown (`.md`)** i raportu **PDF**.
- **Pełna instrukcja obsługi w PDF**: pobierana jednym kliknięciem z górnego paska, panelu bocznego oraz okna wersji — zawiera szczegółowy opis wszystkich funkcji Skanera, 11 ustawień crawlera, **29 modułów OSINT**, panelu Watchlist, kopii JSON, tagów/notatek, Markdown/vCard oraz automatycznie synchronizowaną historię zmian.
- **Ergonomia i prywatność**: klikalne logo powrotu na stronę główną, przełącznik **Tryb nocny / Tryb dzienny**, dymki `(i)` przy każdej opcji oraz zapis historii wyłącznie lokalnie w przeglądarce (`localStorage`) z pełnym eksportem na dysk (**Excel `.xlsx`**, **vCard `.vcf`**, **CSV**, **Markdown `.md`**, **SVG**, **JSON**, **PDF**).

---

## Jak uruchomić Adresownika lokalnie (na własnym komputerze)

To najprostszy, darmowy i najbardziej prywatny sposób korzystania z aplikacji — **nie potrzebujesz żadnego hostingu ani serwera**. Wszystko działa bezpośrednio na Twoim komputerze (Windows, macOS lub Linux), a panel otwierasz w zwykłej przeglądarce.

### Krok 1 — Zainstaluj Node.js
1. Pobierz i zainstaluj **Node.js 22 LTS** (minimum **Node.js 20+**) ze strony: https://nodejs.org
2. Podczas instalacji (szczególnie na Windows) pozostaw domyślne opcje, aby polecenia `node` i `npm` zostały dodane do systemu.
3. Aby sprawdzić poprawność instalacji, otwórz terminal (Wiersz polecenia / PowerShell / Terminal) i wpisz:
   ```bash
   node -v
   npm -v
   ```

### Krok 2 — Przygotuj katalog z kodem projektu
- Pobierz kod źródłowy projektu (np. klonując repozytorium lub rozpakowując archiwum ZIP) i przejdź w terminalu do folderu projektu:
  ```bash
  cd adresownik
  ```

### Krok 3 — Zainstaluj zależności i uruchom aplikację
```bash
# 1. Instalacja bibliotek (wystarczy wykonać raz, lub ponownie po aktualizacji kodu)
npm install

# 2. Uruchomienie aplikacji (jednocześnie interfejs WWW i serwer analizy)
npm run dev
```

### Krok 4 — Otwórz w przeglądarce
Wejdź pod adres: **http://localhost:3000**

- **Zatrzymanie aplikacji:** naciśnij `Ctrl + C` w oknie terminala.
- **Kolejne uruchomienia:** wystarczy wejść do folderu projektu i wpisać `npm run dev` (bez ponownego `npm install`).
- **Zajęty port 3000:** możesz uruchomić na innym porcie, np. `PORT=3005 npm run dev` (Linux/macOS) lub w PowerShell: `$env:PORT=3005; npm run dev`.
- **Tryb produkcyjny lokalnie:**
  ```bash
  npm run build
  NODE_ENV=production npm start
  ```
  *(Polecenie `npm start` uruchamia `node server.ts` natywnie na **Node.js 22.6+**. Na starszym Node.js 20 użyj `NODE_ENV=production npx tsx server.ts`.)*

---

## Wdrożenie na serwerze — jakie warunki musi spełniać hosting?

Jeśli zamiast uruchamiania lokalnego chcesz udostępnić Adresownika w Internecie na własnym hostingu, serwer **musi spełniać poniższe wymagania techniczne**:

| Warunek | Wymaganie | Dlaczego to jest konieczne? |
| --- | --- | --- |
| **Środowisko Node.js lub Docker** | **Node.js 22 LTS** (zalecane) lub **Node.js 20+** (z `tsx`), albo uruchamianie kontenera **Docker** (`Dockerfile` w repozytorium) | Aplikacja posiada pełny backend Express (`server.ts`). Sam frontend z folderu `dist/` nie potrafi wykonywać zapytań DNS/TLS/RDAP ani pobierać obcych stron z powodu ograniczeń CORS przeglądarki. |
| **Utrzymywanie procesu w tle** | Możliwość uruchomienia stałego procesu serwera HTTP (`node server.ts` / PM2 / systemd / Passenger / kontener PaaS) | Backend nasłuchuje na porcie ze zmiennej `PORT` (domyślnie `3000`) i obsługuje wszystkie żądania `/api/*` oraz generowanie plików PDF. |
| **Ruch sieciowy wychodzący** | Otwarte połączenia wychodzące **HTTP/HTTPS (80, 443)**, zapytania **DNS (53)** oraz połączenia **TLS** do publicznych hostów | Skaner i 29 modułów OSINT odpytują badane strony WWW, serwery DNS/MX/DoH, certyfikaty SSL/TLS, RDAP/WHOIS oraz publiczne API (VAT MF, KRS, VIES, `crt.sh`, Wayback, GitHub, GLEIF). |
| **Reverse Proxy pod `/api/*`** | Przekierowanie żądań WWW i `/api/*` (lub `/adresownik/api/*`) z serwera brzegowego (Nginx / Apache / LiteSpeed / proxy PaaS) do procesu Node.js | Bez przekierowania zapytań `/api/*` serwer WWW zwróci stronę HTML (`index.html` lub błąd 404) zamiast odpowiedzi JSON z backendu. |
| **Obsługa długich zapytań / strumieni** | Timeout proxy zalecany **300–360 s** oraz wyłączenie buforowania (`proxy_buffering off;`) dla paska postępu na żywo | Skanowanie wielu podstron i 29 modułów OSINT trwa od kilku sekund do kilku minut. Od v1.10.1 serwer wysyła sygnał *keepalive* co 8 s i posiada automatyczny fallback bez strumieniowania, ale bardzo krótkie limity (np. 15–30 s) mogą przerywać ciężkie skany. |
| **Pamięć RAM i dysk** | Min. **512 MB RAM** (zalecane **1 GB RAM**) i ok. 300–400 MB miejsca na zależności `node_modules` | Analiza do 1000 podstron, parsowanie dokumentów PDF/Office/EXIF oraz składanie wielostronicowych raportów PDF w pamięci. |
| **Czcionki TrueType (Linux/Docker)** | Pakiety `fonts-liberation` lub `fonts-dejavu-core` (zainstalowane automatycznie w gotowym `Dockerfile`) | Zapewniają poprawne renderowanie wszystkich polskich znaków (`ąęćłńóśźż`) w generowanych raportach PDF i instrukcji PDF. |

> **Ważne — dlaczego zwykły hosting WWW (PHP / FTP) NIE zadziała?**
> Klasyczne pakiety hostingu współdzielonego (wyłącznie PHP, HTML, MySQL i dostęp FTP, bez możliwości uruchomienia procesu Node.js) **nie uruchomią backendu `server.ts`**. Wgranie przez FTP wyłącznie zawartości folderu `dist/` wyświetli interfejs strony, ale każda próba skanowania zakończy się komunikatem o braku połączenia z API lub zwróceniu strony HTML zamiast API.

### Jakie rodzaje hostingu nadają się do Adresownika?
1. **Platformy chmurowe (PaaS) z obsługą Docker / Node.js** — np. **Render.com** (w repozytorium znajdują się gotowe pliki `Dockerfile` oraz `render.yaml`, wystarczy utworzyć *Web Service* podpięty pod repozytorium GitHub), **Railway**, **Fly.io**, **Koyeb**, **Coolify**.
2. **Serwer VPS (Linux)** — np. Ubuntu/Debian z zainstalowanym **Node.js 22**, menedżerem procesów **PM2** (lub `systemd`) i serwerem **Nginx / Caddy** jako reverse proxy, albo wdrożenie 1 poleceniem przez **Docker**.
3. **Hosting współdzielony z obsługą aplikacji Node.js** — tylko pakiety, które w panelu (np. cPanel *Setup Node.js App*, DirectAdmin / Phusion Passenger, MyDevil) pozwalają uruchomić aplikację Node.js 20+/22 z własnym plikiem startowym oraz zezwalają na wychodzące połączenia HTTP/HTTPS i DNS.

### Weryfikacja działania po wdrożeniu
Po uruchomieniu serwera otwórz w przeglądarce adres diagnostyczny:
- dla domeny głównej: `https://twojadomena.pl/api/health`
- dla podkatalogu `/adresownik`: `https://twojadomena.pl/adresownik/api/health`

Poprawnie uruchomiony backend zwróci odpowiedź JSON w formacie:
```json
{"ok":true,"service":"adresownik-api","version":"1.11.0","basePath":"/adresownik"}
```

---

## Zmienne środowiskowe (`.env`)

Skopiuj `.env.example` do `.env` i dostosuj według potrzeb:

| Zmienna | Domyślnie | Opis |
| --- | --- | --- |
| `PORT` | `3000` | Port, na którym nasłuchuje serwer Express |
| `NODE_ENV` | `development` | Ustaw `production` na serwerze produkcyjnym |
| `BASE_PATH` | `/adresownik` | Ścieżka podkatalogu na hostingu (domyślnie `/adresownik`; ustaw `/` dla domeny głównej) |

---

## Przykłady wdrożenia (Docker, VPS / Nginx, podkatalog `/adresownik`)

### Opcja A — Docker (zalecana na VPS i Render.com)
Repozytorium zawiera gotowy `Dockerfile` (oparty na `node:22-slim`, z doinstalowanymi czcionkami `fonts-liberation` i `fonts-dejavu-core` dla polskich znaków w PDF) oraz `render.yaml`:
```bash
docker build -t adresownik .
docker run -d --name adresownik -p 3000:3000 -e NODE_ENV=production -e BASE_PATH=/ adresownik
```

### Opcja B — Bezpośrednio na VPS (Node.js + Nginx)
Frontend budowany jest ze ścieżkami względnymi (`base: './'`), a ścieżka API wyznaczana jest dynamicznie z adresu URL przeglądarki — ta sama paczka `dist/` działa bez przebudowywania zarówno pod `/`, jak i pod `/adresownik/` czy dowolnym innym podkatalogiem.

1. Zbuduj frontend na serwerze:
   ```bash
   npm install
   npm run build
   ```
2. Uruchom backend (np. przez PM2 lub systemd):
   ```bash
   # Node.js 22.6+:
   NODE_ENV=production PORT=3000 BASE_PATH=/adresownik npm start

   # Node.js 20:
   NODE_ENV=production PORT=3000 BASE_PATH=/adresownik npx tsx server.ts
   ```
3. Przykładowa konfiguracja **Nginx** jako reverse proxy pod `https://twojadomena.pl/adresownik/`:
   ```nginx
   location /adresownik/ {
       proxy_pass http://127.0.0.1:3000/adresownik/;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_buffering off;
       proxy_read_timeout 360s;
   }
   ```
   > Parametr `proxy_buffering off;` zapewnia płynne działanie paska postępu na żywo (strumieniowanie NDJSON).

---

## Struktura projektu

```text
├── Dockerfile                         # Gotowy obraz Docker (Node 22 + polskie czcionki PDF)
├── render.yaml                        # Konfiguracja Blueprint dla platformy Render.com
├── server.ts                          # Serwer Express (API, /api/health, strumieniowanie NDJSON, obsługa BASE_PATH i dist/)
├── vite.config.ts                     # Konfiguracja Vite (względne ścieżki base: './' w buildzie produkcyjnym)
├── index.html                         # Punkt wejścia HTML, favicon SVG i inicjalizacja motywu dzień/noc
├── src/
│   ├── App.tsx                        # Główny widok skanera e-maili, pasek górny z klikalnym logo i motywem
│   ├── types.ts                       # Wspólne typy TypeScript dla klienta i serwera
│   ├── version.ts                     # Wersjonowanie aplikacji (SemVer) i historia zmian
│   ├── components/
│   │   ├── AppLogo.tsx                # Wektorowe logo aplikacji
│   │   ├── ContactsTable.tsx          # Tabela kontaktów (weryfikacja MX, sortowanie, edycja, Excel/vCard/CSV/JSON)
│   │   ├── CrawlerSettingsPanel.tsx   # Panel 11 ustawień crawlera z dymkami (i)
│   │   ├── HistoryView.tsx            # Lokalna historia skanowań oraz Eksport/Import kopii JSON
│   │   ├── WatchlistView.tsx          # Panel „Alerty i wygasanie” (monitoring SSL/RDAP/bezpieczeństwa)
│   │   ├── RecordTagsNotesBar.tsx     # Własne tagi i notatki audytora dla domen
│   │   ├── InfoPopover.tsx            # Dymki szczegółowej pomocy (i) przy wszystkich opcjach
│   │   ├── OsintGraph.tsx             # Interaktywna wizualna mapa powiązań (Graf OSINT + eksport SVG)
│   │   ├── ReconView.tsx              # Główny raport rekonesansu domeny, Markdown (.md) i wspólny PDF
│   │   ├── ReconConfigPanel.tsx       # Przełączniki TAK/NIE dla 29 modułów OSINT z dymkami (i)
│   │   ├── ReconSecurityAuditSections.tsx # Sekcje Scorecard A+–F, wystawionych plików/sekretów, DNS DoH/SRV/TLSA/IPv6 i linków/SEO
│   │   ├── ReconExtendedSections.tsx  # Sekcje rejestrów, Wayback, ekosystemu, RDAP, IP/ASN, CT
│   │   ├── ReconDeepOsintSections.tsx # Sekcje e-mail intel, SaaS/SPF, metadanych PDF, DNSBL, GLEIF
│   │   ├── ReconAdvancedSections.tsx  # Sekcje aktywnych subdomen (Takeover), IOD/RODO oraz GitHub
│   │   ├── ReconIntelligenceSections.tsx # Sekcje IBAN/BDO/e-commerce, komunikatorów/zespołu, poczty/TLS, chmury/CMS, Office/EXIF, Reverse OSINT
│   │   ├── ReconDiffView.tsx          # Porównywarka zmian (Diff) między skanami domeny
│   │   ├── Sidebar.tsx                # Panel boczny, licznik alertów Watchlist, historia, instrukcja PDF i okno wersji
│   │   ├── SiteFileModal.tsx          # Podgląd plików robots.txt i security.txt
│   │   └── ...
│   ├── utils/
│   │   ├── optionHelp.ts              # Wspólny słownik opisów opcji (dymki UI + instrukcja PDF)
│   │   ├── reconDescriptions.ts       # Słownik opisów znaczenia danych (wspólny dla UI i PDF)
│   │   ├── backup.ts                  # Eksport i import pełnej kopii przestrzeni roboczej (adresownik-backup-v1)
│   │   ├── markdownExport.ts          # Generator raportu OSINT w formacie Markdown (.md)
│   │   ├── excelExport.ts             # Generator 4-arkuszowego pliku Microsoft Excel (.xlsx)
│   │   ├── export.ts                  # Formatowanie ścieżek/subdomen, CSV (BOM), vCard (.vcf), JSON
│   │   └── storage.ts                 # Lokalny zapis historii, tagów/notatek, archiwum migawek Diff i wznawianie
│   └── server/
│       ├── emailVerify.ts             # Bezwysyłkowa weryfikacja jakości e-maili (DNS MX, disposable, score)
│       ├── extractor.ts               # Ekstraktor e-maili, adresatów i skaner subdomen crt.sh (1–100)
│       ├── manualPdf.ts               # Generator pełnej instrukcji obsługi PDF z historią zmian
│       ├── recon.ts                   # Orkiestrator pasywnego rekonesansu domeny (29 modułów)
│       ├── reconSecurityAudit.ts      # Scorecard A+–F z poprawkami, higiena plików/sekretów, rozszerzony DNS i linki/SEO
│       ├── reconExtra.ts              # RDAP, IP/ASN, CT (crt.sh), VAT MF, KRS, VIES, Wayback
│       ├── reconDeepOsint.ts          # Gravatar, OpenPGP, DKIM, MTA-STS, SaaS/SPF, PDF meta, DNSBL, GLEIF
│       ├── reconAdvancedOsint.ts      # Aktywne subdomeny (HTTP/Takeover), IOD/RODO oraz GitHub API
│       ├── reconBusinessIntel.ts      # Rachunki IBAN (MOD-97 + VAT), BDO, e-commerce, BIP/przetargi, komunikatory i zespół
│       ├── reconTechnicalIntel.ts     # Audyt poczty (A+–F) i TLS 1.0–1.3/HSTS, chmura/CMS/JS, Office ZIP/JPEG EXIF-GPS, Reverse OSINT
│       ├── reconPdf.ts                # Generator pełnego i wspólnego (OSINT + e-maile + tagi/notatki) raportu PDF
│       ├── reconThumbnail.ts          # Pobieranie miniaturki strony głównej
│       ├── safeFetch.ts               # Bezpieczne pobieranie HTTP z walidacją publicznych IP i timeoutami
│       └── robots.ts                  # Parser i cache reguł robots.txt (RFC 9309)
```

---

## Dostępne skrypty npm

- `npm run dev` — uruchamia serwer deweloperski (`tsx server.ts`) na porcie `3000`
- `npm run build` — buduje produkcyjną paczkę frontendu do folderu `dist/`
- `npm start` — uruchamia serwer produkcyjny (`node server.ts`)
- `npm run lint` — sprawdza poprawność typów TypeScript (`tsc --noEmit`)

---

## Bezpieczeństwo, przeznaczenie edukacyjne i wyłączenie odpowiedzialności

- **Wyłącznie cele edukacyjne i uprawnione testy:** Aplikacja przeznaczona jest wyłącznie do nauki zasad bezpieczeństwa aplikacji WWW (OSINT / hardening), audytu własnych domen oraz pracy w środowiskach laboratoryjnych (lub za wyraźną pisemną zgodą właściciela badanego zasobu).
- **Brak odpowiedzialności twórcy:** Korzystasz z oprogramowania wyłącznie na własną odpowiedzialność. Twórca nie ponosi odpowiedzialności za jakiekolwiek nieuprawnione lub niezgodne z prawem wykorzystanie aplikacji przez użytkowników końcowych.
- **Tylko publiczne zasoby i ochrona SSRF:** Narzędzie analizuje wyłącznie publicznie dostępne zasoby; każde żądanie wychodzące po stronie serwera przechodzi przez walidację hosta i DNS (blokada adresów lokalnych, prywatnych i metadanych chmurowych na każdym przekierowaniu), posiada limity czasu, limity rozmiaru odpowiedzi oraz limit zapytań per IP.
- **Prywatność:** Historia skanowań jest przechowywana wyłącznie lokalnie w przeglądarce użytkownika (`localStorage`) — serwer nie gromadzi bazy danych skanowanych stron.
- **Zgodność z prawem:** Pamiętaj, że publiczna dostępność adresu e-mail nie oznacza zgody na wysyłanie niezamówionej informacji handlowej (spam). Użytkownik jest zobowiązany do przestrzegania RODO oraz lokalnych przepisów prawa.

---

## Licencja

Projekt udostępniany na licencji otwartego oprogramowania typu **MIT** („AS IS”, bez jakichkolwiek gwarancji i bez odpowiedzialności twórcy za sposób wykorzystania przez osoby trzecie).
