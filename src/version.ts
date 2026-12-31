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

export const APP_VERSION = '1.2.0';

export const APP_VERSION_HISTORY: VersionEntry[] = [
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
