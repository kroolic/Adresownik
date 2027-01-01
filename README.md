# Adresownik

**Adresownik** to otwarte narzędzie (open-source) do automatycznego wyszukiwania publicznych adresów e-mail wraz z dopasowaniem nazw adresatów oraz do przeprowadzania **pasywnego rekonesansu OSINT domen internetowych** — całkowicie **bez płatnych kluczy API** i z możliwością wygenerowania kompletnego raportu **PDF** z opisem znaczenia każdej wykrytej informacji.

> **Wersja:** `1.8.1` · **Repozytorium:** https://github.com/kroolic/adresownik · **Stack:** React 19, TypeScript, Vite, Tailwind CSS, Node.js, Express, PDFKit

---

## Najważniejsze możliwości

### 1. Skaner adresów e-mail i adresatów
- **Automatyczna ekstrakcja e-maili** ze stron WWW: zwykły tekst HTML, linki `mailto:`, dane strukturalne JSON-LD (Schema.org), zapisy zamaskowane (`[at]`, `(at)`, `[małpa]`, `[dot]`, `[kropka]`) oraz dekodowanie ochrony Cloudflare (`data-cfemail` / `/cdn-cgi/l/email-protection`).
- **Inteligentne dopasowanie adresatów**: rozpoznawanie imion, nazwisk, stanowisk oraz automatyczna klasyfikacja na **Osoby** i **Działy / Firmę**.
- **Pobieranie e-maili z subdomen `crt.sh` (limit `10 / 20 / 50 / 100` lub własna liczba)**: podczas skanowania domeny głównej aplikacja automatycznie odpytuje logi Certificate Transparency (`crt.sh` / CertSpotter), odfiltrowuje adresy techniczne (np. `smtp`, `ns`, `cdn`), sprawdza wybraną liczbę (od `1` do `100`) aktywnych subdomen WWW oraz ich główne podstrony kontaktowe i przypisuje znalezione kontakty do konkretnej subdomeny źródłowej.
- **Przyrostowe skanowanie partiami (do 1000 podstron)**: pasek postępu na żywo, zapamiętywanie już odwiedzonych adresów dla danej domeny, przycisk **„Skanuj kolejne”** oraz możliwość zatrzymania w dowolnym momencie z zachowaniem wyników.
- **Podgląd `robots.txt` i `security.txt`**: szybkie otwieranie i kopiowanie zawartości plików kontrolnych domeny bezpośrednio z formularza skanera.
- **Tryb „Wklej tekst / HTML”**: ręczna analiza skopiowanej treści dla stron wymagających logowania lub chronionych przez WAF/Cloudflare.
- **11 konfigurowalnych zabezpieczeń crawlera**: respektowanie `robots.txt` i `Crawl-delay`, Rate Limiter, Exponential Backoff dla `429`/`503`, Circuit Breaker, własny User-Agent, kompresja HTTP, Cookie Jar sesji, kontrola przekierowań, normalizacja URL (usuwanie `utm_*`), limity czasu oraz wykrywanie publicznych endpointów API / `security.txt`.
- **Edycja i eksport**: edycja nazw/stanowisk w tabeli, niezależne sortowanie po każdej kolumnie, wyszukiwanie i filtrowanie, lokalna historia w przeglądarce oraz eksport na dysk do **CSV** (UTF-8 BOM — gotowy dla Excela) i **JSON**.

### 2. Rekonesans domeny (OSINT bez kluczy API)
Każdy z **16 modułów** można niezależnie włączać/wyłączać przełącznikami **TAK / NIE**, a wyniki prezentowane są z **czytelnym opisem po polsku** (co to za dane i co oznaczają w praktyce):

