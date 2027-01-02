import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileWarning,
  Globe,
  KeyRound,
  Link2,
  Network,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import type { DomainReconResult } from '../types.ts';
import { isSafeHttpUrl } from '../utils/export.ts';
import { RECON_DESCRIPTIONS } from '../utils/reconDescriptions.ts';

interface ReconSecurityAuditSectionsProps {
  result: DomainReconResult;
  showScorecard: boolean;
  showExposure: boolean;
  showExtendedDns: boolean;
  showLinksHygiene: boolean;
}

function gradeBadgeStyle(grade: string): string {
  if (grade === 'A+' || grade === 'A') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (grade === 'B') return 'bg-blue-50 text-blue-800 border-blue-200';
  if (grade === 'C') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-red-50 text-red-800 border-red-200';
}

function severityBadge(sev: 'critical' | 'high' | 'medium' | 'low' | 'pass'): {
  label: string;
  cls: string;
} {
  switch (sev) {
    case 'critical':
      return { label: 'Krytyczny', cls: 'bg-red-100 text-red-800 border-red-200' };
    case 'high':
      return { label: 'Wysoki', cls: 'bg-orange-100 text-orange-800 border-orange-200' };
    case 'medium':
      return { label: 'Średni', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
    case 'low':
      return { label: 'Niski', cls: 'bg-slate-100 text-slate-700 border-slate-200' };
    default:
      return { label: 'OK', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
  }
}

export function ReconSecurityAuditSections({
  result,
  showScorecard,
  showExposure,
  showExtendedDns,
  showLinksHygiene,
}: ReconSecurityAuditSectionsProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const scorecard = result.securityScorecard;
  const exposure = result.exposureAndSecrets;
  const extDns = result.extendedDns;
  const hygiene = result.linksAndHygiene;

  return (
    <div className="space-y-6">
      {/* #2 — SECURITY SCORECARD & REMEDIATION SNIPPETS */}
      {showScorecard && scorecard && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Karta oceny bezpieczeństwa (Security Scorecard) i gotowe poprawki
                </h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {RECON_DESCRIPTIONS.securityScorecardSection}
              </p>
            </div>
            <div
              className={`px-3.5 py-2 rounded-lg border flex items-center gap-3 shrink-0 ${gradeBadgeStyle(scorecard.grade)}`}
            >
              <span className="font-display text-2xl font-bold leading-none">
                {scorecard.grade}
              </span>
              <div className="text-right">
                <div className="font-mono text-sm font-bold tabular-nums leading-tight">
                  {scorecard.score}/100
                </div>
                <div className="text-[11px] opacity-80">Ocena łączna</div>
              </div>
            </div>
          </div>

          <div className="p-5 space-y-5">
            <p className="text-sm text-slate-700 font-medium">{scorecard.summary}</p>

            {/* 5 Pillars */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {scorecard.categoryScores.map((cat) => {
                const pct = Math.round((cat.score / Math.max(1, cat.maxScore)) * 100);
                const barColor =
                  pct >= 80 ? 'bg-emerald-600' : pct >= 55 ? 'bg-amber-500' : 'bg-red-600';
                return (
                  <div
                    key={cat.name}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2"
                  >
                    <div className="text-xs font-semibold text-slate-800 leading-snug">
                      {cat.name}
                    </div>
                    <div className="flex items-baseline justify-between font-mono text-xs tabular-nums">
                      <span className="font-bold text-slate-900">
                        {cat.score}/{cat.maxScore}
                      </span>
                      <span className="text-slate-500">{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Prioritized Findings */}
            {scorecard.findings.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Wykryte punkty audytu ({scorecard.findings.length})
                </h3>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                  {scorecard.findings.map((f, idx) => {
                    const b = severityBadge(f.severity);
                    return (
                      <div
                        key={`${f.title}-${idx}`}
                        className="px-3.5 py-2.5 bg-white flex flex-wrap items-start justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${b.cls}`}>
                              {b.label}
                            </span>
                            <span className="text-[11px] text-slate-500 font-medium">
                              {f.category}
                            </span>
                            <span className="font-semibold text-slate-900">{f.title}</span>
                          </div>
                          <p className="text-slate-600 leading-relaxed">{f.detail}</p>
                        </div>
                        {f.impactPoints < 0 && (
                          <span className="font-mono text-[11px] font-semibold text-red-700 shrink-0 tabular-nums">
                            {f.impactPoints} pkt
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Ready-to-copy Remediation Snippets */}
            {scorecard.remediations.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Wrench className="w-3.5 h-3.5 text-blue-700" />
                  <span>Gotowe fragmenty konfiguracji naprawczej do skopiowania</span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {scorecard.remediations.map((rem) => (
                    <div
                      key={rem.id}
                      className="border border-slate-200 rounded-lg bg-slate-50/60 overflow-hidden flex flex-col"
                    >
                      <div className="px-3.5 py-2.5 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-blue-50 text-blue-800 border border-blue-200 rounded">
                              {rem.platform}
                            </span>
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {rem.title}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500">{rem.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(rem.id, rem.code)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:border-blue-400 hover:text-blue-700 shrink-0 transition-colors"
                        >
                          {copiedId === rem.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Skopiowano</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Kopiuj</span>
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="p-3 text-[11px] font-mono text-slate-800 overflow-x-auto leading-relaxed whitespace-pre">
                        {rem.code}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* #3 — EXPOSED CONFIG FILES & CLIENT-SIDE SECRET HYGIENE */}
      {showExposure && exposure && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <FileWarning className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Higiena plików konfiguracyjnych i skan wycieków w HTML/JS
                </h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {RECON_DESCRIPTIONS.exposureAndSecretsSection}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-700">
                Ścieżki: {exposure.pathsChecked}
              </span>
              <span className="px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-700">
                Skrypty JS: {exposure.scriptsScanned}
              </span>
            </div>
          </div>

          <div className="p-5 space-y-4">
            {exposure.exposedFiles.length === 0 &&
            exposure.directoryListings.length === 0 &&
            exposure.secretFindings.length === 0 &&
            exposure.sensitiveComments.length === 0 ? (
              <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200 flex items-center gap-2.5 text-xs text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  {exposure.note ||
                    'Nie wykryto publicznie wystawionych plików konfiguracyjnych (.env, .git, .bak) ani oczywistych wycieków kluczy w przeanalizowanych zasobach.'}
                </span>
              </div>
            ) : (
              <>
                {exposure.exposedFiles.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-red-700 flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Wystawione pliki konfiguracyjne / kopie ({exposure.exposedFiles.length})</span>
                    </h3>
                    <div className="divide-y divide-slate-200 border border-red-200 rounded-lg overflow-hidden">
                      {exposure.exposedFiles.map((file) => {
                        const b = severityBadge(file.severity);
                        return (
                          <div key={file.path} className="p-3.5 bg-red-50/30 space-y-1 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${b.cls}`}>
                                {b.label}
                              </span>
                              <span className="font-mono font-bold text-slate-900">{file.path}</span>
                              <span className="text-slate-500">({file.category})</span>
                              {file.statusCode && (
                                <span className="font-mono text-[11px] text-slate-600">
                                  HTTP {file.statusCode}
                                </span>
                              )}
                            </div>
                            <p className="text-slate-700">{file.detail}</p>
                            <p className="text-slate-600">
                              <strong className="text-slate-900">Zalecenie:</strong> {file.recommendation}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {exposure.directoryListings.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                      Otwarte listowanie katalogów ({exposure.directoryListings.length})
                    </h3>
                    <div className="space-y-1.5">
                      {exposure.directoryListings.map((dl) => (
                        <div
                          key={dl.url}
                          className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs flex items-center justify-between gap-2"
                        >
                          <span className="font-mono text-amber-900 truncate">{dl.url}</span>
                          <span className="text-amber-800 font-medium shrink-0">{dl.title}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {exposure.secretFindings.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-amber-700" />
                      <span>
                        Potencjalne klucze / tokeny w kodzie klienckim ({exposure.secretFindings.length}, zamaskowane)
                      </span>
                    </h3>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                          <tr>
                            <th className="py-2 px-3">Poziom</th>
                            <th className="py-2 px-3">Typ wzorca</th>
                            <th className="py-2 px-3">Podgląd (zamaskowany)</th>
                            <th className="py-2 px-3">Źródło i zalecenie</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {exposure.secretFindings.map((s, idx) => {
                            const b = severityBadge(s.severity);
                            return (
                              <tr key={`${s.type}-${idx}`}>
                                <td className="py-2 px-3 align-top">
                                  <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${b.cls}`}>
                                    {b.label}
                                  </span>
                                </td>
                                <td className="py-2 px-3 align-top font-semibold text-slate-900">
                                  {s.type}
                                </td>
                                <td className="py-2 px-3 align-top font-mono text-slate-800">
                                  {s.maskedPreview}
                                </td>
                                <td className="py-2 px-3 align-top space-y-0.5">
                                  <div className="font-mono text-[11px] text-slate-500 break-all">
                                    {s.sourceUrl}
                                  </div>
                                  <div className="text-slate-700">{s.recommendation}</div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {exposure.sensitiveComments.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5" />
                      <span>Komentarze HTML wymagające przeglądu ({exposure.sensitiveComments.length})</span>
                    </h3>
                    <div className="space-y-1.5">
                      {exposure.sensitiveComments.map((c, idx) => (
                        <div
                          key={idx}
                          className="p-2.5 rounded border border-slate-200 bg-slate-50 text-xs space-y-0.5"
                        >
                          <div className="font-mono text-[11px] text-slate-500 truncate">
                            {c.sourceUrl}
                          </div>
                          <div className="font-mono text-slate-800 break-all">
                            &lt;!-- {c.snippet} --&gt;
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* #5 — EXTENDED DNS AUDIT (DoH PROPAGATION, SRV, DANE/TLSA, IPv6) */}
      {showExtendedDns && extDns && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <Network className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Rozszerzony audyt DNS: propagacja DoH, SRV, DANE/TLSA i gotowość IPv6
                </h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {RECON_DESCRIPTIONS.extendedDnsSection}
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-md border text-xs font-semibold shrink-0 ${
                extDns.propagation.consistent
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {extDns.propagation.consistent
                ? 'Propagacja spójna'
                : `Rozbieżność: ${extDns.propagation.mismatchedTypes.join(', ')}`}
            </span>
          </div>

          <div className="p-5 space-y-5">
            {/* DoH Resolvers Table */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Porównanie publicznych resolverów DNS-over-HTTPS (DoH)
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Resolver</th>
                      <th className="py-2 px-3">Czas</th>
                      <th className="py-2 px-3">A (IPv4)</th>
                      <th className="py-2 px-3">AAAA (IPv6)</th>
                      <th className="py-2 px-3">MX</th>
                      <th className="py-2 px-3">NS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {extDns.propagation.resolvers.map((r) => (
                      <tr key={r.resolver}>
                        <td className="py-2.5 px-3 align-top whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{r.provider}</div>
                          <div className="font-mono text-[11px] text-slate-500">{r.resolver}</div>
                        </td>
                        <td className="py-2.5 px-3 align-top font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {r.ok ? `${r.latencyMs} ms` : 'Błąd'}
                        </td>
                        <td className="py-2.5 px-3 align-top font-mono text-[11px] text-slate-800">
                          {r.records.A.length > 0 ? r.records.A.join(', ') : '—'}
                        </td>
                        <td className="py-2.5 px-3 align-top font-mono text-[11px] text-slate-800">
                          {r.records.AAAA.length > 0 ? r.records.AAAA.slice(0, 2).join(', ') : '—'}
                        </td>
                        <td className="py-2.5 px-3 align-top font-mono text-[11px] text-slate-800">
                          {r.records.MX.length > 0 ? r.records.MX.slice(0, 2).join(', ') : '—'}
                        </td>
                        <td className="py-2.5 px-3 align-top font-mono text-[11px] text-slate-800">
                          {r.records.NS.length > 0 ? r.records.NS.slice(0, 2).join(', ') : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* IPv6 Readiness + DANE/TLSA + SRV */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-blue-700" />
                    Gotowość IPv6
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                      extDns.ipv6.hasAaaaHost
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {extDns.ipv6.hasAaaaHost ? 'AAAA obecne' : 'Tylko IPv4'}
                  </span>
                </div>
                {extDns.ipv6.aaaaHost.length > 0 && (
                  <div className="font-mono text-[11px] text-slate-700 break-all">
                    {extDns.ipv6.aaaaHost.join(', ')}
                  </div>
                )}
                {extDns.ipv6.httpOverIpv6Reachable !== null && (
                  <div className="text-slate-700">
                    HTTPS po IPv6:{' '}
                    <strong>
                      {extDns.ipv6.httpOverIpv6Reachable
                        ? `Dostępny (HTTP ${extDns.ipv6.httpOverIpv6Status ?? 'OK'})`
                        : 'Brak połączenia'}
                    </strong>
                  </div>
                )}
                {extDns.ipv6.note && (
                  <p className="text-[11px] text-slate-500 leading-relaxed">{extDns.ipv6.note}</p>
                )}
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2 text-xs">
                <div className="font-semibold text-slate-900">
                  DANE / TLSA ({extDns.tlsaRecords.length})
                </div>
                {extDns.tlsaRecords.length === 0 ? (
                  <p className="text-slate-500">
                    Brak opublikowanych rekordów TLSA dla HTTPS (443) i głównego serwera poczty MX (25).
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {extDns.tlsaRecords.map((t) => (
                      <div key={`${t.host}-${t.protocol}`} className="space-y-0.5">
                        <div className="font-medium text-slate-800">
                          {t.protocol} · {t.host}
                        </div>
                        <div className="font-mono text-[10px] text-slate-600 break-all">
                          {t.records[0]}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2 text-xs">
                <div className="font-semibold text-slate-900">
                  Usługi DNS SRV ({extDns.srvRecords.length})
                </div>
                {extDns.srvRecords.length === 0 ? (
                  <p className="text-slate-500">
                    Nie znaleziono standardowych rekordów SRV (Autodiscover, SIP, XMPP, IMAPS, CalDAV).
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {extDns.srvRecords.slice(0, 8).map((s, idx) => (
                      <li key={`${s.service}-${idx}`} className="font-mono text-[11px] text-slate-700 break-all">
                        <span className="font-semibold text-slate-900">{s.service}</span> → {s.target}:{s.port}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* #6 — LINKS, MIXED CONTENT, TTFB & TECHNICAL SEO/A11Y HYGIENE */}
      {showLinksHygiene && hygiene && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Audyt linków (404 / przekierowania), Mixed Content, TTFB i SEO
                </h2>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {RECON_DESCRIPTIONS.linksAndHygieneSection}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-md border bg-white border-slate-200 font-mono text-xs font-semibold text-slate-900 shrink-0">
              Higiena techniczna: {hygiene.seoAndA11y.hygieneScore}/100
            </span>
          </div>

          <div className="p-5 space-y-5">
            {/* KPI strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-slate-500">Czas TTFB</div>
                <div className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
                  {hygiene.ttfbMs !== null ? `${hygiene.ttfbMs} ms` : '—'}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-slate-500">Rozmiar HTML</div>
                <div className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
                  {hygiene.homepageBytes !== null
                    ? `${Math.round(hygiene.homepageBytes / 1024)} KB`
                    : '—'}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-slate-500">Sprawdzone linki</div>
                <div className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
                  {hygiene.healthyLinksCount}/{hygiene.linksChecked} OK
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-slate-500">Mixed Content (HTTP)</div>
                <div
                  className={`mt-1 font-mono text-base font-bold tabular-nums ${
                    hygiene.mixedContent.length > 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {hygiene.mixedContent.length}
                </div>
              </div>
            </div>

            {/* SEO & Accessibility Checklist */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Podstawy techniczne SEO i dostępności (strona główna)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                {[
                  {
                    label: 'Tag <title>',
                    ok: hygiene.seoAndA11y.titleStatus === 'ok',
                    value:
                      hygiene.seoAndA11y.titleLength > 0
                        ? `${hygiene.seoAndA11y.titleLength} zn. (${hygiene.seoAndA11y.titleStatus})`
                        : 'Brak',
                  },
                  {
                    label: 'Meta description',
                    ok: hygiene.seoAndA11y.descriptionStatus === 'ok',
                    value:
                      hygiene.seoAndA11y.descriptionLength > 0
                        ? `${hygiene.seoAndA11y.descriptionLength} zn. (${hygiene.seoAndA11y.descriptionStatus})`
                        : 'Brak',
                  },
                  {
                    label: 'Link canonical',
                    ok: hygiene.seoAndA11y.hasCanonical,
                    value: hygiene.seoAndA11y.hasCanonical ? 'Obecny' : 'Brak',
                  },
                  {
                    label: 'Atrybut <html lang>',
                    ok: hygiene.seoAndA11y.hasLangAttr,
                    value: hygiene.seoAndA11y.hasLangAttr ? hygiene.seoAndA11y.langValue : 'Brak',
                  },
                  {
                    label: 'Meta viewport (RWD)',
                    ok: hygiene.seoAndA11y.hasViewport,
                    value: hygiene.seoAndA11y.hasViewport ? 'Obecny' : 'Brak',
                  },
                  {
                    label: 'Nagłówki <h1>',
                    ok: hygiene.seoAndA11y.h1Count === 1,
                    value: `${hygiene.seoAndA11y.h1Count} szt.`,
                  },
                  {
                    label: 'Warianty hreflang',
                    ok: hygiene.seoAndA11y.hreflangCount > 0,
                    value:
                      hygiene.seoAndA11y.hreflangCount > 0
                        ? `${hygiene.seoAndA11y.hreflangCount} jęz.`
                        : 'Brak (1 język)',
                  },
                  {
                    label: 'Obrazy bez alt',
                    ok: hygiene.seoAndA11y.imagesMissingAlt === 0,
                    value: `${hygiene.seoAndA11y.imagesMissingAlt} / ${hygiene.seoAndA11y.imagesTotal}`,
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="px-3 py-2 rounded-lg border border-slate-200 bg-white flex items-center justify-between gap-2"
                  >
                    <span className="text-slate-600">{item.label}</span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono font-semibold ${
                        item.ok ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {item.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      )}
                      {item.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Broken Links */}
            {hygiene.brokenLinks.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-red-700 flex items-center gap-1.5">
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Wykryte niedziałające linki ({hygiene.brokenLinks.length})</span>
                </h3>
                <div className="overflow-x-auto border border-red-200 rounded-lg">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-red-50/50 border-b border-red-200 text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Adres URL</th>
                        <th className="py-2 px-3">Typ</th>
                        <th className="py-2 px-3">Status / Przyczyna</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {hygiene.brokenLinks.map((bl) => (
                        <tr key={bl.url}>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-800 break-all">
                            {isSafeHttpUrl(bl.url) ? (
                              <a
                                href={bl.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-blue-700 hover:underline inline-flex items-center gap-1"
                              >
                                <span>{bl.url}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              bl.url
                            )}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-slate-600">
                            {bl.isExternal ? 'Zewnętrzny' : 'Wewnętrzny'}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap font-mono text-red-700 font-semibold">
                            {bl.statusCode ? `HTTP ${bl.statusCode}` : bl.reason}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Mixed Content */}
            {hygiene.mixedContent.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-800">
                  Zasoby Mixed Content — HTTP na stronie HTTPS ({hygiene.mixedContent.length})
                </h3>
                <div className="divide-y divide-slate-200 border border-amber-200 rounded-lg overflow-hidden text-xs">
                  {hygiene.mixedContent.map((mc, idx) => (
                    <div
                      key={`${mc.resourceUrl}-${idx}`}
                      className="px-3 py-2 bg-amber-50/40 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-mono text-[11px] text-slate-800 break-all">
                        {mc.resourceUrl}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white border border-amber-300 text-amber-900 font-semibold text-[11px] shrink-0">
                        {mc.type === 'active' ? 'Aktywny' : 'Pasywny'} ({mc.tag})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Redirect chains */}
            {hygiene.redirectChains.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Wielokrotne przekierowania lub pętle ({hygiene.redirectChains.length})
                </h3>
                <div className="space-y-1.5 text-xs">
                  {hygiene.redirectChains.map((rc) => (
                    <div
                      key={rc.url}
                      className="px-3 py-2 rounded border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-mono text-[11px] text-slate-800 break-all">
                        {rc.url} → {rc.finalUrl}
                      </span>
                      <span className="font-mono text-[11px] font-semibold text-amber-700 shrink-0">
                        {rc.isLoop ? 'Pętla przekierowań!' : `${rc.hops} skoki`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
