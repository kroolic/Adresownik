import dns from 'node:dns/promises';
import type { EmailVerificationInfo, EmailVerificationStatus } from '../types.ts';

const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  '10minutemail.org',
  '20minutemail.com',
  '33mail.com',
  'anonaddy.com',
  'burnermail.io',
  'crazymailing.com',
  'deadaddress.com',
  'discard.email',
  'discardmail.com',
  'dispostable.com',
  'dodgeit.com',
  'dropmail.me',
  'emailondeck.com',
  'fakeinbox.com',
  'fakemail.net',
  'fakemailgenerator.com',
  'filzmail.com',
  'getairmail.com',
  'getnada.com',
  'grr.la',
  'guerrillamail.biz',
  'guerrillamail.com',
  'guerrillamail.de',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'harakirimail.com',
  'inboxkitten.com',
  'incognitomail.org',
  'jetable.org',
  'koszmail.pl',
  'kurzepost.de',
  'mailcatch.com',
  'maildrop.cc',
  'mailexpire.com',
  'mailforspam.com',
  'mailinator.com',
  'mailinator.net',
  'mailinator2.com',
  'mailnesia.com',
  'mailnull.com',
  'mailscrap.com',
  'mailslurp.com',
  'mailtemp.info',
  'mailtothis.com',
  'mintemail.com',
  'moakt.com',
  'mohmal.com',
  'mytemp.email',
  'nada.email',
  'nowmymail.com',
  'one-time.email',
  'pokemail.net',
  'pookmail.com',
  'sharklasers.com',
  'shieldedmail.com',
  'simplelogin.com',
  'sogetthis.com',
  'spam4.me',
  'spamavert.com',
  'spambog.com',
  'spambox.us',
  'spamex.com',
  'spamfree24.org',
  'spamgourmet.com',
  'spamherelots.com',
  'spamhole.com',
  'spaml.com',
  'spammotel.com',
  'temp-mail.io',
  'temp-mail.org',
  'temp-mail.ru',
  'tempail.com',
  'tempemail.net',
  'tempinbox.com',
  'tempmail.com',
  'tempmail.de',
  'tempmail.net',
  'tempmailaddress.com',
  'tempmailo.com',
  'tempr.email',
  'throwawayemailaddress.com',
  'throwawaymail.com',
  'tmpmail.net',
  'tmpmail.org',
  'trash-mail.com',
  'trashmail.at',
  'trashmail.com',
  'trashmail.de',
  'trashmail.me',
  'trashmail.net',
  'trashmail.org',
  'wegwerfemail.de',
  'wegwerfmail.de',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
]);

const FREE_MAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'wp.pl',
  'onet.pl',
  'op.pl',
  'poczta.onet.pl',
  'autograf.pl',
  'vp.pl',
  'o2.pl',
  'tlen.pl',
  'go2.pl',
  'prokonto.pl',
  'interia.pl',
  'interia.eu',
  'poczta.fm',
  'gazeta.pl',
  'home.pl',
  'outlook.com',
  'outlook.pl',
  'hotmail.com',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.pl',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'tutanota.com',
  'tuta.io',
  'gmx.com',
  'gmx.de',
  'gmx.net',
  'web.de',
  'aol.com',
  'zoho.com',
  'yandex.com',
  'yandex.ru',
  'mail.ru',
]);