| Obszar | Zakres analizowanych danych |
| --- | --- |
| **Miniaturka strony** | Zrzut ekranu strony głównej (lub fallback `og:image`) z podglądem powiększenia i osadzeniem w PDF |
| **Dane firmowe i metadane** | Telefony (wszystkie formaty PL/UE), adresy, godziny otwarcia, NIP, REGON, KRS, VAT-EU, profile social media, kanały RSS/Atom, OpenGraph/Twitter, Schema.org JSON-LD |
| **Rejestry publiczne PL/UE** | Biała Lista VAT MF (wyszukiwanie po NIP i REGON, reprezentanci, rachunki), otwarte API KRS (zarząd, PKD, kapitał), EU VIES + skróty do wyszukiwarek CEIDG, GUS REGON i KRS |
| **Pliki publiczne** | `robots.txt`, `security.txt`, `sitemap.xml`, `humans.txt`, `ads.txt`, `manifest.json` |
| **Historia i ekosystem** | Wayback Machine (Internet Archive), aplikacje mobilne iOS/Android (`.well-known`), rekord BIMI, lista domen trzecich |
| **HTTP i technologia** | Łańcuch przekierowań, nagłówki serwera, audyt nagłówków bezpieczeństwa (HSTS, CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy), wykrywanie CMS/frameworków/CDN/analityki, analiza flag `Set-Cookie` |
| **DNS i SSL/TLS** | Rekordy A, AAAA, CNAME, MX (z rozpoznaniem dostawcy poczty), NS, TXT, SPF, DMARC, CAA; pełny certyfikat TLS i lista domen SAN |
| **RDAP / WHOIS i Sieć** | Rejestrator, abonent, daty rejestracji/wygaśnięcia, DNSSEC, statusy; IP, Reverse DNS (PTR), ASN, BGP, CIDR, kraj |
| **Subdomeny CT** | Pasywne odkrywanie subdomen z Certificate Transparency (`crt.sh` / CertSpotter) z filtrowaniem i kopiowaniem |
| **Analityka e-mail i poczty** | Wzorzec firmowych e-maili, powiązane domeny, profile Gravatar, klucze OpenPGP (WKD / `keys.openpgp.org`), 16 selektorów DKIM, MTA-STS, TLS-RPT |
| **SaaS, analityka i odciski** | Rozpoznawanie usług SaaS z rekurencyjnego SPF i DNS TXT, wykrywanie ID śledzących (GTM, GA4, Ads, Meta Pixel, Clarity, Hotjar), OpenID Connect SSO, `llms.txt`, `gpc.json`, hash Favicon (SHA-256 i MurmurHash3) |
| **Metadane PDF** | Analiza publicznych plików PDF ze strony (autor, program tworzący, producent, tytuł, daty utworzenia i modyfikacji) |
| **Reputacja i GLEIF** | Sprawdzanie list reputacyjnych DNSBL (IP i domena) oraz bezkluczowy rejestr podmiotów prawnych GLEIF (LEI) |
| **Eksport raportu** | Pełny raport **PDF** (z polskimi znakami, logo, miniaturką strony i opisami każdego punktu) oraz eksport surowego **JSON** |

### 3. Instrukcja obsługi PDF, nawigacja, logo i ergonomia pracy
- **Pełna instrukcja obsługi w PDF**: pobierana jednym kliknięciem z górnego paska, panelu bocznego oraz okna wersji — zawiera szczegółowy opis wszystkich funkcji Skanera, 11 ustawień crawlera, 16 modułów OSINT, wdrożenia w `/adresownik` oraz automatycznie synchronizowany rozdział z historią zmian każdej wersji.
- **Logo aplikacji i szybki powrót na stronę główną**: wektorowe logo Adresownika widoczne na stronie głównej (Skaner i Rekonesans), w panelu bocznym, ikonie `favicon` i dokumentach PDF, a także jako **klikalny przycisk w górnym pasku nawigacyjnym** przenoszący użytkownika z dowolnego widoku na stronę główną aplikacji.
- **Przełącznik Tryb nocny / Tryb dzienny**: pełny motyw jasny i ciemny przełączany z górnego paska i zapamiętywany w przeglądarce bez migotania przy ładowaniu.
- **Dymki informacyjne `(i)` przy każdej opcji**: szczegółowe podpowiedzi otwierane kliknięciem przy każdym przełączniku w Skanerze (w tym przy opcji subdomen `crt.sh`), 11 ustawieniach crawlera i 16 modułach Rekonesansu.
- **Prywatność i eksport na dysk**: historia skanowań zapisywana jest wyłącznie lokalnie w przeglądarce (`localStorage`) bez przechowywania wyników użytkowników na serwerze, a pełne dane można w każdej chwili wyeksportować na dysk jako **CSV**, **JSON** lub **PDF**.

---

## Wymagania

- **Node.js 20+** (zalecane Node.js 22 LTS)
- **npm** (dołączony do Node.js)

> **Uwaga:** Aplikacja wymaga środowiska **Node.js** po stronie serwera (Express). Nie zadziała po wgraniu samych plików na klasyczny hosting wyłącznie PHP/HTML przez FTP, ponieważ zapytania DNS, TLS, RDAP, pobieranie stron bez ograniczeń CORS oraz generowanie raportu PDF odbywają się na backendzie.

---

## Szybki start (lokalnie)

```bash
# 1. Sklonuj repozytorium
git clone https://github.com/kroolic/adresownik.git
cd adresownik

# 2. Zainstaluj zależności
npm install

# 3. Uruchom w trybie deweloperskim (serwer + Vite na porcie 3000)
npm run dev
```

Aplikacja będzie dostępna pod adresem: **http://localhost:3000**

---

## Zmienne środowiskowe (`.env`)

Skopiuj `.env.example` do `.env` i dostosuj według potrzeb:

| Zmienna | Domyślnie | Opis |
| --- | --- | --- |
| `PORT` | `3000` | Port, na którym nasłuchuje serwer Express |
| `NODE_ENV` | `development` | Ustaw `production` na serwerze produkcyjnym |
| `BASE_PATH` | `/adresownik` | Ścieżka podkatalogu na hostingu (domyślnie `/adresownik`; ustaw `/` dla domeny głównej) |
| `VITE_GITHUB_URL` | `https://github.com/kroolic/adresownik` | Adres repozytorium wyświetlany w opisie aplikacji (wczytywany podczas `npm run build`) |

