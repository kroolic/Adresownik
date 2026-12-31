import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileSearch,
  Fingerprint,
  KeyRound,
  Layers,
  MailCheck,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import type { DomainReconResult } from '../types.ts';
import { isSafeHttpUrl } from '../utils/export.ts';
import { RECON_DESCRIPTIONS } from '../utils/reconDescriptions.ts';

interface ReconDeepOsintProps {
  result: DomainReconResult;
  showEmailIntel: boolean;
  showSaasAndTracking: boolean;
  showDocumentMeta: boolean;
  showReputation: boolean;
}

async function copyPlain(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ReconDeepOsintSections({
  result,
  showEmailIntel,
  showSaasAndTracking,
  showDocumentMeta,
  showReputation,
}: ReconDeepOsintProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAllEmails, setShowAllEmails] = useState(false);
  const [showLlmsPreview, setShowLlmsPreview] = useState(false);

  const handleCopy = async (key: string, value: string) => {
    if (!value) return;
    if (await copyPlain(value)) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
    }
  };

  const emailIntel = result.emailIntel;
  const saas = result.saasAndTracking;
  const docMeta = result.documentMeta;
  const rep = result.reputation;

  return (
    <>
      {/* ================================================================= */}
      {/* 6A. EMAIL INTELLIGENCE: PATTERN, GRAVATAR, OPENPGP, DKIM/MTA-STS  */}
      {/* ================================================================= */}
      {showEmailIntel && emailIntel && (
        <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MailCheck className="w-4 h-4 text-slate-500" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                6A. Analiza e-maili, Gravatar, OpenPGP oraz DKIM / MTA-STS / TLS-RPT
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {emailIntel.emails.length} e-maili · {emailIntel.dkimSelectors.length} selektorów DKIM
            </span>
          </div>
          <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
            {RECON_DESCRIPTIONS.emailIntelSection}
          </p>

          <div className="p-5 space-y-6 text-xs">
            {/* Naming Pattern + Related Domains */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    Wzorzec adresacji i wykryte adresy ({emailIntel.emails.length})
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.emailPattern}
                  </p>
                </div>
                <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/50 space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-slate-500">Wykryty schemat firmowy:</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {emailIntel.namingPattern || 'Brak jednoznacznego wzorca imiennego'}
                    </span>
                  </div>
                  {emailIntel.namingPatternSampleCount > 0 && (
                    <div className="text-[11px] text-slate-500">
                      Na podstawie {emailIntel.namingPatternSampleCount} adresów w domenie{' '}
                      <span className="font-mono text-slate-700">{result.apexDomain}</span>
                    </div>
                  )}
                </div>

                {emailIntel.emails.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAllEmails((v) => !v)}
                        className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
                      >
                        <span>
                          {showAllEmails
                            ? 'Zwiń listę adresów'
                            : `Pokaż wykryte adresy (${emailIntel.emails.length})`}
                        </span>
                        {showAllEmails ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            'all-recon-emails',
                            emailIntel.emails.map((e) => e.email).join('\n')
                          )
                        }
                        className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
                      >
                        {copiedKey === 'all-recon-emails' ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-700" />
                            <span>Skopiowano</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Kopiuj wszystkie</span>
                          </>
                        )}
                      </button>
                    </div>

                    {showAllEmails && (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg max-h-52 overflow-y-auto">
                        <ul className="divide-y divide-slate-200/60 font-mono text-[11px]">
                          {emailIntel.emails.map((item) => (
                            <li
                              key={item.email}
                              className="py-1.5 flex items-center justify-between gap-2"
                            >
                              <span className="text-slate-800 break-all">{item.email}</span>
                              {item.isExternalDomain && (
                                <span className="font-sans text-[10px] text-amber-700 shrink-0">
                                  {item.isFreeProvider ? 'darmowa poczta' : 'domena powiązana'}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    Powiązane i zewnętrzne domeny e-mail ({emailIntel.relatedDomains.length})
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.relatedEmailDomains}
                  </p>
                </div>
                {emailIntel.relatedDomains.length === 0 ? (
                  <p className="text-slate-500">
                    Wszystkie wykryte adresy należą do badanej domeny lub nie znaleziono adresów
                    e-mail.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 px-3 font-medium">Domena</th>
                          <th className="py-2 px-3 font-medium">Typ</th>
                          <th className="py-2 px-3 font-medium text-right">Adresy</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {emailIntel.relatedDomains.map((d) => (
                          <tr key={d.domain}>
                            <td className="py-1.5 px-3 font-mono text-slate-800">{d.domain}</td>
                            <td className="py-1.5 px-3 text-slate-600">
                              {d.isFreeProvider ? 'Darmowy dostawca' : 'Domena powiązana / partner'}
                            </td>
                            <td className="py-1.5 px-3 font-mono tabular-nums text-right text-slate-700">
                              {d.count}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Gravatar & OpenPGP */}
            <div className="pt-5 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    Profile publiczne Gravatar ({emailIntel.gravatars.length})
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.gravatar}
                  </p>
                </div>
                {emailIntel.gravatars.length === 0 ? (
                  <p className="text-slate-500">
                    Brak publicznych profili Gravatar dla sprawdzonych adresów e-mail.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {emailIntel.gravatars.map((g) => (
                      <li
                        key={g.email}
                        className="p-3 border border-slate-200 rounded-lg bg-slate-50/40 flex items-start justify-between gap-3"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-semibold text-slate-900">
                            {g.displayName || g.email}
                          </div>
                          <div className="font-mono text-[11px] text-slate-600 break-all">
                            {g.email}
                          </div>
                          {g.about && (
                            <p className="text-slate-600 line-clamp-2 pt-0.5">{g.about}</p>
                          )}
                        </div>
                        {isSafeHttpUrl(g.profileUrl) && (
                          <a
                            href={g.profileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-700 hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            <span>Profil</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Klucze publiczne OpenPGP — WKD / keys.openpgp.org ({emailIntel.pgpKeys.length})</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.openPgp}
                  </p>
                </div>
                {emailIntel.pgpKeys.length === 0 ? (
                  <p className="text-slate-500">
                    Nie opublikowano kluczy OpenPGP (WKD ani keys.openpgp.org) dla badanych adresów.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {emailIntel.pgpKeys.map((k) => (
                      <li
                        key={`${k.email}-${k.source}`}
                        className="p-3 border border-slate-200 rounded-lg bg-slate-50/40 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-medium text-slate-900 break-all">
                            {k.email}
                          </div>
                          <div className="text-slate-600">
                            Źródło: <span className="font-medium text-slate-800">{k.source}</span>
                          </div>
                        </div>
                        {isSafeHttpUrl(k.keyUrl) && (
                          <a
                            href={k.keyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-700 hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            <span>Klucz</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Extended Mail Security: DKIM, MTA-STS, TLS-RPT */}
            <div className="pt-5 border-t border-slate-200 space-y-3">
              <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Rozszerzony audyt bezpieczeństwa poczty (DKIM, MTA-STS, TLS-RPT)
              </h3>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/40 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">Selektory DKIM</span>
                    <span
                      className={
                        emailIntel.dkimSelectors.length > 0
                          ? 'font-medium text-emerald-700'
                          : 'text-slate-500'
                      }
                    >
                      {emailIntel.dkimSelectors.length > 0
                        ? `Wykryto ${emailIntel.dkimSelectors.length}`
                        : 'Brak typowych'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.dkim}
                  </p>
                  {emailIntel.dkimSelectors.length === 0 ? (
                    <p className="text-slate-500">
                      Żaden z 16 popularnych selektorów DKIM nie odpowiedział (domena może używać
                      niestandardowego selektora).
                    </p>
                  ) : (
                    <ul className="space-y-1.5 font-mono text-[11px]">
                      {emailIntel.dkimSelectors.map((d) => (
                        <li key={d.selector} className="space-y-0.5">
                          <div className="text-slate-900 font-medium">
                            {d.selector}._domainkey{' '}
                            <span className="font-sans font-normal text-slate-500">
                              ({d.providerHint})
                            </span>
                          </div>
                          {d.recordPreview && (
                            <div className="text-[10px] text-slate-500 truncate" title={d.recordPreview}>
                              {d.recordPreview}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/40 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">MTA-STS (RFC 8461)</span>
                    <span
                      className={
                        emailIntel.mtaSts.dnsFound
                          ? 'font-medium text-emerald-700'
                          : 'text-amber-700 font-medium'
                      }
                    >
                      {emailIntel.mtaSts.dnsFound
                        ? emailIntel.mtaSts.mode || 'Aktywny'
                        : 'Brak'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.mtaSts}
                  </p>
                  {emailIntel.mtaSts.dnsFound ? (
                    <dl className="space-y-1 font-mono text-[11px] text-slate-700">
                      {emailIntel.mtaSts.id && <div>id: {emailIntel.mtaSts.id}</div>}
                      {emailIntel.mtaSts.maxAge && <div>max_age: {emailIntel.mtaSts.maxAge} s</div>}
                      {emailIntel.mtaSts.mxHosts.length > 0 && (
                        <div className="break-all">
                          mx: {emailIntel.mtaSts.mxHosts.slice(0, 4).join(', ')}
                        </div>
                      )}
                    </dl>
                  ) : (
                    <p className="text-slate-500">
                      Brak rekordu <span className="font-mono">_mta-sts</span> wymuszającego
                      szyfrowanie TLS dla poczty przychodzącej.
                    </p>
                  )}
                </div>

                <div className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/40 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">TLS-RPT (RFC 8460)</span>
                    <span
                      className={
                        emailIntel.tlsRpt.found
                          ? 'font-medium text-emerald-700'
                          : 'text-amber-700 font-medium'
                      }
                    >
                      {emailIntel.tlsRpt.found ? 'Skonfigurowany' : 'Brak'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.tlsRpt}
                  </p>
                  {emailIntel.tlsRpt.found ? (
                    <div className="font-mono text-[11px] text-slate-700 break-all">
                      {emailIntel.tlsRpt.rua || emailIntel.tlsRpt.record}
                    </div>
                  ) : (
                    <p className="text-slate-500">
                      Brak rekordu <span className="font-mono">_smtp._tls</span> raportującego błędy
                      szyfrowania poczty.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 6B. SAAS ECOSYSTEM (SPF/TXT), TRACKING IDS, SSO, LLMS & FAVICON   */}
      {/* ================================================================= */}
      {showSaasAndTracking && saas && (
        <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-slate-500" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                6B. Ekosystem SaaS (SPF/TXT), ID analityczne, OpenID SSO, llms.txt i Favicon Hash
              </h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {saas.saasServices.length} usług SaaS · {saas.trackingIds.length} ID analitycznych
            </span>
          </div>
          <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
            {RECON_DESCRIPTIONS.saasSection}
          </p>

          <div className="p-5 space-y-6 text-xs">
            {/* SaaS Services + Recursive SPF */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Wykryte narzędzia SaaS z DNS TXT i SPF ({saas.saasServices.length})
                    </h3>
                    {saas.spfLookupCount > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          saas.spfLookupCount > 10 ? 'text-red-700 font-semibold' : 'text-slate-500'
                        }`}
                      >
                        Zapytania SPF: {saas.spfLookupCount}/10
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.saasServices}
                  </p>
                </div>

                {saas.saasServices.length === 0 ? (
                  <p className="text-slate-500">
                    Nie zidentyfikowano jednoznacznych sygnatur narzędzi SaaS w rekordach DNS TXT /
                    SPF.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500 sticky top-0">
                        <tr>
                          <th className="py-2 px-3 font-medium">Usługa</th>
                          <th className="py-2 px-3 font-medium">Kategoria</th>
                          <th className="py-2 px-3 font-medium">Źródło</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {saas.saasServices.map((s) => (
                          <tr key={`${s.name}-${s.source}`}>
                            <td className="py-1.5 px-3 font-medium text-slate-900">
                              <div>{s.name}</div>
                              <div className="font-mono text-[10px] text-slate-500 break-all">
                                {s.evidence}
                              </div>
                            </td>
                            <td className="py-1.5 px-3 text-slate-600 whitespace-nowrap">
                              {s.category}
                            </td>
                            <td className="py-1.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                              {s.source}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {saas.spfIncludes.length > 0 && (
                  <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                    <div className="text-[11px] font-medium text-slate-600">
                      Rozwinięte łańcuchy SPF include: ({saas.spfIncludes.length})
                    </div>
                    <div className="font-mono text-[11px] text-slate-700 break-all">
                      {saas.spfIncludes.join(', ')}
                    </div>
                  </div>
                )}
              </div>

              {/* Tracking & Advertising IDs */}
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    Identyfikatory analityczne i reklamowe ({saas.trackingIds.length})
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.trackingIds}
                  </p>
                </div>
                {saas.trackingIds.length === 0 ? (
                  <p className="text-slate-500">
                    Nie wykryto identyfikatorów GTM, GA4, Google Ads, AdSense, Meta Pixel, Clarity
                    ani Hotjar w kodzie HTML.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500 sticky top-0">
                        <tr>
                          <th className="py-2 px-3 font-medium">Platforma</th>
                          <th className="py-2 px-3 font-medium">Identyfikator</th>
                          <th className="py-2 px-3 font-medium text-right">Akcja</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {saas.trackingIds.map((tr) => (
                          <tr key={`${tr.provider}-${tr.id}`}>
                            <td className="py-1.5 px-3 text-slate-700 whitespace-nowrap">
                              {tr.provider}
                            </td>
                            <td className="py-1.5 px-3 font-mono font-medium text-slate-900 break-all">
                              {tr.id}
                            </td>
                            <td className="py-1.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleCopy(`tr:${tr.id}`, tr.id)}
                                aria-label={`Kopiuj ${tr.id}`}
                                className="p-1 text-slate-400 hover:text-slate-900 rounded"
                              >
                                {copiedKey === `tr:${tr.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-700" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* OpenID SSO + Modern .well-known + Favicon Hash */}
            <div className="pt-5 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    OpenID Connect (SSO) i nowe zasoby .well-known
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.openidAndWellKnown}
                  </p>
                </div>
                <dl className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-3.5">
                  <div className="py-2 flex items-start justify-between gap-3">
                    <dt className="text-slate-500 shrink-0">OpenID SSO</dt>
                    <dd className="text-right font-mono text-[11px] text-slate-800 break-all">
                      {saas.openidConfig.found ? (
                        <div>
                          <span className="font-sans font-medium text-emerald-700">
                            {saas.openidConfig.providerHint || 'Wykryto'}
                          </span>
                          {saas.openidConfig.issuer && (
                            <div className="text-slate-600">{saas.openidConfig.issuer}</div>
                          )}
                        </div>
                      ) : (
                        <span className="font-sans text-slate-400">Brak (/.well-known/openid-configuration)</span>
                      )}
                    </dd>
                  </div>
                  <div className="py-2 flex items-start justify-between gap-3">
                    <dt className="text-slate-500 shrink-0">llms.txt (AI)</dt>
                    <dd className="text-right">
                      {saas.llmsTxt.found ? (
                        <button
                          type="button"
                          onClick={() => setShowLlmsPreview((v) => !v)}
                          className="font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
                        >
                          <span>Znaleziono ({saas.llmsTxt.length} znaków)</span>
                          {showLlmsPreview ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                      ) : (
                        <span className="text-slate-400">Brak</span>
                      )}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500">Global Privacy Control (gpc.json)</dt>
                    <dd className={saas.gpcFound ? 'font-medium text-emerald-700' : 'text-slate-400'}>
                      {saas.gpcFound ? 'Obecny' : 'Brak'}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500">.well-known/change-password</dt>
                    <dd
                      className={
                        saas.changePasswordFound ? 'font-medium text-emerald-700' : 'text-slate-400'
                      }
                    >
                      {saas.changePasswordFound ? 'Obecny' : 'Brak'}
                    </dd>
                  </div>
                </dl>

                {showLlmsPreview && saas.llmsTxt.found && saas.llmsTxt.preview && (
                  <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] text-slate-700 whitespace-pre-wrap max-h-44 overflow-y-auto">
                    {saas.llmsTxt.preview}
                  </pre>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                    <Fingerprint className="w-3.5 h-3.5" />
                    <span>Odcisk ikony Favicon (Shodan mmh3 / SHA-256)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {RECON_DESCRIPTIONS.faviconHash}
                  </p>
                </div>
                {!saas.favicon.found ? (
                  <p className="text-slate-500">
                    Nie udało się pobrać pliku ikony (favicon) dla obliczenia odcisku.
                  </p>
                ) : (
                  <dl className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-3.5">
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500">Shodan MurmurHash3</dt>
                      <dd className="flex items-center gap-1.5 font-mono font-semibold text-slate-900">
                        <span>
                          {saas.favicon.mmh3 !== null
                            ? `http.favicon.hash:${saas.favicon.mmh3}`
                            : '—'}
                        </span>
                        {saas.favicon.mmh3 !== null && (
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy('fav-mmh3', `http.favicon.hash:${saas.favicon.mmh3}`)
                            }
                            aria-label="Kopiuj filtr Shodan favicon hash"
                            className="p-1 text-slate-400 hover:text-slate-900 rounded"
                          >
                            {copiedKey === 'fav-mmh3' ? (
                              <Check className="w-3 h-3 text-emerald-700" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </dd>
                    </div>
                    <div className="py-2 flex items-start justify-between gap-3">
                      <dt className="text-slate-500 shrink-0">SHA-256</dt>
                      <dd className="font-mono text-[10px] text-slate-700 break-all text-right">
                        {saas.favicon.sha256}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-3">
                      <dt className="text-slate-500">Rozmiar / Typ</dt>
                      <dd className="font-mono text-[11px] text-slate-700">
                        {formatBytes(saas.favicon.sizeBytes)} · {saas.favicon.contentType || 'ico'}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 6C. PUBLIC PDF DOCUMENT METADATA & 6D. REPUTATION DNSBL / GLEIF   */}
      {/* ================================================================= */}
      {(showDocumentMeta || showReputation) && (
        <div
          className={`grid grid-cols-1 gap-6 ${
            showDocumentMeta && showReputation ? 'lg:grid-cols-2' : ''
          }`}
        >
          {/* Public PDF Metadata */}
          {showDocumentMeta && docMeta && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileSearch className="w-4 h-4 text-slate-500" />
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    6C. Metadane publicznych dokumentów PDF ({docMeta.documents.length})
                  </h2>
                </div>
                {docMeta.pdfUrlsFound > 0 && (
                  <span className="text-xs font-mono tabular-nums text-slate-500">
                    Linków PDF: {docMeta.pdfUrlsFound}
                  </span>
                )}
              </div>
              <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
                {RECON_DESCRIPTIONS.documentMetaSection}
              </p>

              <div className="p-5 text-xs space-y-3">
                {docMeta.documents.length === 0 ? (
                  <p className="text-slate-600">
                    {docMeta.note ||
                      'Na przeskanowanych stronach nie wykryto publicznych plików PDF.'}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {docMeta.documents.map((doc) => (
                      <div
                        key={doc.url}
                        className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/40 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono font-semibold text-slate-900 break-all">
                            {doc.fileName}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[11px] text-slate-500">
                              {formatBytes(doc.fileSizeBytes)}
                            </span>
                            {isSafeHttpUrl(doc.url) && (
                              <a
                                href={doc.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-700 hover:underline inline-flex items-center gap-0.5"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] pt-1">
                          {doc.author && (
                            <div>
                              <span className="text-slate-500">Autor: </span>
                              <span className="font-medium text-slate-800">{doc.author}</span>
                            </div>
                          )}
                          {doc.creator && (
                            <div>
                              <span className="text-slate-500">Program (Creator): </span>
                              <span className="text-slate-800">{doc.creator}</span>
                            </div>
                          )}
                          {doc.producer && (
                            <div className="sm:col-span-2">
                              <span className="text-slate-500">Generator PDF: </span>
                              <span className="text-slate-800">{doc.producer}</span>
                            </div>
                          )}
                          {doc.title && (
                            <div className="sm:col-span-2">
                              <span className="text-slate-500">Tytuł: </span>
                              <span className="text-slate-800">{doc.title}</span>
                            </div>
                          )}
                          {(doc.creationDate || doc.modDate) && (
                            <div className="sm:col-span-2 font-mono text-slate-600">
                              {doc.creationDate ? `Utworzono: ${doc.creationDate}` : ''}
                              {doc.creationDate && doc.modDate ? ' · ' : ''}
                              {doc.modDate ? `Zmieniono: ${doc.modDate}` : ''}
                            </div>
                          )}
                          {!doc.author && !doc.creator && !doc.producer && !doc.title && (
                            <div className="sm:col-span-2 text-slate-500">
                              Dokument nie zawiera jawnych metadanych autora ani programu.
                            </div>
                          )}
                        </dl>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* DNSBL Reputation & GLEIF LEI */}
          {showReputation && rep && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {rep.listedCount > 0 ? (
                    <ShieldAlert className="w-4 h-4 text-red-600" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  )}
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    6D. Reputacja (DNSBL) i międzynarodowy rejestr GLEIF (LEI)
                  </h2>
                </div>
                <span
                  className={`text-xs font-medium ${
                    rep.listedCount > 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {rep.listedCount > 0
                    ? `Wykryto wpisy: ${rep.listedCount}`
                    : 'Brak blokad DNSBL'}
                </span>
              </div>
              <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
                {RECON_DESCRIPTIONS.reputationSection}
              </p>

              <div className="p-5 space-y-5 text-xs">
                {/* DNSBL Table */}
                <div className="space-y-2">
                  <div className="space-y-1">
                    <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5" />
                      <span>Listy blokad DNSBL (IP i domena)</span>
                    </h3>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {RECON_DESCRIPTIONS.dnsbl}
                    </p>
                  </div>
                  {rep.dnsbl.length === 0 ? (
                    <p className="text-slate-500">Brak danych do sprawdzenia w listach DNSBL.</p>
                  ) : (
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                          <tr>
                            <th className="py-2 px-3 font-medium">Lista</th>
                            <th className="py-2 px-3 font-medium">Cel</th>
                            <th className="py-2 px-3 font-medium text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {rep.dnsbl.map((entry) => (
                            <tr key={`${entry.list}-${entry.target}`}>
                              <td className="py-1.5 px-3 font-mono text-[11px] text-slate-800">
                                {entry.list}
                              </td>
                              <td className="py-1.5 px-3 font-mono text-[11px] text-slate-600">
                                {entry.targetType}: {entry.target}
                              </td>
                              <td
                                className="py-1.5 px-3 text-right whitespace-nowrap"
                                title={entry.detail}
                              >
                                {entry.status === 'clean' ? (
                                  <span className="font-medium text-emerald-700">Czysty</span>
                                ) : entry.status === 'listed' ? (
                                  <span className="font-semibold text-red-700">Na liście</span>
                                ) : (
                                  <span className="text-slate-400">Pominięto (limit DNS)</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* GLEIF LEI */}
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <div className="space-y-1">
                    <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      Globalny identyfikator podmiotu prawnego — GLEIF LEI ({rep.gleifEntries.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {RECON_DESCRIPTIONS.gleifLei}
                    </p>
                  </div>
                  {rep.gleifEntries.length === 0 ? (
                    <p className="text-slate-500">
                      Nie znaleziono przypisanego kodu LEI w bazie GLEIF (kod LEI posiadają głównie
                      spółki giełdowe, instytucje finansowe i duże podmioty).
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {rep.gleifEntries.map((g) => (
                        <div
                          key={g.lei}
                          className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/40 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-semibold text-slate-900">{g.legalName}</span>
                            {isSafeHttpUrl(g.gleifUrl) && (
                              <a
                                href={g.gleifUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-700 hover:underline inline-flex items-center gap-1"
                              >
                                <span>GLEIF</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-800">
                            LEI: {g.lei}
                          </div>
                          <div className="text-slate-600">
                            {[
                              g.status && `Status: ${g.status}`,
                              g.registrationStatus && `Rejestracja: ${g.registrationStatus}`,
                              (g.city || g.country) &&
                                [g.city, g.country].filter(Boolean).join(', '),
                              g.nextRenewalDate && `Odnowienie: ${g.nextRenewalDate}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