const ROLE_LOCAL_PARTS = new Set([
  'info',
  'kontakt',
  'contact',
  'biuro',
  'office',
  'sekretariat',
  'recepcja',
  'bok',
  'obsluga',
  'pomoc',
  'help',
  'helpdesk',
  'support',
  'wsparcie',
  'serwis',
  'sprzedaz',
  'sales',
  'handlowy',
  'handel',
  'zamowienia',
  'orders',
  'sklep',
  'shop',
  'marketing',
  'pr',
  'media',
  'prasa',
  'press',
  'reklama',
  'hr',
  'kadry',
  'kariera',
  'rekrutacja',
  'praca',
  'jobs',
  'ksiegowosc',
  'faktury',
  'finanse',
  'billing',
  'accounting',
  'admin',
  'administrator',
  'webmaster',
  'postmaster',
  'hostmaster',
  'abuse',
  'security',
  'bezpieczenstwo',
  'cert',
  'csirt',
  'iod',
  'dpo',
  'rodo',
  'odo',
  'privacy',
  'prywatnosc',
  'dane',
  'daneosobowe',
  'legal',
  'prawo',
  'zarzad',
  'board',
  'dyrekcja',
  'it',
  'tech',
  'redakcja',
  'hello',
  'team',
  'zespol',
  'hello',
  'enquiries',
  'inquiries',
]);

const NOREPLY_REGEX = /^(no[-_.]?reply|do[-_.]?not[-_.]?reply|noreply|mailer[-_.]?daemon|bounce|auto[-_.]?reply)$/i;

const STRICT_EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

interface DomainDnsCheck {
  hasMx: boolean;
  mxHosts: string[];
  hasFallbackA: boolean;
  isNullMx: boolean;
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('DNS timeout')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function inspectDomainMailDns(domain: string): Promise<DomainDnsCheck> {
  let mxHosts: string[] = [];
  let isNullMx = false;

  try {
    const mx = await withTimeout(dns.resolveMx(domain), 4000);
    const sorted = [...mx].sort((a, b) => a.priority - b.priority);
    if (sorted.length === 1 && (!sorted[0].exchange || sorted[0].exchange === '.')) {
      isNullMx = true;
    } else {
      mxHosts = sorted
        .map((r) => r.exchange.replace(/\.$/, '').toLowerCase())
        .filter((h) => h.length > 0 && h !== '.')
        .slice(0, 5);
    }
  } catch {
    // MX missing or lookup failed
  }

  if (mxHosts.length > 0) {
    return { hasMx: true, mxHosts, hasFallbackA: false, isNullMx: false };
  }

  if (isNullMx) {
    return { hasMx: false, mxHosts: [], hasFallbackA: false, isNullMx: true };
  }

  // RFC 5321 fallback: check A / AAAA if no MX record exists
  let hasFallbackA = false;
  try {
    const a = await withTimeout(dns.resolve4(domain), 3000);
    if (a.length > 0) hasFallbackA = true;
  } catch {
    try {
      const aaaa = await withTimeout(dns.resolve6(domain), 2500);
      if (aaaa.length > 0) hasFallbackA = true;
    } catch {
      hasFallbackA = false;
    }
  }

  return { hasMx: false, mxHosts: [], hasFallbackA, isNullMx: false };
}

export async function verifyEmailsBatch(
  rawEmails: string[]
): Promise<Record<string, EmailVerificationInfo>> {
  const checkedAt = new Date().toISOString();
  const normalized = Array.from(
    new Set(
      rawEmails
        .filter((e): e is string => typeof e === 'string')
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.length > 0 && e.length <= 254)
    )
  ).slice(0, 500);

  // Extract unique domains to check DNS only once per domain
  const uniqueDomains = new Set<string>();
  for (const email of normalized) {
    const atIdx = email.lastIndexOf('@');
    if (atIdx > 0 && atIdx < email.length - 1) {
      const domain = email.slice(atIdx + 1);
      if (/^[a-z0-9.-]+\.[a-z]{2,24}$/.test(domain) && !domain.includes('..')) {
        uniqueDomains.add(domain);
      }
    }
  }

  const domainList = Array.from(uniqueDomains);
  const dnsCache = new Map<string, DomainDnsCheck>();
  const BATCH_SIZE = 8;

