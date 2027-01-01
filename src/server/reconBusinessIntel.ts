import { parse } from 'node-html-parser';
import type {
  ReconBankAccountEntry,
  ReconCommsAndTeamInfo,
  ReconLegalAndBankingInfo,
  ReconPublicRegistriesInfo,
  ReconSchemaEntity,
} from '../types.ts';

export interface CrawledHtmlPage {
  url: string;
  html: string;
}

// ---------------------------------------------------------------------------
// Polish Bank Routing Code (4-digit rozliczeniowy prefix of 26-digit NRB)
// ---------------------------------------------------------------------------
const POLISH_BANKS_BY_CODE: Record<string, string> = {
  '1010': 'Narodowy Bank Polski (NBP)',
  '1020': 'PKO Bank Polski',
  '1030': 'Bank Handlowy (Citi Handlowy)',
  '1050': 'ING Bank Śląski',
  '1060': 'Bank BPH',
  '1090': 'Santander Bank Polska',
  '1130': 'Bank Gospodarstwa Krajowego (BGK)',
  '1140': 'mBank',
  '1160': 'Bank Millennium',
  '1240': 'Bank Pekao S.A.',
  '1280': 'HSBC Continental Europe',
  '1320': 'Bank Pocztowy',
  '1470': 'Euro Bank / Bank Millennium',
  '1540': 'Bank Ochrony Środowiska (BOŚ)',
  '1580': 'Mercedes-Benz Bank Polska',
  '1610': 'SGB-Bank (Spółdzielcza Grupa Bankowa)',
  '1670': 'RBS Bank (Polska)',
  '1680': 'Plus Bank',
  '1750': 'BNP Paribas Bank Polska',
  '1840': 'Societe Generale',
  '1870': 'Nest Bank',
  '1930': 'Bank Polskiej Spółdzielczości (BPS)',
  '1940': 'Credit Agricole Bank Polska',
  '1950': 'Idea Bank / Bank Pekao',
  '2030': 'BNP Paribas Bank Polska',
  '2070': 'FCE Bank Polska',
  '2120': 'Santander Consumer Bank',
  '2130': 'Volkswagen Bank',
  '2140': 'Fiat Bank Polska',
  '2160': 'Toyota Bank Polska',
  '2190': 'DNB Bank Polska',
  '2480': 'VeloBank (d. Getin Noble Bank)',
  '2490': 'Alior Bank',
  '2510': 'Aion Bank',
  '2710': 'Danske Bank',
  '2720': 'Inbank',
  '2770': 'Skandinaviska Enskilda Banken (SEB)',
  '2800': 'HSBC',
  '2850': 'BFF Banking Group',
  '2910': 'Aion Bank / Revolut',
};

const EU_IBAN_LENGTHS: Record<string, number> = {
  PL: 28,
  DE: 22,
  FR: 27,
  GB: 22,
  NL: 18,
  BE: 16,
  AT: 20,
  CZ: 24,
  SK: 24,
  LT: 20,
  LV: 21,
  EE: 20,
  ES: 24,
  IT: 27,
  IE: 22,
  CH: 21,
  SE: 24,
  DK: 18,
  NO: 15,
  FI: 18,
  HU: 28,
  RO: 24,
  LU: 20,
};

function mod97Iban(iban: string): boolean {
  const clean = iban.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  if (clean.length < 15 || clean.length > 34) return false;
  const rearranged = clean.slice(4) + clean.slice(0, 4);
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i += 1) {
    const code = rearranged.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      remainder = (remainder * 10 + (code - 48)) % 97;
    } else if (code >= 65 && code <= 90) {
      const val = code - 55; // A=10 .. Z=35
      remainder = (remainder * 100 + val) % 97;
    } else {
      return false;
    }
  }
  return remainder === 1;
}

function formatPlNrb(digits26: string): string {
  return `${digits26.slice(0, 2)} ${digits26.slice(2, 6)} ${digits26.slice(6, 10)} ${digits26.slice(10, 14)} ${digits26.slice(14, 18)} ${digits26.slice(18, 22)} ${digits26.slice(22, 26)}`;
}

function formatGenericIban(compact: string): string {
  return compact.replace(/(.{4})/g, '$1 ').trim();
}