---

## Uruchomienie produkcyjne i wdrożenie w podkatalogu (np. `/adresownik`)

### Budowanie i start
```bash
npm install
npm run build
NODE_ENV=production PORT=3000 npx tsx server.ts
```
*(Na Node.js 22.6+ można uruchomić bezpośrednio przez `NODE_ENV=production npm start`.)*

### Wdrożenie w podkatalogu `/adresownik`
Aplikacja jest domyślnie skonfigurowana pod katalog `/adresownik/` (`base: '/adresownik/'` w buildzie produkcyjnym, zapytania API pod `/adresownik/api/...` oraz domyślne `BASE_PATH=/adresownik` na serwerze):

1. Zbuduj frontend na serwerze:
   ```bash
   npm install
   npm run build
   ```
2. Uruchom backend z ustawionym `BASE_PATH`:
   ```bash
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
├── server.ts                          # Serwer Express (API, strumieniowanie NDJSON, obsługa BASE_PATH i dist/)
├── vite.config.ts                     # Konfiguracja Vite (base: '/adresownik/' w buildzie produkcyjnym)
├── index.html                         # Punkt wejścia HTML, favicon SVG i inicjalizacja motywu dzień/noc
├── src/
│   ├── App.tsx                        # Główny widok skanera e-maili, pasek górny z klikalnym logo i motywem
│   ├── types.ts                       # Wspólne typy TypeScript dla klienta i serwera
│   ├── version.ts                     # Wersjonowanie aplikacji (SemVer), historia zmian i link GitHub
│   ├── components/
│   │   ├── AppLogo.tsx                # Wektorowe logo aplikacji
│   │   ├── ContactsTable.tsx          # Tabela kontaktów (sortowanie, filtry, edycja, eksport CSV/JSON)
│   │   ├── CrawlerSettingsPanel.tsx   # Panel 11 ustawień crawlera z dymkami (i)
│   │   ├── HistoryView.tsx            # Lokalna historia skanowań w przeglądarce
│   │   ├── InfoPopover.tsx            # Dymki szczegółowej pomocy (i) przy wszystkich opcjach
│   │   ├── ReconView.tsx              # Główny raport rekonesansu domeny
│   │   ├── ReconConfigPanel.tsx       # Przełączniki TAK/NIE dla 16 modułów OSINT z dymkami (i)
│   │   ├── ReconExtendedSections.tsx  # Sekcje rejestrów, Wayback, ekosystemu, RDAP, IP/ASN, CT
│   │   ├── ReconDeepOsintSections.tsx # Sekcje e-mail intel, SaaS/SPF, metadanych PDF, DNSBL, GLEIF
│   │   ├── Sidebar.tsx                # Panel boczny, historia skanowań, instrukcja PDF i okno wersji
│   │   ├── SiteFileModal.tsx          # Podgląd plików robots.txt i security.txt
│   │   └── ...
│   ├── utils/
│   │   ├── optionHelp.ts              # Wspólny słownik opisów opcji (dymki UI + instrukcja PDF)
│   │   ├── reconDescriptions.ts       # Słownik opisów znaczenia danych (wspólny dla UI i PDF)
│   │   ├── export.ts                  # Formatowanie ścieżek/subdomen, CSV (BOM), JSON
│   │   └── storage.ts                 # Lokalny zapis historii i wznawianie skanowania (localStorage)
│   └── server/
│       ├── extractor.ts               # Ekstraktor e-maili, adresatów i skaner subdomen crt.sh (1–100)
│       ├── manualPdf.ts               # Generator pełnej instrukcji obsługi PDF z historią zmian
│       ├── recon.ts                   # Orkiestrator pasywnego rekonesansu domeny
│       ├── reconExtra.ts              # RDAP, IP/ASN, CT (crt.sh), VAT MF, KRS, VIES, Wayback
│       ├── reconDeepOsint.ts          # Gravatar, OpenPGP, DKIM, MTA-STS, SaaS/SPF, PDF meta, DNSBL, GLEIF
│       ├── reconPdf.ts                # Generator pełnego raportu PDF (PDFKit)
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

## Bezpieczeństwo i odpowiedzialne użycie

- Narzędzie analizuje **wyłącznie publicznie dostępne zasoby** (OSINT / dane jawne).
- Każde żądanie wychodzące po stronie serwera przechodzi przez walidację hosta i DNS (blokada adresów lokalnych, prywatnych i metadanych chmurowych na każdym przekierowaniu), posiada limity czasu, limity rozmiaru pobieranych odpowiedzi oraz limit zapytań per IP.
- Historia skanowań jest przechowywana wyłącznie lokalnie w przeglądarce użytkownika (`localStorage`) — serwer nie gromadzi bazy danych skanowanych stron.
- Korzystaj z narzędzia zgodnie z prawem (w tym RODO) oraz regulaminami analizowanych witryn.

---

## Licencja

Projekt udostępniany na licencji otwartego oprogramowania (np. **MIT** — dodaj plik `LICENSE` w repozytorium GitHub według wybranej licencji).
