# Adresownik

**Adresownik** to otwarte narzędzie (open-source) do automatycznego wyszukiwania publicznych adresów e-mail wraz z dopasowaniem nazw adresatów oraz do przeprowadzania **pasywnego rekonesansu OSINT domen internetowych** — całkowicie **bez płatnych kluczy API** i z możliwością wygenerowania kompletnego raportu **PDF** z opisem znaczenia każdej wykrytej informacji.

> **Wersja:** `1.6.0` · **Stack:** React 19, TypeScript, Vite, Tailwind CSS, Node.js, Express, PDFKit

---

## Najważniejsze możliwości

### 1. Skaner adresów e-mail i adresatów
- **Automatyczna ekstrakcja e-maili** ze stron WWW: zwykły tekst HTML, linki `mailto:`, dane strukturalne JSON-LD (Schema.org), zapisy zamaskowane (`[at]`, `(at)`, `[małpa]`, `[dot]`, `[kropka]`) oraz dekodowanie ochrony Cloudflare (`data-cfemail` / `/cdn-cgi/l/email-protection`).
- **Inteligentne dopasowanie adresatów**: rozpoznawanie imion, nazwisk, stanowisk oraz automatyczna klasyfikacja na **Osoby** i **Działy / Firmę**.
- **Pobieranie e-maili z subdomen `crt.sh`**: podczas skanowania domeny głównej aplikacja automatycznie odpytuje logi Certificate Transparency (`crt.sh` / CertSpotter), odfiltrowuje adresy techniczne (np. `smtp`, `ns`, `cdn`), sprawdza aktywne subdomeny WWW oraz ich główne podstrony kontaktowe i przypisuje znalezione kontakty do konkretnej subdomeny źródłowej.
- **Przyrostowe skanowanie partiami (do 1000 podstron)**: pasek postępu na żywo, zapamiętywanie już odwiedzonych adresów dla danej domeny, przycisk **„Skanuj kolejne”** oraz możliwość zatrzymania w dowolnym momencie z zachowaniem wyników.
- **Tryb „Wklej tekst / HTML”**: ręczna analiza skopiowanej treści dla stron wymagających logowania lub chronionych przez WAF/Cloudflare.
- **11 konfigurowalnych zabezpieczeń crawlera**: respektowanie `robots.txt` i `Crawl-delay`, Rate Limiter, Exponential Backoff dla `429`/`503`, Circuit Breaker, własny User-Agent, kompresja HTTP, Cookie Jar sesji, kontrola przekierowań, normalizacja URL (usuwanie `utm_*`), limity czasu oraz wykrywanie publicznych endpointów API / `security.txt`.
- **Edycja i eksport**: edycja nazw/stanowisk w tabeli, niezależne sortowanie po każdej kolumnie, wyszukiwanie i filtrowanie, lokalna historia w przeglądarce oraz eksport do **CSV** (UTF-8 BOM — gotowy dla Excela) i **JSON**.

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
| **Eksport raportu** | Pełny raport **PDF** (z polskimi znakami, miniaturką strony i opisami każdego punktu) oraz eksport surowego **JSON** |

---

## Wymagania

- **Node.js 20+** (zalecane Node.js 22 LTS)
- **npm** (dołączony do Node.js)

> **Uwaga:** Aplikacja wymaga środowiska **Node.js** po stronie serwera (Express). Nie zadziała po wgraniu samych plików na klasyczny hosting wyłącznie PHP/HTML przez FTP, ponieważ zapytania DNS, TLS, RDAP, pobieranie stron bez ograniczeń CORS oraz generowanie raportu PDF odbywają się na backendzie.

---

## Szybki start (lokalnie)

```bash
# 1. Sklonuj repozytorium
git clone https://github.com/adresownik/adresownik.git
cd adresownik

# 2. Zainstaluj zależności
npm install

# 3. Uruchom w trybie deweloperskim (serwer + Vite na porcie 3000)
npm run dev