function lookupPolishBank(digits26: string): string {
  const code4 = digits26.slice(2, 6);
  if (POLISH_BANKS_BY_CODE[code4]) return POLISH_BANKS_BY_CODE[code4];
  const code3 = digits26.slice(2, 5);
  for (const [k, name] of Object.entries(POLISH_BANKS_BY_CODE)) {
    if (k.startsWith(code3)) return name;
  }
  if (code4.startsWith('8') || code4.startsWith('9')) {
    return 'Bank Spółdzielczy';
  }
  return `Bank PL (kod ${code4})`;
}

function htmlToCleanText(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function emptyBankingAndLegal(): ReconLegalAndBankingInfo {
  return {
    bankAccounts: [],
    bdoNumbers: [],
    courtMentions: [],
    shareCapital: [],
    licenseMentions: [],
    paymentGateways: [],
    shippingProviders: [],
    bipAndGrants: {
      bipUrls: [],
      procurementLinks: [],
      grantMentions: [],
      lookupLinks: [],
    },
    legalPagesAnalyzed: [],
  };
}

export function emptyCommsAndTeam(): ReconCommsAndTeamInfo {
  return {
    messengers: [],
    bookingAndSupport: [],
    teamMembers: [],
  };
}

const PAYMENT_GATEWAY_SIGNATURES: Array<{ name: string; pattern: RegExp }> = [
  { name: 'Przelewy24', pattern: /\bprzelewy24(?:\.pl)?\b|p24_merchant|secure\.przelewy24/i },
  { name: 'PayU', pattern: /\bpayu(?:\.pl|\.com)?\b|secure\.payu\.com/i },
  { name: 'Stripe', pattern: /js\.stripe\.com|checkout\.stripe\.com|\bstripe\.com\b/i },
  { name: 'Tpay', pattern: /\btpay\.com\b|secure\.tpay\.com|transferuj\.pl/i },
  { name: 'Autopay (Blue Media)', pattern: /\bautopay(?:\.pl|\.eu)?\b|bluemedia\.pl|bm\.pl/i },
  { name: 'BLIK', pattern: /\bblik\b/i },
  { name: 'PayPal', pattern: /paypal\.com\/sdk|paypalobjects\.com|\bpaypal\b/i },
  { name: 'Klarna', pattern: /x\.klarnacdn\.net|\bklarna\b/i },
  { name: 'PayPo', pattern: /\bpaypo(?:\.pl)?\b/i },
  { name: 'imoje (ING)', pattern: /\bimoje(?:\.pl)?\b|paywall\.imoje/i },
  { name: 'Apple Pay', pattern: /\bapple\s*pay\b|apple-pay/i },
  { name: 'Google Pay', pattern: /\bgoogle\s*pay\b|pay\.google\.com/i },
  { name: 'Przelewy / Dotpay / eCard', pattern: /\bdotpay(?:\.pl)?\b|\becard\.pl\b|eservice\.com\.pl/i },
  { name: 'Twisto / Comfino / Raty', pattern: /\btwisto\b|\bcomfino\b|santander\s+consumer\s+raty|mraty/i },
];

const SHIPPING_PROVIDER_SIGNATURES: Array<{ name: string; pattern: RegExp }> = [
  { name: 'InPost / Paczkomat', pattern: /\binpost\b|\bpaczkomat(?:y|ów|em|ach)?\b|geowidget\.inpost/i },
  { name: 'DPD', pattern: /\bdpd\b(?:\s+polska|\s+kurier|\s+pickup)?|dpd\.com\.pl/i },
  { name: 'DHL', pattern: /\bdhl\b(?:\s+parcel|\s+express|\s+pop)?|dhl\.com\.pl/i },
  { name: 'GLS', pattern: /\bgls\b(?:\s+poland|\s+kurier)?|gls-group/i },
  { name: 'UPS', pattern: /\bups\b(?:\s+access\s+point|\s+kurier|\s+standard)?/i },
  { name: 'FedEx', pattern: /\bfedex\b/i },
  { name: 'Poczta Polska / Pocztex', pattern: /\bpoczta\s+polska\b|\bpocztex\b/i },
  { name: 'ORLEN Paczka', pattern: /\borlen\s+paczka\b|paczka\s+w\s+ruchu/i },
  { name: 'Allegro One / Smart', pattern: /\ballegro\s+one\b|\ballegro\s+smart\b/i },
  { name: 'Raben / Rohlig SUUS', pattern: /\braben\b|\brohlig\s+suus\b|\bschenker\b/i },
];

export function inspectBankingAndLegal(params: {
  pages: CrawledHtmlPage[];
  registries: ReconPublicRegistriesInfo;
  identifiers: { nip: string[]; regon: string[]; krs: string[]; vatEu: string[] };
  companyName?: string;
  apexDomain: string;
}): ReconLegalAndBankingInfo {
  const { pages, registries, identifiers, companyName, apexDomain } = params;

  // Build lookup of White List VAT verified bank accounts -> NIP
  const whiteListMap = new Map<string, string>();
  for (const vat of registries.vatList) {
    for (const acc of vat.accountNumbers || []) {
      const digits = acc.replace(/\D/g, '');
      if (digits.length === 26) {
        whiteListMap.set(digits, vat.nip);
        whiteListMap.set(`PL${digits}`, vat.nip);
      }
    }
  }

  const bankMap = new Map<string, ReconBankAccountEntry>();
  const bdoSet = new Set<string>();
  const courtSet = new Set<string>();
  const capitalSet = new Set<string>();
  const licenseSet = new Set<string>();
  const paymentMap = new Map<string, string>();
  const shippingMap = new Map<string, string>();
  const bipUrls = new Set<string>();
  const procurementMap = new Map<string, { platform: string; url: string }>();
  const grantSet = new Set<string>();
  const legalPages = new Set<string>();

  const legalPathRe =
    /regulamin|terms|nota|praw|legal|impressum|o-nas|o-firmie|about|kontakt|contact|platnosc|payment|dostaw|wysylk|shipping|bip|zamowien|dotacj|fundusz|rodo|polityk/i;

  for (const page of pages.slice(0, 60)) {
    const html = page.html || '';
    if (!html) continue;

    const isLegalPage = legalPathRe.test(page.url);
    if (isLegalPage) legalPages.add(page.url);

    const text = htmlToCleanText(html);

    // 1. Explicit EU/PL IBAN detection: PL + 26 digits or EU country + 13..30 alnum
    const ibanRe = /\b([A-Z]{2})[\s-]?(\d{2}(?:[\s-]?[A-Z0-9]{2,4}){3,7})\b/g;
    let m: RegExpExecArray | null;
    while ((m = ibanRe.exec(text)) !== null) {
      const country = m[1].toUpperCase();
      const expectedLen = EU_IBAN_LENGTHS[country];
      if (!expectedLen) continue;
      const compact = `${country}${m[2].replace(/[^A-Z0-9]/gi, '').toUpperCase()}`;
      if (compact.length !== expectedLen) continue;
      if (country === 'PL' && !/^PL\d{26}$/.test(compact)) continue;
      const valid = mod97Iban(compact);
      if (!valid) continue;

      if (!bankMap.has(compact)) {
        const digits26 = country === 'PL' ? compact.slice(2) : '';
        const matchedNip = whiteListMap.get(compact) || (digits26 ? whiteListMap.get(digits26) : undefined);
        bankMap.set(compact, {
          formatted: country === 'PL' ? `PL ${formatPlNrb(digits26)}` : formatGenericIban(compact),
          compact,
          country,
          validChecksum: true,
          bankName: country === 'PL' ? lookupPolishBank(digits26) : `IBAN (${country})`,
          sourceUrl: page.url,
          matchedWhiteList: Boolean(matchedNip),
          matchedNip,
        });
      }
    }

    // 2. Standalone 26-digit Polish NRB (without PL prefix) — verified with PL MOD-97 checksum!
    const nrbRe = /(?<!\d)(\d{2}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4})(?!\d)/g;
    while ((m = nrbRe.exec(text)) !== null) {
      const digits26 = m[1].replace(/\D/g, '');
      if (digits26.length !== 26) continue;
      const compact = `PL${digits26}`;
      if (bankMap.has(compact)) continue;
      if (!mod97Iban(compact)) continue;
      // Avoid accidental all-same digits
      if (/^(\d)\1+$/.test(digits26)) continue;

      const matchedNip = whiteListMap.get(compact) || whiteListMap.get(digits26);
      bankMap.set(compact, {
        formatted: formatPlNrb(digits26),
        compact,
        country: 'PL',
        validChecksum: true,
        bankName: lookupPolishBank(digits26),
        sourceUrl: page.url,
        matchedWhiteList: Boolean(matchedNip),
        matchedNip,
      });
    }

    // 3. BDO number (9-digit Polish waste registry number)
    const bdoRe = /\b(?:numer\s+rejestrowy\s+BDO|nr\s+BDO|BDO)[\s.:#-]{1,6}(\d{9})\b/gi;
    while ((m = bdoRe.exec(text)) !== null) {
      bdoSet.add(m[1]);
    }

    // 4. Registration court mentions
    const courtRe =
      /(Sąd\s+Rejonowy[^.;\n]{10,130}(?:Wydział\s+Gospodarczy|Krajowego\s+Rejestru\s+Sądowego|KRS)[^.;\n]{0,60})/gi;
    while ((m = courtRe.exec(text)) !== null && courtSet.size < 4) {
      const cleaned = m[1].replace(/\s+/g, ' ').trim();
      if (cleaned.length >= 18) courtSet.add(cleaned);
    }

    // 5. Share capital mentions
    const capRe =
      /(kapitał(?:em)?\s+zakładowy(?:m)?(?:\s+w\s+wysokości|\s+wynosi(?:ący)?)?[\s:]{1,4}[0-9\s.,]{2,22}(?:zł|PLN|EUR|tys\.|mln)[^.;\n]{0,45})/gi;
    while ((m = capRe.exec(text)) !== null && capitalSet.size < 4) {
      const cleaned = m[1].replace(/\s+/g, ' ').trim();
      if (cleaned.length >= 12) capitalSet.add(cleaned);
    }

    // 6. Regulator / license mentions (KNF, URE, UKE, KIP, MIP, GIF, Rzecznik)
    const licRe =
      /((?:nadzór|zezwolenie|licencj[aęi]|wpis\s+do\s+rejestru)[^.;\n]{4,95}(?:KNF|Komisj[aie]\s+Nadzoru\s+Finansowego|URE|UKE|GIF|Krajowej\s+Instytucji\s+Płatniczej|Małej\s+Instytucji\s+Płatniczej|organizatorów\s+turystyki)[^.;\n]{0,45})/gi;
    while ((m = licRe.exec(text)) !== null && licenseSet.size < 5) {
      const cleaned = m[1].replace(/\s+/g, ' ').trim();
      if (cleaned.length >= 16) licenseSet.add(cleaned);
    }

    // 7. Payment gateways & shipping providers (on HTML + text)
    for (const sig of PAYMENT_GATEWAY_SIGNATURES) {
      if (!paymentMap.has(sig.name) && (sig.pattern.test(html) || sig.pattern.test(text))) {
        paymentMap.set(sig.name, page.url);
      }
    }
    for (const sig of SHIPPING_PROVIDER_SIGNATURES) {
      if (!shippingMap.has(sig.name) && (sig.pattern.test(html) || sig.pattern.test(text))) {
        shippingMap.set(sig.name, page.url);
      }
    }

    // 8. BIP, Public Procurement & EU Grants
    const linkRe = /href=["']([^"']+)["']/gi;
    while ((m = linkRe.exec(html)) !== null) {
      const rawHref = m[1].trim();
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) continue;
      let resolved = '';
      try {
        resolved = new URL(rawHref, page.url).toString();
      } catch {
        continue;
      }
      if (!/^https?:\/\//i.test(resolved)) continue;
      const low = resolved.toLowerCase();

      if (/\/\/[^/]*bip[^/]*\.|\/bip(?:\/|$|\?)/i.test(low) && bipUrls.size < 8) {
        bipUrls.add(resolved);
      }
      if (low.includes('ezamowienia.gov.pl')) {
        procurementMap.set(resolved, { platform: 'e-Zamówienia (UZP)', url: resolved });
      } else if (low.includes('bazakonkurencyjnosci.funduszeeuropejskie.gov.pl')) {
        procurementMap.set(resolved, { platform: 'Baza Konkurencyjności', url: resolved });
      } else if (low.includes('platformazakupowa.pl') || low.includes('logintrade.net') || low.includes('eb2b.com.pl')) {
        procurementMap.set(resolved, { platform: 'Platforma zakupowa', url: resolved });
      } else if (low.includes('ted.europa.eu')) {
        procurementMap.set(resolved, { platform: 'TED Europa', url: resolved });
      }
    }

    const grantRe =
      /((?:dofinansowan[aeyo]|współfinansowan[aeyo]|projekt\s+realizowany)[^.;\n]{6,130}(?:Unii\s+Europejskiej|Fundusz(?:y|e)\s+Europejsk|PARP|NCBR|KPO|FENG|RPO|POIR|EFRR|EFS)[^.;\n]{0,55})/gi;
    while ((m = grantRe.exec(text)) !== null && grantSet.size < 5) {
      const cleaned = m[1].replace(/\s+/g, ' ').trim();
      if (cleaned.length >= 20) grantSet.add(cleaned);
    }
  }

  // Build curated official Polish public procurement / EU grants lookup links
  const lookupLinks: Array<{ label: string; url: string }> = [];
  const primaryNip = identifiers.nip[0] || registries.vatList[0]?.nip || '';
  const queryTerm = companyName || registries.vatList[0]?.name || registries.krsList[0]?.name || apexDomain;

  if (primaryNip) {
    lookupLinks.push({
      label: `Mapa Dotacji UE (NIP ${primaryNip})`,
      url: `https://mapadotacji.gov.pl/projekty/?search=${encodeURIComponent(primaryNip)}`,
    });
    lookupLinks.push({
      label: `Rejestr BDO (wyszukiwarka podmiotów)`,
      url: `https://rejestr-bdo.mos.gov.pl/Registry/Index`,
    });
  }
  if (queryTerm) {
    lookupLinks.push({
      label: `e-Zamówienia (szukaj: ${queryTerm.slice(0, 32)})`,
      url: `https://ezamowienia.gov.pl/mp-client/search/list`,
    });
    lookupLinks.push({
      label: `Baza Konkurencyjności UE`,
      url: `https://bazakonkurencyjnosci.funduszeeuropejskie.gov.pl/`,
    });
  }

  return {
    bankAccounts: Array.from(bankMap.values()).slice(0, 20),
    bdoNumbers: Array.from(bdoSet).slice(0, 6),
    courtMentions: Array.from(courtSet),
    shareCapital: Array.from(capitalSet),
    licenseMentions: Array.from(licenseSet),
    paymentGateways: Array.from(paymentMap.entries()).map(([name, evidence]) => ({ name, evidence })),
    shippingProviders: Array.from(shippingMap.entries()).map(([name, evidence]) => ({ name, evidence })),
    bipAndGrants: {
      bipUrls: Array.from(bipUrls),
      procurementLinks: Array.from(procurementMap.values()).slice(0, 10),
      grantMentions: Array.from(grantSet),
      lookupLinks,
    },
    legalPagesAnalyzed: Array.from(legalPages).slice(0, 20),
  };
}

// ---------------------------------------------------------------------------
// Messengers, Booking/Support Widgets & Team Structure
// ---------------------------------------------------------------------------
const MESSENGER_PATTERNS: Array<{
  platform: string;
  re: RegExp;
  extractHandle: (m: RegExpMatchArray) => string;
}> = [
  {
    platform: 'WhatsApp',
    re: /https?:\/\/(?:wa\.me|api\.whatsapp\.com\/send\?[^"'\s]*phone=|chat\.whatsapp\.com)\/?([+0-9a-zA-Z_-]{5,32})/i,
    extractHandle: (m) => m[1],
  },
  {
    platform: 'Telegram',
    re: /https?:\/\/(?:t\.me|telegram\.me)\/([a-zA-Z0-9_+-]{3,40})/i,
    extractHandle: (m) => `@${m[1].replace(/^@/, '')}`,
  },
  {
    platform: 'Signal',
    re: /https?:\/\/signal\.me\/#p\/([+0-9a-zA-Z_-]{5,32})/i,
    extractHandle: (m) => m[1],
  },
  {
    platform: 'Discord',
    re: /https?:\/\/(?:discord\.gg|discord\.com\/invite)\/([a-zA-Z0-9_-]{3,32})/i,
    extractHandle: (m) => `discord.gg/${m[1]}`,
  },
  {
    platform: 'Messenger',
    re: /https?:\/\/(?:m\.me|www\.messenger\.com\/t)\/([a-zA-Z0-9._-]{3,50})/i,
    extractHandle: (m) => m[1],
  },
  {
    platform: 'Microsoft Teams',
    re: /https?:\/\/teams\.(?:microsoft|live)\.com\/l\/(?:chat|meetup-join|channel)\/([^"'\s<]{4,60})/i,
    extractHandle: () => 'Link spotkania / czatu Teams',
  },
  {
    platform: 'Skype',
    re: /skype:([a-zA-Z0-9._:-]{3,50})/i,
    extractHandle: (m) => m[1],
  },
];

const BOOKING_SUPPORT_SIGNATURES: Array<{
  name: string;
  category: 'Rezerwacje' | 'Wsparcie / Helpdesk' | 'Live Chat';
  urlRe?: RegExp;
  htmlRe: RegExp;
}> = [
  {
    name: 'Calendly',
    category: 'Rezerwacje',
    urlRe: /https?:\/\/calendly\.com\/[a-zA-Z0-9._/-]{2,80}/i,
    htmlRe: /assets\.calendly\.com|calendly\.com\//i,
  },
  {
    name: 'Cal.com',
    category: 'Rezerwacje',
    urlRe: /https?:\/\/cal\.com\/[a-zA-Z0-9._/-]{2,80}/i,
    htmlRe: /app\.cal\.com|cal\.com\/embed/i,
  },
  {
    name: 'Booksy',
    category: 'Rezerwacje',
    urlRe: /https?:\/\/(?:www\.)?booksy\.com\/[a-zA-Z0-9._/?=&-]{3,120}/i,
    htmlRe: /booksy\.com\/widget|booksy\.com\/pl-pl/i,
  },
  {
    name: 'ZnanyLekarz',
    category: 'Rezerwacje',
    urlRe: /https?:\/\/(?:www\.)?znanylekarz\.pl\/[a-zA-Z0-9._/-]{3,120}/i,
    htmlRe: /znanylekarz\.pl|docplanner\.com/i,
  },
  {
    name: 'HubSpot Meetings',
    category: 'Rezerwacje',
    urlRe: /https?:\/\/meetings(?:-eu1)?\.hubspot\.com\/[a-zA-Z0-9._/-]{2,80}/i,
    htmlRe: /meetings(?:-eu1)?\.hubspot\.com/i,
  },
  {
    name: 'Zendesk',
    category: 'Wsparcie / Helpdesk',
    urlRe: /https?:\/\/[a-z0-9-]+\.zendesk\.com(?:\/[^\s"'<>]*)?/i,
    htmlRe: /static\.zdassets\.com|zendesk\.com/i,
  },
  {
    name: 'Freshdesk',
    category: 'Wsparcie / Helpdesk',
    urlRe: /https?:\/\/[a-z0-9-]+\.freshdesk\.com(?:\/[^\s"'<>]*)?/i,
    htmlRe: /widget\.freshworks\.com|freshdesk\.com/i,
  },
  {
    name: 'Jira Service Management',
    category: 'Wsparcie / Helpdesk',
    urlRe: /https?:\/\/[a-z0-9-]+\.atlassian\.net\/servicedesk[^\s"'<>]*/i,
    htmlRe: /jsd-widget\.atlassian\.com|atlassian\.net\/servicedesk/i,
  },
  {
    name: 'HelpScout',
    category: 'Wsparcie / Helpdesk',
    htmlRe: /beacon-v2\.helpscout\.net/i,
  },
  {
    name: 'Intercom',
    category: 'Live Chat',
    htmlRe: /widget\.intercom\.io|intercomcdn\.com/i,
  },
  {
    name: 'LiveChat',
    category: 'Live Chat',
    htmlRe: /cdn\.livechatinc\.com|direct\.lc\.chat/i,
  },
  {
    name: 'Tawk.to',
    category: 'Live Chat',
    htmlRe: /embed\.tawk\.to/i,
  },
  {
    name: 'Crisp Chat',
    category: 'Live Chat',
    htmlRe: /client\.crisp\.chat/i,
  },
  {
    name: 'Tidio',
    category: 'Live Chat',
    htmlRe: /code\.tidio\.co/i,
  },
  {
    name: 'Smartsupp',
    category: 'Live Chat',
    htmlRe: /smartsuppchat\.com/i,
  },
];

const PERSON_NAME_RE =
  /^[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż-]{1,22}(?:\s+[A-ZĄĆĘŁŃÓŚŹŻ][a-ząćęłńóśźż-]{1,26}){1,2}$/;

const ROLE_KEYWORDS_RE =
  /\b(prezes|wiceprezes|członek\s+zarządu|dyrektor|kierownik|menedżer|manager|ceo|cto|cfo|coo|cmo|founder|założyciel|współzałożyciel|właściciel|partner|prokurent|adwokat|radca\s+prawny|doradca|specjalista|koordynator|ekspert|konsultant|lider|head\s+of|lead|chief|vp\b|marketing|sprzedaż|handlow|kontakt|hr|rekrutacj|obsług|sekretariat|biuro|iod|dpo|inspektor)\b/i;

export function inspectCommsAndTeam(params: {
  pages: CrawledHtmlPage[];
  schemaEntities: ReconSchemaEntity[];
}): ReconCommsAndTeamInfo {
  const { pages, schemaEntities } = params;

  const messengerMap = new Map<
    string,
    { platform: string; handle: string; url: string; sourceUrl: string }
  >();
  const bookingMap = new Map<
    string,
    {
      name: string;
      category: 'Rezerwacje' | 'Wsparcie / Helpdesk' | 'Live Chat';
      url: string;
      evidence: string;
    }
  >();
  const teamMap = new Map<
    string,
    {
      name: string;
      role: string;
      email: string;
      phone: string;
      linkedinUrl: string;
      sourceUrl: string;
    }
  >();

  // 1. Seed team members from Schema.org Person entities
  for (const ent of schemaEntities) {
    if (ent.type.toLowerCase() === 'person' && ent.name && PERSON_NAME_RE.test(ent.name.trim())) {
      const key = ent.name.trim().toLowerCase();
      teamMap.set(key, {
        name: ent.name.trim(),
        role: '',
        email: ent.email || '',
        phone: ent.telephone || '',
        linkedinUrl: '',
        sourceUrl: ent.url || pages[0]?.url || '',
      });
    }
  }

  for (const page of pages.slice(0, 50)) {
    const html = page.html || '';
    if (!html) continue;

    // 2. Messengers
    for (const mp of MESSENGER_PATTERNS) {
      const globalRe = new RegExp(mp.re.source, 'gi');
      let match: RegExpExecArray | null;
      while ((match = globalRe.exec(html)) !== null) {
        const rawUrl = match[0].replace(/[),.;]+$/, '');
        if (/sharer|share\?text=|intent\/tweet/i.test(rawUrl)) continue;
        const handle = mp.extractHandle(match);
        const key = `${mp.platform}|${handle.toLowerCase()}`;
        if (!messengerMap.has(key) && messengerMap.size < 25) {
          messengerMap.set(key, {
            platform: mp.platform,
            handle,
            url: rawUrl,
            sourceUrl: page.url,
          });
        }
      }
    }

    // 3. Booking, Helpdesk & Live Chat systems
    for (const sig of BOOKING_SUPPORT_SIGNATURES) {
      if (bookingMap.has(sig.name)) continue;
      if (sig.htmlRe.test(html) || (sig.urlRe && sig.urlRe.test(html))) {
        const urlMatch = sig.urlRe ? html.match(sig.urlRe) : null;
        bookingMap.set(sig.name, {
          name: sig.name,
          category: sig.category,
          url: urlMatch ? urlMatch[0].replace(/[),.;]+$/, '') : '',
          evidence: page.url,
        });
      }
    }

    // 4. Structured team / contact cards on team, about, contact, management pages (or JSON-LD Person)
    const isTeamRelevant =
      /zespol|team|ludzie|people|o-nas|about|zarzad|management|kontakt|contact|kadra|autor|eksper/i.test(
        page.url
      ) || page === pages[0];
    if (!isTeamRelevant || teamMap.size >= 30) continue;

    try {
      const root = parse(html);
      // Check JSON-LD Person blocks for jobTitle & sameAs LinkedIn
      const ldScripts = root.querySelectorAll('script[type="application/ld+json"]');
      for (const sc of ldScripts) {
        try {
          const parsed = JSON.parse(sc.text);
          const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
          while (queue.length > 0 && teamMap.size < 35) {
            const cur = queue.shift();
            if (!cur || typeof cur !== 'object') continue;
            const obj = cur as Record<string, unknown>;
            if (Array.isArray(obj['@graph'])) queue.push(...obj['@graph']);
            const t = String(obj['@type'] || '').toLowerCase();
            if (t === 'person' && typeof obj.name === 'string') {
              const name = obj.name.trim();
              if (name.length >= 4 && name.length <= 60) {
                const key = name.toLowerCase();
                const sameAs = Array.isArray(obj.sameAs)
                  ? obj.sameAs.filter((x): x is string => typeof x === 'string')
                  : typeof obj.sameAs === 'string'
                    ? [obj.sameAs]
                    : [];
                const linkedin = sameAs.find((u) => /linkedin\.com\/in\//i.test(u)) || '';
                const existing = teamMap.get(key);
                teamMap.set(key, {
                  name,
                  role: (typeof obj.jobTitle === 'string' ? obj.jobTitle.trim() : '') || existing?.role || '',
                  email:
                    (typeof obj.email === 'string' ? obj.email.replace(/^mailto:/i, '').trim() : '') ||
                    existing?.email ||
                    '',
                  phone: (typeof obj.telephone === 'string' ? obj.telephone.trim() : '') || existing?.phone || '',
                  linkedinUrl: linkedin || existing?.linkedinUrl || '',
                  sourceUrl: page.url,
                });
              }
            }
          }
        } catch {
          // invalid JSON-LD
        }
      }

      // Inspect compact cards (article, li, div with 1 heading + contact info or role)
      const candidates = root.querySelectorAll('article, li, .team-member, .person, .card, section div');
      for (const el of candidates.slice(0, 260)) {
        if (teamMap.size >= 30) break;
        const rawText = el.text.replace(/\s+/g, ' ').trim();
        if (rawText.length < 14 || rawText.length > 360) continue;

        const heading = el.querySelector('h2, h3, h4, h5, strong');
        if (!heading) continue;
        const nameCandidate = heading.text.replace(/\s+/g, ' ').trim();
        if (!PERSON_NAME_RE.test(nameCandidate)) continue;

        const mailto = el.querySelector('a[href^="mailto:"]')?.getAttribute('href') || '';
        const emailFromHref = mailto.replace(/^mailto:/i, '').split('?')[0].trim().toLowerCase();
        const emailFromText =
          rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,20}/)?.[0]?.toLowerCase() || '';
        const email = emailFromHref || emailFromText;

        const telHref = el.querySelector('a[href^="tel:"]')?.getAttribute('href') || '';
        const phone = telHref ? telHref.replace(/^tel:/i, '').trim() : '';

        const linkedin =
          el.querySelector('a[href*="linkedin.com/in/"]')?.getAttribute('href')?.trim() || '';

        const restText = rawText.replace(nameCandidate, '').replace(email, '').replace(phone, '').trim();
        const roleMatch = ROLE_KEYWORDS_RE.test(restText);

        // Require at least one strong signal: email, phone, LinkedIn, or role keyword
        if (!email && !phone && !linkedin && !roleMatch) continue;

        let role = '';
        if (roleMatch) {
          const cleanRole = restText
            .split(/[|·•\n]/)[0]
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 80);
          if (cleanRole.length >= 3) role = cleanRole;
        }

        const key = nameCandidate.toLowerCase();
        const prev = teamMap.get(key);
        teamMap.set(key, {
          name: nameCandidate,
          role: prev?.role || role,
          email: prev?.email || email,
          phone: prev?.phone || phone,
          linkedinUrl: prev?.linkedinUrl || linkedin,
          sourceUrl: prev?.sourceUrl || page.url,
        });
      }
    } catch {
      // ignore DOM parse issues
    }
  }

  return {
    messengers: Array.from(messengerMap.values()),
    bookingAndSupport: Array.from(bookingMap.values()),
    teamMembers: Array.from(teamMap.values()).slice(0, 30),
  };
}
