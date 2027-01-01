import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Globe,
  Mail,
  Phone,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  UserCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DomainReconResult } from '../types.ts';
import { isSafeHttpUrl } from '../utils/export.ts';
import { RECON_DESCRIPTIONS } from '../utils/reconDescriptions.ts';

interface ReconAdvancedSectionsProps {
  result: DomainReconResult;
  showActiveSubdomains: boolean;
  showDpoPrivacy: boolean;
  showGithubIntel: boolean;
  copiedId: string | null;
  onCopy: (id: string, value: string) => void;
  onSendToEmailScanner: (url: string) => void;
}

export function ReconAdvancedSections({
  result,
  showActiveSubdomains,
  showDpoPrivacy,
  showGithubIntel,
  copiedId,
  onCopy,
  onSendToEmailScanner,
}: ReconAdvancedSectionsProps) {
  const [subFilter, setSubFilter] = useState<'all' | 'alive' | 'takeover'>('all');
  const [subQuery, setSubQuery] = useState('');

  const activeSub = result.activeSubdomains;
  const dpo = result.dpoAndPrivacy;
  const github = result.githubIntel;

  const filteredSubs = useMemo(() => {
    const list = activeSub?.entries || [];
    const q = subQuery.trim().toLowerCase();
    return list.filter((entry) => {
      if (subFilter === 'alive' && !entry.alive) return false;
      if (subFilter === 'takeover' && !entry.potentialTakeover) return false;
      if (!q) return true;
      return (
        entry.hostname.toLowerCase().includes(q) ||
        entry.pageTitle.toLowerCase().includes(q) ||
        entry.cnameTarget.toLowerCase().includes(q) ||
        entry.ipAddresses.some((ip) => ip.includes(q))
      );
    });
  }, [activeSub, subFilter, subQuery]);

  return (
    <>
      {/* Active Subdomains Verification (HTTP / IP / CNAME / Takeover) */}
      {showActiveSubdomains && activeSub && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Aktywne sprawdzenie subdomen z crt.sh (HTTP, IP, CNAME / Takeover)
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                  Sprawdzono: {activeSub.checkedCount}
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">
                  Aktywne: {activeSub.aliveCount}
                </span>
                {activeSub.takeoverRiskCount > 0 && (
                  <span className="px-2 py-0.5 rounded bg-red-50 border border-red-200 text-red-700 font-semibold">
                    Ryzyko takeover: {activeSub.takeoverRiskCount}
                  </span>
                )}
              </div>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {RECON_DESCRIPTIONS.activeSubdomainsSection}
            </p>
          </div>

          <div className="p-5 space-y-4">
            {activeSub.takeoverRiskCount > 0 && (
              <div className="p-3.5 rounded-lg border border-red-200 bg-red-50/70 text-xs text-red-800 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">
                    Wykryto potencjalne ryzyko przejęcia subdomeny (Subdomain Takeover)
                  </div>
                  <p className="mt-0.5 leading-relaxed">
                    Co najmniej jedna subdomena ma rekord CNAME wskazujący na zewnętrzną usługę
                    chmurową, która wygląda na nieprzypisaną lub usuniętą. Warto zweryfikować strefę
                    DNS i usunąć zbędne rekordy CNAME.
                  </p>
                </div>
              </div>
            )}

            {activeSub.entries.length === 0 ? (
              <p className="text-xs text-slate-500">
                {activeSub.note || 'Brak subdomen do zweryfikowania.'}
              </p>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="relative flex-1 max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={subQuery}
                      onChange={(e) => setSubQuery(e.target.value)}
                      placeholder="Filtruj host, tytuł, IP lub CNAME..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md text-xs self-start">
                    {(
                      [
                        { id: 'all', label: `Wszystkie (${activeSub.entries.length})` },
                        { id: 'alive', label: `Aktywne (${activeSub.aliveCount})` },
                        { id: 'takeover', label: `Ryzyko (${activeSub.takeoverRiskCount})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSubFilter(tab.id)}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                          subFilter === tab.id
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2.5 px-3 font-medium">Subdomena</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium">Tytuł strony / Przekierowanie</th>
                        <th className="py-2.5 px-3 font-medium">IP / CNAME</th>
                        <th className="py-2.5 px-3 font-medium text-right">Akcja</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80">
                      {filteredSubs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-500">
                            Brak subdomen spełniających wybrane kryteria.
                          </td>
                        </tr>
                      ) : (
                        filteredSubs.map((entry) => (
                          <tr
                            key={entry.hostname}
                            className={`align-top ${
                              entry.potentialTakeover ? 'bg-red-50/40' : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                              <div className="flex items-center gap-1.5">
                                {entry.finalUrl && isSafeHttpUrl(entry.finalUrl) ? (
                                  <a
                                    href={entry.finalUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="hover:text-blue-700 hover:underline inline-flex items-center gap-1"
                                  >
                                    <span>{entry.hostname}</span>
                                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                                  </a>
                                ) : (
                                  <span>{entry.hostname}</span>
                                )}
                              </div>
                              {entry.potentialTakeover && entry.takeoverHint && (
                                <div className="mt-1 inline-flex items-start gap-1 text-[11px] font-sans text-red-700">
                                  <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                                  <span>{entry.takeoverHint}</span>
                                </div>
                              )}
                            </td>

                            <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums">
                              {entry.potentialTakeover ? (
                                <span className="inline-flex px-2 py-0.5 rounded bg-red-100 text-red-800 font-semibold">
                                  TAKEOVER
                                </span>
                              ) : entry.alive ? (
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded font-semibold ${
                                    entry.httpStatus && entry.httpStatus < 400
                                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  HTTP {entry.httpStatus ?? 'OK'}
                                </span>
                              ) : (
                                <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-500">
                                  Nieaktywna
                                </span>
                              )}
                              {entry.responseTimeMs !== null && (
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                  {entry.responseTimeMs} ms
                                </div>
                              )}
                            </td>

                            <td className="py-2.5 px-3 max-w-[260px]">
                              <div className="text-slate-800 truncate" title={entry.pageTitle}>
                                {entry.pageTitle || <span className="text-slate-400">—</span>}
                              </div>
                              {entry.finalUrl &&
                                !entry.finalUrl.includes(`://${entry.hostname}/`) && (
                                  <div
                                    className="text-[11px] font-mono text-slate-500 truncate mt-0.5"
                                    title={entry.finalUrl}
                                  >
                                    → {entry.finalUrl}
                                  </div>
                                )}
                            </td>

                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 space-y-0.5">
                              {entry.ipAddresses.length > 0 && (
                                <div>{entry.ipAddresses.join(', ')}</div>
                              )}
                              {entry.cnameTarget && (
                                <div className="text-slate-500 break-all">
                                  CNAME: {entry.cnameTarget}
                                </div>
                              )}
                              {entry.ipAddresses.length === 0 && !entry.cnameTarget && (
                                <span className="text-slate-400">Brak DNS</span>
                              )}
                            </td>

                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              {entry.alive && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSendToEmailScanner(
                                      entry.finalUrl || `https://${entry.hostname}/`
                                    )
                                  }
                                  className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors"
                                >
                                  Skanuj e-maile
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {activeSub.note && <p className="text-[11px] text-slate-500">{activeSub.note}</p>}
              </>
            )}
          </div>
        </section>
      )}

      {/* DPO / IOD & GDPR Privacy */}
      {showDpoPrivacy && dpo && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Inspektor Ochrony Danych (IOD / DPO) i polityka RODO
                </h2>
              </div>
              <span
                className={`text-xs font-medium px-2 py-0.5 rounded border ${
                  dpo.found
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-100 border-slate-200 text-slate-600'
                }`}
              >
                {dpo.found ? 'Wykryto dane IOD / RODO' : 'Brak jawnych wzmianek IOD'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {RECON_DESCRIPTIONS.dpoPrivacySection}
            </p>
          </div>

          <div className="p-5 space-y-4">
            {!dpo.found ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-500">{dpo.note}</p>
                {dpo.privacyUrls.length > 0 && (
                  <div className="pt-2 space-y-1">
                    <div className="text-xs font-medium text-slate-700">
                      Wykryte linki do polityki prywatności / RODO:
                    </div>
                    <ul className="space-y-1">
                      {dpo.privacyUrls.map((u) => (
                        <li key={u}>
                          {isSafeHttpUrl(u) ? (
                            <a
                              href={u}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-mono text-blue-700 hover:underline break-all"
                            >
                              <span>{u}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-xs font-mono text-slate-600">{u}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-blue-700" />
                      <span>Wyznaczony IOD / DPO</span>
                    </div>
                    {dpo.dpoNames.length > 0 ? (
                      <ul className="space-y-1 text-xs font-medium text-slate-900">
                        {dpo.dpoNames.map((name) => (
                          <li key={name}>{name}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500">Nie podano imiennie</p>
                    )}
                  </div>

                  <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-blue-700" />
                      <span>Adresy e-mail IOD / RODO</span>
                    </div>
                    {dpo.dpoEmails.length > 0 ? (
                      <ul className="space-y-1">
                        {dpo.dpoEmails.map((em) => (
                          <li key={em} className="flex items-center justify-between gap-2 text-xs">
                            <a
                              href={`mailto:${em}`}
                              className="font-mono text-blue-700 hover:underline break-all"
                            >
                              {em}
                            </a>
                            <button
                              type="button"
                              onClick={() => onCopy(`dpo:${em}`, em)}
                              className="p-1 text-slate-400 hover:text-slate-900 rounded shrink-0"
                              title="Kopiuj e-mail IOD"
                            >
                              {copiedId === `dpo:${em}` ? (
                                <Check className="w-3 h-3 text-emerald-700" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500">Brak dedykowanego e-maila IOD</p>
                    )}
                  </div>

                  <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-blue-700" />
                      <span>Telefony IOD</span>
                    </div>
                    {dpo.dpoPhones.length > 0 ? (
                      <ul className="space-y-1 text-xs font-mono text-slate-900">
                        {dpo.dpoPhones.map((ph) => (
                          <li key={ph}>{ph}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500">Brak dedykowanego telefonu</p>
                    )}
                  </div>
                </div>

                {dpo.controllerMentions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-800">
                      Administrator Danych Osobowych (ADO)
                    </div>
                    <ul className="space-y-1.5">
                      {dpo.controllerMentions.map((ctrl, idx) => (
                        <li
                          key={idx}
                          className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-3 py-2"
                        >
                          {ctrl}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {dpo.excerpts.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-800">
                      Fragmenty kontekstowe ze strony
                    </div>
                    <div className="space-y-1.5">
                      {dpo.excerpts.map((ex, idx) => (
                        <blockquote
                          key={idx}
                          className="text-xs text-slate-600 border-l-2 border-blue-500 pl-3 py-1 bg-slate-50/60 rounded-r leading-relaxed"
                        >
                          „{ex}”
                        </blockquote>
                      ))}
                    </div>
                  </div>
                )}

                {dpo.privacyUrls.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-800">
                      Dokumenty prywatności / RODO
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {dpo.privacyUrls.map((u) =>
                        isSafeHttpUrl(u) ? (
                          <a
                            key={u}
                            href={u}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-mono text-blue-700 bg-blue-50 border border-blue-200 rounded hover:underline break-all"
                          >
                            <span>{u}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : null
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* GitHub Organizations & Public Repositories */}
      {showGithubIntel && github && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Powiązane organizacje i publiczne repozytoria GitHub
                </h2>
              </div>
              <span
                className={`text-xs font-medium px-2 py-0.5 rounded border ${
                  github.found
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-100 border-slate-200 text-slate-600'
                }`}
              >
                {github.found
                  ? `${github.profiles.length} ${github.profiles.length === 1 ? 'profil' : 'profile'}`
                  : 'Nie znaleziono'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {RECON_DESCRIPTIONS.githubIntelSection}
            </p>
          </div>

          <div className="p-5 space-y-4">
            {!github.found ? (
              <p className="text-xs text-slate-500">
                {github.note || 'Brak powiązanych publicznych kont na GitHubie.'}
              </p>
            ) : (
              github.profiles.map((prof) => (
                <div
                  key={prof.login}
                  className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/40"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {isSafeHttpUrl(prof.profileUrl) ? (
                          <a
                            href={prof.profileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                          >
                            <span>{prof.name || prof.login}</span>
                            <span className="font-mono text-xs text-slate-500">@{prof.login}</span>
                            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                          </a>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                            <span>{prof.name || prof.login}</span>
                            <span className="font-mono text-xs text-slate-500">@{prof.login}</span>
                          </span>
                        )}
                        <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-white border border-slate-200 text-slate-700">
                          {prof.type === 'Organization' ? 'Organizacja' : 'Użytkownik'}
                        </span>
                      </div>
                      {prof.bio && (
                        <p className="text-xs text-slate-600 leading-relaxed">{prof.bio}</p>
                      )}
                      <div className="text-[11px] text-emerald-700 font-medium">
                        {prof.matchReason}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-700 shrink-0">
                      <span>{prof.publicRepos} repozytoriów</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span>{prof.followers} obserwujących</span>
                    </div>
                  </div>

                  {prof.languages.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-500 font-medium mr-1">Języki kodu:</span>
                      {prof.languages.map((lang) => (
                        <span
                          key={lang}
                          className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-slate-700"
                        >
                          {lang}
                        </span>
                      ))}
                    </div>
                  )}

                  {prof.repos.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                      {prof.repos.map((repo) => {
                        const content = (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-semibold text-blue-700 truncate">
                                {repo.name}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                                <Star className="w-3 h-3 text-amber-500" />
                                {repo.stars}
                              </span>
                            </div>
                            {repo.description && (
                              <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                                {repo.description}
                              </p>
                            )}
                            {repo.language && (
                              <div className="text-[10px] font-mono text-slate-500">
                                {repo.language}
                              </div>
                            )}
                          </>
                        );

                        return isSafeHttpUrl(repo.url) ? (
                          <a
                            key={repo.fullName}
                            href={repo.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block p-3 rounded-lg bg-white border border-slate-200 hover:border-blue-300 transition-colors space-y-1"
                          >
                            {content}
                          </a>
                        ) : (
                          <div
                            key={repo.fullName}
                            className="block p-3 rounded-lg bg-white border border-slate-200 space-y-1"
                          >
                            {content}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </>
  );
}
