import { ArrowLeftRight, GitCompareArrows, Minus, Plus, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DomainReconResult, SavedReconRecord } from '../types.ts';
import { formatDateTimePl } from '../utils/export.ts';
import { RECON_DESCRIPTIONS } from '../utils/reconDescriptions.ts';

interface ReconDiffViewProps {
  current: DomainReconResult;
  previousSnapshots: DomainReconResult[];
  allReconHistory: SavedReconRecord[];
}

interface DiffListItem {
  label: string;
  added: string[];
  removed: string[];
}

interface DiffFieldItem {
  label: string;
  before: string;
  after: string;
}

function diffSets(label: string, beforeArr: string[], afterArr: string[]): DiffListItem | null {
  const b = new Set(beforeArr.map((x) => x.trim()).filter(Boolean));
  const a = new Set(afterArr.map((x) => x.trim()).filter(Boolean));
  const added = Array.from(a).filter((x) => !b.has(x));
  const removed = Array.from(b).filter((x) => !a.has(x));
  if (added.length === 0 && removed.length === 0) return null;
  return { label, added, removed };
}

export function ReconDiffView({
  current,
  previousSnapshots,
  allReconHistory,
}: ReconDiffViewProps) {
  const candidateOptions = useMemo(() => {
    const list: Array<{ key: string; label: string; result: DomainReconResult; isSameDomain: boolean }> = [];
    previousSnapshots.forEach((snap, idx) => {
      list.push({
        key: `snap-${idx}-${snap.scannedAt}`,
        label: `Poprzedni skan ${snap.hostname} (${formatDateTimePl(snap.scannedAt)})`,
        result: snap,
        isSameDomain: true,
      });
    });
    for (const rec of allReconHistory) {
      if (rec.result.scannedAt === current.scannedAt && rec.result.hostname === current.hostname) {
        continue;
      }
      list.push({
        key: `hist-${rec.id}`,
        label: `${rec.result.hostname} (${formatDateTimePl(rec.result.scannedAt)})`,
        result: rec.result,
        isSameDomain: rec.result.hostname.toLowerCase() === current.hostname.toLowerCase(),
      });
    }
    return list;
  }, [current, previousSnapshots, allReconHistory]);

  const [selectedKey, setSelectedKey] = useState<string>(() => candidateOptions[0]?.key || '');

  const baseline = useMemo(() => {
    const found = candidateOptions.find((c) => c.key === selectedKey);
    return found || candidateOptions[0] || null;
  }, [candidateOptions, selectedKey]);

  const diffReport = useMemo(() => {
    if (!baseline) return null;
    const prev = baseline.result;

    const scalarChanges: DiffFieldItem[] = [];
    const checkScalar = (label: string, beforeVal: string, afterVal: string) => {
      const b = (beforeVal || '—').trim();
      const a = (afterVal || '—').trim();
      if (b !== a) scalarChanges.push({ label, before: b, after: a });
    };

    checkScalar('Główny adres IP', prev.network?.primaryIp || '', current.network?.primaryIp || '');
    checkScalar('Operator / ASN', prev.network?.asnOrg || '', current.network?.asnOrg || '');
    checkScalar(
      'Dostawca poczty (MX)',
      prev.dns?.mailProviderHint || '',
      current.dns?.mailProviderHint || ''
    );
    checkScalar('Rekord SPF', prev.dns?.spf || '', current.dns?.spf || '');
    checkScalar(
      'Polityka DMARC',
      prev.dns?.dmarc?.policy || '',
      current.dns?.dmarc?.policy || ''
    );
    checkScalar('Wystawca SSL/TLS', prev.tls?.issuerOrg || prev.tls?.issuerCn || '', current.tls?.issuerOrg || current.tls?.issuerCn || '');
    checkScalar('Ważność SSL/TLS do', prev.tls?.validTo || '', current.tls?.validTo || '');
    checkScalar(
      'Ocena dostarczalności poczty',
      prev.tlsAndMailAudit?.mailDeliverability
        ? `${prev.tlsAndMailAudit.mailDeliverability.grade} (${prev.tlsAndMailAudit.mailDeliverability.score}/100)`
        : '',
      current.tlsAndMailAudit?.mailDeliverability
        ? `${current.tlsAndMailAudit.mailDeliverability.grade} (${current.tlsAndMailAudit.mailDeliverability.score}/100)`
        : ''
    );
    checkScalar('Tytuł strony', prev.business?.meta?.title || '', current.business?.meta?.title || '');

    const listCandidates = [
      diffSets('Subdomeny (Certificate Transparency)', prev.ctSubdomains?.subdomains || [], current.ctSubdomains?.subdomains || []),
      diffSets(
        'Aktywne subdomeny HTTP',
        (prev.activeSubdomains?.entries || []).filter((e) => e.alive).map((e) => e.hostname),
        (current.activeSubdomains?.entries || []).filter((e) => e.alive).map((e) => e.hostname)
      ),
      diffSets(
        'Rekordy MX',
        (prev.dns?.mx || []).map((m) => m.exchange),
        (current.dns?.mx || []).map((m) => m.exchange)
      ),
      diffSets('Serwery nazw (NS)', prev.dns?.ns || [], current.dns?.ns || []),
      diffSets(
        'Wykryte technologie',
        (prev.httpAndTech?.technologies || []).map((t) => t.name),
        (current.httpAndTech?.technologies || []).map((t) => t.name)
      ),
      diffSets(
        'Wtyczki CMS',
        (prev.cloudAndCms?.cmsProfile?.plugins || []).map((p) => p.slug),
        (current.cloudAndCms?.cmsProfile?.plugins || []).map((p) => p.slug)
      ),
      diffSets(
        'Obecne nagłówki bezpieczeństwa',
        (prev.httpAndTech?.securityHeaders || []).filter((h) => h.present).map((h) => h.name),
        (current.httpAndTech?.securityHeaders || []).filter((h) => h.present).map((h) => h.name)
      ),
      diffSets('Numery NIP', prev.business?.identifiers?.nip || [], current.business?.identifiers?.nip || []),
      diffSets('Numery KRS', prev.business?.identifiers?.krs || [], current.business?.identifiers?.krs || []),
      diffSets(
        'Reprezentanci / Zarząd KRS',
        (prev.registries?.krsList || []).flatMap((k) => k.representatives.map((r) => r.name)),
        (current.registries?.krsList || []).flatMap((k) => k.representatives.map((r) => r.name))
      ),
      diffSets(
        'Rachunki bankowe IBAN / NRB',
        (prev.bankingAndLegal?.bankAccounts || []).map((b) => b.formatted),
        (current.bankingAndLegal?.bankAccounts || []).map((b) => b.formatted)
      ),
      diffSets('Numery telefonów', prev.business?.phones || [], current.business?.phones || []),
      diffSets(
        'Wykryte adresy e-mail (OSINT)',
        (prev.emailIntel?.emails || []).map((e) => e.email),
        (current.emailIntel?.emails || []).map((e) => e.email)
      ),
    ].filter((x): x is DiffListItem => Boolean(x));

    const totalAdded = listCandidates.reduce((s, item) => s + item.added.length, 0);
    const totalRemoved = listCandidates.reduce((s, item) => s + item.removed.length, 0);

    return {
      scalarChanges,
      listChanges: listCandidates,
      totalChanges: scalarChanges.length + totalAdded + totalRemoved,
      totalAdded,
      totalRemoved,
    };
  }, [baseline, current]);

  return (
    <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <GitCompareArrows className="w-4 h-4 text-blue-700 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">
              Monitoring zmian — porównanie dwóch skanów (Diff)
            </h2>
          </div>

          {candidateOptions.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="diff-baseline-select" className="text-slate-500 whitespace-nowrap">
                Porównaj z:
              </label>
              <select
                id="diff-baseline-select"
                value={baseline?.key || ''}
                onChange={(e) => setSelectedKey(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 max-w-xs"
              >
                {candidateOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          {RECON_DESCRIPTIONS.scanDiffSection}
        </p>
      </div>

      <div className="p-5">
        {!baseline || !diffReport ? (
          <div className="py-8 text-center space-y-2">
            <div className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-slate-100 text-slate-500">
              <ArrowLeftRight className="w-4 h-4" />
            </div>
            <div className="text-sm font-semibold text-slate-900">
              Brak wcześniejszego skanu do porównania
            </div>
            <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
              Gdy ponownie uruchomisz rekonesans dla domeny{' '}
              <strong className="font-mono text-slate-800">{current.hostname}</strong> (np. po
              kilku dniach przyciskiem „Skanuj od zera”), poprzedni wynik zostanie automatycznie
              zarchiwizowany i zobaczysz tutaj pełną listę wykrytych zmian.
            </p>
          </div>
        ) : (
          <div className="space-y-5 text-xs">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-[11px] text-slate-500">Wykryte różnice</div>
                <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-slate-900">
                  {diffReport.totalChanges}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-[11px] text-slate-500">Nowe elementy (+)</div>
                <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-emerald-700">
                  +{diffReport.totalAdded}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-[11px] text-slate-500">Usunięte elementy (−)</div>
                <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-red-700">
                  −{diffReport.totalRemoved}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-[11px] text-slate-500">Zmienione parametry</div>
                <div className="mt-0.5 font-mono text-xl font-bold tabular-nums text-amber-700">
                  {diffReport.scalarChanges.length}
                </div>
              </div>
            </div>

            {diffReport.totalChanges === 0 ? (
              <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-200 text-emerald-900 flex items-center gap-2">
                <RefreshCw className="w-4 h-4 shrink-0" />
                <span>
                  Nie wykryto żadnych zmian pomiędzy wybranym skanem z{' '}
                  <strong>{formatDateTimePl(baseline.result.scannedAt)}</strong> a bieżącym
                  wynikiem.
                </span>
              </div>
            ) : (
              <>
                {diffReport.scalarChanges.length > 0 && (
                  <div className="space-y-2">
                    <div className="font-semibold text-slate-700">Zmienione parametry kluczowe</div>
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                            <th className="py-2 px-3">Parametr</th>
                            <th className="py-2 px-3">Poprzednio</th>
                            <th className="py-2 px-3">Obecnie</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {diffReport.scalarChanges.map((sc) => (
                            <tr key={sc.label}>
                              <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                                {sc.label}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-red-700 bg-red-50/40 break-all">
                                {sc.before}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-emerald-800 bg-emerald-50/50 break-all">
                                {sc.after}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {diffReport.listChanges.length > 0 && (
                  <div className="space-y-3">
                    <div className="font-semibold text-slate-700">Dodane i usunięte pozycje</div>
                    <div className="space-y-3">
                      {diffReport.listChanges.map((item) => (
                        <div
                          key={item.label}
                          className="border border-slate-200 rounded-lg overflow-hidden"
                        >
                          <div className="px-3.5 py-2 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
                            <span className="font-semibold text-slate-800">{item.label}</span>
                            <span className="font-mono text-[11px] tabular-nums text-slate-500">
                              +{item.added.length} / −{item.removed.length}
                            </span>
                          </div>
                          <div className="p-3 space-y-2">
                            {item.added.length > 0 && (
                              <div className="space-y-1">
                                {item.added.slice(0, 25).map((val) => (
                                  <div
                                    key={`add-${val}`}
                                    className="flex items-start gap-1.5 text-emerald-800 font-mono text-[11px]"
                                  >
                                    <Plus className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
                                    <span className="break-all">{val}</span>
                                  </div>
                                ))}
                                {item.added.length > 25 && (
                                  <div className="text-[11px] text-slate-500 pl-5">
                                    ...oraz {item.added.length - 25} więcej nowych
                                  </div>
                                )}
                              </div>
                            )}
                            {item.removed.length > 0 && (
                              <div className="space-y-1">
                                {item.removed.slice(0, 25).map((val) => (
                                  <div
                                    key={`rem-${val}`}
                                    className="flex items-start gap-1.5 text-red-700 font-mono text-[11px]"
                                  >
                                    <Minus className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600" />
                                    <span className="break-all">{val}</span>
                                  </div>
                                ))}
                                {item.removed.length > 25 && (
                                  <div className="text-[11px] text-slate-500 pl-5">
                                    ...oraz {item.removed.length - 25} więcej usuniętych
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