  for (let i = 0; i < domainList.length; i += BATCH_SIZE) {
    const chunk = domainList.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      chunk.map(async (domain) => [domain, await inspectDomainMailDns(domain)] as const)
    );
    for (const [domain, info] of results) {
      dnsCache.set(domain, info);
    }
  }

  const output: Record<string, EmailVerificationInfo> = {};

  for (const email of normalized) {
    const syntaxValid =
      STRICT_EMAIL_REGEX.test(email) &&
      !email.includes('..') &&
      !email.startsWith('.') &&
      !email.includes('.@');

    const atIdx = email.lastIndexOf('@');
    const localPart = atIdx > 0 ? email.slice(0, atIdx) : '';
    const domain = atIdx > 0 ? email.slice(atIdx + 1) : '';
    const normalizedLocal = localPart.replace(/[._+-].*$/, '');

    const isDisposable =
      DISPOSABLE_DOMAINS.has(domain) ||
      Array.from(DISPOSABLE_DOMAINS).some((d) => domain.endsWith(`.${d}`));
    const isFreeProvider = FREE_MAIL_DOMAINS.has(domain);
    const isNoReply = NOREPLY_REGEX.test(localPart);
    const isRoleBased =
      !isNoReply && (ROLE_LOCAL_PARTS.has(localPart) || ROLE_LOCAL_PARTS.has(normalizedLocal));

    const dnsInfo = dnsCache.get(domain) || {
      hasMx: false,
      mxHosts: [],
      hasFallbackA: false,
      isNullMx: false,
    };

    const reasons: string[] = [];
    let score = 0;
    let status: EmailVerificationStatus = 'invalid';

    if (!syntaxValid) {
      reasons.push('Nieprawidłowa składnia adresu e-mail');
      score = 0;
      status = 'invalid';
    } else if (dnsInfo.isNullMx) {
      reasons.push('Domena ma rekord Null MX (jawnie nie przyjmuje poczty)');
      score = 5;
      status = 'invalid';
    } else if (!dnsInfo.hasMx && !dnsInfo.hasFallbackA) {
      reasons.push('Brak rekordów MX oraz A/AAAA dla domeny (domena nie odbiera poczty)');
      score = 10;
      status = 'invalid';
    } else if (isDisposable) {
      reasons.push('Domena tymczasowej skrzynki pocztowej (disposable)');
      if (dnsInfo.hasMx) reasons.push(`Aktywny MX: ${dnsInfo.mxHosts[0]}`);
      score = 25;
      status = 'risky';
    } else if (isNoReply) {
      reasons.push('Adres automatyczny (no-reply) — nie obsługuje odpowiedzi');
      if (dnsInfo.hasMx) reasons.push(`Aktywny MX: ${dnsInfo.mxHosts[0]}`);
      score = 45;
      status = 'risky';
    } else if (!dnsInfo.hasMx && dnsInfo.hasFallbackA) {
      reasons.push('Brak dedykowanego rekordu MX (wyłącznie rezerwowy rekord A/AAAA)');
      score = 55;
      status = 'risky';
    } else {
      // Valid syntax + active MX + not disposable + not no-reply
      score = 92;
      reasons.push(`Aktywny serwer poczty MX (${dnsInfo.mxHosts[0]})`);
      if (isFreeProvider) {
        score -= 8;
        reasons.push('Darmowy dostawca poczty (webmail)');
      } else {
        score += 6;
        reasons.push('Domena firmowa / organizacyjna');
      }
      if (isRoleBased) {
        score -= 6;
        reasons.push('Skrzynka ogólna / działowa (role-based)');
      } else {
        reasons.push('Wygląda na imienny adres kontaktowy');
      }
      score = Math.max(0, Math.min(100, score));
      status = 'valid';
    }

    output[email] = {
      status,
      score,
      syntaxValid,
      hasMx: dnsInfo.hasMx,
      hasFallbackA: dnsInfo.hasFallbackA,
      mxHosts: dnsInfo.mxHosts,
      isDisposable,
      isFreeProvider,
      isRoleBased,
      isNoReply,
      reasons,
      checkedAt,
    };
  }

  return output;
}
