import {
  Archive,
  Check,
  Copy,
  ExternalLink,
  FileCheck2,
  Globe2,
  Landmark,
  Search,
  ServerCog,
  Smartphone,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DomainReconResult } from '../types.ts';
import { isSafeHttpUrl } from '../utils/export.ts';
import { RECON_DESCRIPTIONS } from '../utils/reconDescriptions.ts';

interface ReconExtendedProps {
  result: DomainReconResult;
  showRegistries: boolean;
  showWayback: boolean;
  showEcosystem: boolean;
  showRdap: boolean;
  showNetwork: boolean;
  showSubdomains: boolean;
}

async function copyPlain(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function ReconExtendedSections({
  result,
  showRegistries,
  showWayback,
  showEcosystem,
  showRdap,
  showNetwork,
  showSubdomains,
}: ReconExtendedProps) {
  const [subQuery, setSubQuery] = useState('');
  const [copiedSubdomains, setCopiedSubdomains] = useState(false);

  const filteredSubdomains = useMemo(() => {
    const q = subQuery.trim().toLowerCase();
    if (!q) return result.ctSubdomains.subdomains;
    return result.ctSubdomains.subdomains.filter((s) => s.toLowerCase().includes(q));
  }, [result.ctSubdomains.subdomains, subQuery]);

  const handleCopySubdomains = async () => {
    if (filteredSubdomains.length === 0) return;
    if (await copyPlain(filteredSubdomains.join('\n'))) {
      setCopiedSubdomains(true);
      window.setTimeout(() => setCopiedSubdomains(false), 1800);
    }
  };

  return (
    <>
      {/* ================================================================= */}
      {/* PUBLIC REGISTRIES (Biała Lista VAT, KRS, VIES)                    */}
      {/* ================================================================= */}
      {showRegistries && (
        <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-slate-500" />
              <h2 className="font-display text-sm font-semibold text-slate-900">
                1B. Publiczne rejestry firmowe (Biała Lista VAT MF, KRS, VIES)
              </h2>
            </div>
            <span className="text-xs text-slate-500">
              Weryfikacja automatyczna na podstawie wykrytych NIP / REGON / KRS / VAT-EU
            </span>
          </div>
          <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
            {RECON_DESCRIPTIONS.registriesSection}
          </p>

          <div className="p-5 space-y-5 text-xs">
            {!result.registries.checked ? (
              <p className="text-slate-600">
                {result.registries.notes[0] ||
                  'Nie wykryto identyfikatorów NIP, REGON, KRS ani VAT-EU do sprawdzenia w rejestrach.'}
              </p>
            ) : (
              <>
                {result.registries.vatList.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Biała Lista VAT (Ministerstwo Finansów)
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.vatWhitelist}
                      </p>
                    </div>
                    <div className="space-y-3">
                      {result.registries.vatList.map((v) => (
                        <div
                          key={v.nip}
                          className="p-4 border border-slate-200 rounded-lg bg-slate-50/40 space-y-2"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900">
                              {v.name}
                              {v.querySource === 'REGON' && (
                                <span className="ml-2 font-mono text-[11px] font-normal text-slate-500">
                                  (wyszukano po REGON)
                                </span>
                              )}
                            </span>
                            <span
                              className={`font-medium ${
                                v.statusVat.toLowerCase().includes('czynny')
                                  ? 'text-emerald-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              Status VAT: {v.statusVat || 'nieznany'}
                            </span>
                          </div>
                          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                            <div>
                              <dt className="text-slate-500">NIP / REGON</dt>
                              <dd className="font-mono text-slate-800 tabular-nums">
                                {v.nip} {v.regon ? `· ${v.regon}` : ''}
                              </dd>
                            </div>
                            {v.krs && (
                              <div>
                                <dt className="text-slate-500">KRS</dt>
                                <dd className="font-mono text-slate-800 tabular-nums">{v.krs}</dd>
                              </div>
                            )}
                            {v.registrationDate && (
                              <div>
                                <dt className="text-slate-500">Data rejestracji VAT</dt>
                                <dd className="font-mono text-slate-800 tabular-nums">
                                  {v.registrationDate}
                                </dd>
                              </div>
                            )}
                            <div>
                              <dt className="text-slate-500">Rachunki firmowe</dt>
                              <dd className="font-mono text-slate-800 tabular-nums">
                                {v.accountNumbersCount}{' '}
                                {v.hasVirtualAccounts ? '(+ wirtualne)' : ''}
                              </dd>
                            </div>
                          </dl>
                          {v.address && (
                            <div className="text-slate-600 pt-1 border-t border-slate-200/70">
                              <span className="text-slate-500">Adres: </span>
                              {v.address}
                            </div>
                          )}
                          {v.representatives && v.representatives.length > 0 && (
                            <div className="text-slate-600 pt-1 border-t border-slate-200/70">
                              <span className="text-slate-500">
                                Reprezentanci / wspólnicy (MF):{' '}
                              </span>
                              <span className="text-slate-800">
                                {v.representatives.join(', ')}
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {result.registries.krsList.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Krajowy Rejestr Sądowy (API Ministerstwa Sprawiedliwości)
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.krsRegistry}
                      </p>
                    </div>
                    <div className="space-y-3">
                      {result.registries.krsList.map((k) => (
                        <div
                          key={k.krs}
                          className="p-4 border border-slate-200 rounded-lg bg-slate-50/40 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-900">{k.name}</span>
                            <span className="font-mono text-slate-600 tabular-nums">
                              KRS {k.krs}
                            </span>
                          </div>
                          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {k.legalForm && (
                              <div>
                                <dt className="text-slate-500">Forma prawna</dt>
                                <dd className="text-slate-800">{k.legalForm}</dd>
                              </div>
                            )}
                            {k.shareCapital && (
                              <div>
                                <dt className="text-slate-500">Kapitał zakładowy</dt>
                                <dd className="font-mono text-slate-800 tabular-nums">
                                  {k.shareCapital}
                                </dd>
                              </div>
                            )}
                            {k.registrationDate && (
                              <div>
                                <dt className="text-slate-500">Data wpisu w KRS</dt>
                                <dd className="font-mono text-slate-800 tabular-nums">
                                  {k.registrationDate}
                                </dd>
                              </div>
                            )}
                            {k.address && (
                              <div>
                                <dt className="text-slate-500">Siedziba</dt>
                                <dd className="text-slate-800">{k.address}</dd>
                              </div>
                            )}
                          </dl>
                          {k.mainPkd && (
                            <div className="text-slate-700">
                              <span className="text-slate-500">PKD przeważające: </span>
                              {k.mainPkd}
                            </div>
                          )}
                          {k.representatives.length > 0 && (
                            <div className="pt-2 border-t border-slate-200/70 space-y-1">
                              <div className="font-medium text-slate-700">
                                Organ reprezentacji / zarząd:
                              </div>
                              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-slate-700">
                                {k.representatives.map((rep, idx) => (
                                  <li key={idx}>
                                    <span className="font-medium text-slate-900">{rep.name}</span>
                                    <span className="text-slate-500"> — {rep.role}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {result.registries.viesList.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        VIES — Weryfikacja VAT-EU (Komisja Europejska)
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.viesRegistry}
                      </p>
                    </div>
                    <div className="space-y-2">
                      {result.registries.viesList.map((v) => (
                        <div
                          key={v.vatCode}
                          className="p-3.5 border border-slate-200 rounded-lg bg-slate-50/40 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5">
                            <div className="font-mono font-semibold text-slate-900">
                              {v.vatCode}
                              {v.name ? ` — ${v.name}` : ''}
                            </div>
                            {v.address && <div className="text-slate-600">{v.address}</div>}
                          </div>
                          <span
                            className={
                              v.valid ? 'font-medium text-emerald-700' : 'font-medium text-red-700'
                            }
                          >
                            {v.valid ? 'Aktywny numer VAT-EU' : 'Nieaktywny / nieprawidłowy'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {result.registries.notes.length > 0 && (
                  <div className="space-y-1 text-slate-500">
                    {result.registries.notes.map((n, idx) => (
                      <p key={idx}>{n}</p>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* ECOSYSTEM (Mobile apps, 3rd-party domains, BIMI) & WAYBACK        */}
      {/* ================================================================= */}
      {(showWayback || showEcosystem) && (
        <div
          className={`grid grid-cols-1 gap-6 ${
            showWayback && showEcosystem ? 'lg:grid-cols-2' : ''
          }`}
        >
          {/* Wayback Machine & Mobile/BIMI */}
          {(showWayback || showEcosystem) && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {showWayback ? (
                    <Archive className="w-4 h-4 text-slate-500" />
                  ) : (
                    <Smartphone className="w-4 h-4 text-slate-500" />
                  )}
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    {showWayback && showEcosystem
                      ? '2B. Historia witryny (Wayback Machine), aplikacje i BIMI'
                      : showWayback
                        ? '2B. Historia witryny (Wayback Machine)'
                        : '2B. Powiązane aplikacje mobilne i BIMI'}
                  </h2>
                </div>
                {showWayback && isSafeHttpUrl(result.wayback.calendarUrl) && (
                  <a
                    href={result.wayback.calendarUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Otwórz kalendarz</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
                {showWayback ? RECON_DESCRIPTIONS.waybackSection : RECON_DESCRIPTIONS.mobileAndBimi}
              </p>

              <div className="p-5 space-y-3 text-xs">
                {showWayback && (
                  <>
                    {!result.wayback.available ? (
                      <p className="text-slate-600">
                        {result.wayback.note || 'Brak dostępnych migawek w Wayback Machine.'}
                      </p>
                    ) : (
                      <dl className="divide-y divide-slate-100">
                        {result.wayback.firstSnapshotDate && (
                          <div className="py-2 flex items-center justify-between gap-3">
                            <dt className="text-slate-500">Najstarsza znana migawka</dt>
                            <dd className="font-mono tabular-nums">
                              {isSafeHttpUrl(result.wayback.firstSnapshotUrl) ? (
                                <a
                                  href={result.wayback.firstSnapshotUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-700 hover:underline inline-flex items-center gap-1"
                                >
                                  <span>{result.wayback.firstSnapshotDate}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                <span className="text-slate-900">
                                  {result.wayback.firstSnapshotDate}
                                </span>
                              )}
                            </dd>
                          </div>
                        )}
                        {result.wayback.latestSnapshotDate && (
                          <div className="py-2 flex items-center justify-between gap-3">
                            <dt className="text-slate-500">Najnowsza migawka</dt>
                            <dd className="font-mono tabular-nums">
                              {isSafeHttpUrl(result.wayback.latestSnapshotUrl) ? (
                                <a
                                  href={result.wayback.latestSnapshotUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-700 hover:underline inline-flex items-center gap-1"
                                >
                                  <span>{result.wayback.latestSnapshotDate}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                <span className="text-slate-900">
                                  {result.wayback.latestSnapshotDate}
                                </span>
                              )}
                            </dd>
                          </div>
                        )}
                      </dl>
                    )}
                  </>
                )}

                {/* BIMI & Mobile apps */}
                {showEcosystem && (
                  <div
                    className={
                      showWayback ? 'pt-3 border-t border-slate-200 space-y-3' : 'space-y-3'
                    }
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>Powiązane aplikacje mobilne i BIMI</span>
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        {RECON_DESCRIPTIONS.mobileAndBimi}
                      </p>
                    </div>

                    <dl className="space-y-2">
                      <div>
                        <dt className="text-slate-500">
                          Aplikacje iOS (apple-app-site-association)
                        </dt>
                        <dd className="font-mono text-slate-800 break-all">
                          {result.ecosystem.iosAppIds.length > 0
                            ? result.ecosystem.iosAppIds.join(', ')
                            : 'Brak zadeklarowanych aplikacji iOS'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">Aplikacje Android (assetlinks.json)</dt>
                        <dd className="font-mono text-slate-800 break-all">
                          {result.ecosystem.androidPackages.length > 0
                            ? result.ecosystem.androidPackages.join(', ')
                            : 'Brak zadeklarowanych aplikacji Android'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500">DNS BIMI (logo marki w poczcie)</dt>
                        <dd className="font-mono text-slate-800 break-all">
                          {result.ecosystem.bimi.found ? (
                            <div className="space-y-0.5">
                              <div>{result.ecosystem.bimi.record}</div>
                              {result.ecosystem.bimi.logoUrl &&
                                isSafeHttpUrl(result.ecosystem.bimi.logoUrl) && (
                                  <a
                                    href={result.ecosystem.bimi.logoUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-blue-700 hover:underline inline-flex items-center gap-1"
                                  >
                                    <span>Logo SVG</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                            </div>
                          ) : (
                            'Brak rekordu default._bimi'
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Third-party external domains */}
          {showEcosystem && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  2C. Zewnętrzne domeny i usługi na stronie ({result.ecosystem.thirdPartyDomains.length})
                </h2>
              </div>
            </div>
            <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
              {RECON_DESCRIPTIONS.thirdPartyDomains}
            </p>

            <div className="p-5 text-xs">
              {result.ecosystem.thirdPartyDomains.length === 0 ? (
                <p className="text-slate-500">
                  Strona nie ładuje zasobów z zewnętrznych domen w statycznym kodzie HTML.
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2 px-3 font-medium">Domena zewnętrzna</th>
                        <th className="py-2 px-3 font-medium">Kategoria</th>
                        <th className="py-2 px-3 font-medium text-right">Odwołania</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.ecosystem.thirdPartyDomains.map((d) => (
                        <tr key={d.hostname}>
                          <td className="py-2 px-3 font-mono text-slate-800 break-all">
                            {d.hostname}
                          </td>
                          <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                            {d.category}
                          </td>
                          <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-600">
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
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* RDAP / WHOIS DOMAIN & IP / ASN / PTR                              */}
      {/* ================================================================= */}
      {(showRdap || showNetwork) && (
        <div
          className={`grid grid-cols-1 gap-6 ${showRdap && showNetwork ? 'lg:grid-cols-2' : ''}`}
        >
          {/* RDAP Domain */}
          {showRdap && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  4C. RDAP / WHOIS domeny
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-500">{result.apexDomain}</span>
            </div>
            <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
              {RECON_DESCRIPTIONS.rdapSection}
            </p>

            <div className="p-5 text-xs space-y-3">
              {!result.rdapDomain.available ? (
                <p className="text-slate-600">
                  {result.rdapDomain.note || 'Brak publicznych danych RDAP dla tej domeny.'}
                </p>
              ) : (
                <dl className="divide-y divide-slate-100">
                  {result.rdapDomain.registrar && (
                    <div className="py-2 grid grid-cols-3 gap-2">
                      <dt className="text-slate-500">Rejestrator</dt>
                      <dd className="col-span-2 font-medium text-slate-900">
                        {result.rdapDomain.registrar}
                      </dd>
                    </div>
                  )}
                  {result.rdapDomain.organization && (
                    <div className="py-2 grid grid-cols-3 gap-2">
                      <dt className="text-slate-500">Organizacja (abonent)</dt>
                      <dd className="col-span-2 font-medium text-slate-900">
                        {result.rdapDomain.organization}
                      </dd>
                    </div>
                  )}
                  {result.rdapDomain.createdAt && (
                    <div className="py-2 grid grid-cols-3 gap-2">
                      <dt className="text-slate-500">Data rejestracji</dt>
                      <dd className="col-span-2 font-mono tabular-nums text-slate-800">
                        {result.rdapDomain.createdAt.slice(0, 10)}
                      </dd>
                    </div>
                  )}
                  {result.rdapDomain.updatedAt && (
                    <div className="py-2 grid grid-cols-3 gap-2">
                      <dt className="text-slate-500">Ostatnia zmiana</dt>
                      <dd className="col-span-2 font-mono tabular-nums text-slate-800">
                        {result.rdapDomain.updatedAt.slice(0, 10)}
                      </dd>
                    </div>
                  )}
                  {result.rdapDomain.expiresAt && (
                    <div className="py-2 grid grid-cols-3 gap-2">
                      <dt className="text-slate-500">Data wygaśnięcia</dt>
                      <dd className="col-span-2 font-mono tabular-nums text-slate-800">
                        {result.rdapDomain.expiresAt.slice(0, 10)}
                      </dd>
                    </div>
                  )}
                  {result.rdapDomain.dnssecSigned !== null && (
                    <div className="py-2 grid grid-cols-3 gap-2">
                      <dt className="text-slate-500">DNSSEC</dt>
                      <dd className="col-span-2 font-medium text-slate-800">
                        {result.rdapDomain.dnssecSigned ? 'Podpisana (aktywny)' : 'Niepodpisana'}
                      </dd>
                    </div>
                  )}
                  {result.rdapDomain.statuses.length > 0 && (
                    <div className="py-2 grid grid-cols-3 gap-2">
                      <dt className="text-slate-500">Statusy domeny</dt>
                      <dd className="col-span-2 font-mono text-[11px] text-slate-700 break-words">
                        {result.rdapDomain.statuses.join(', ')}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          </div>
          )}

          {/* IP Owner / ASN / PTR */}
          {showNetwork && (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ServerCog className="w-4 h-4 text-slate-500" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  4D. Sieć, właściciel IP (ASN) i Reverse DNS (PTR)
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-500">{result.network.primaryIp}</span>
            </div>
            <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
              {RECON_DESCRIPTIONS.networkSection}
            </p>

            <div className="p-5 text-xs">
              <dl className="divide-y divide-slate-100">
                <div className="py-2 grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Główny adres IP</dt>
                  <dd className="col-span-2 font-mono text-slate-900">
                    {result.network.primaryIp}
                  </dd>
                </div>
                {result.network.asn && (
                  <div className="py-2 grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">Numer ASN</dt>
                    <dd className="col-span-2 font-mono font-medium text-slate-900">
                      {result.network.asn}
                      {result.network.registry ? ` (${result.network.registry})` : ''}
                    </dd>
                  </div>
                )}
                {result.network.asnOrg && (
                  <div className="py-2 grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">Operator / Hosting</dt>
                    <dd className="col-span-2 font-medium text-slate-900">
                      {result.network.asnOrg}
                    </dd>
                  </div>
                )}
                {result.network.netName && (
                  <div className="py-2 grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">Nazwa sieci (RDAP)</dt>
                    <dd className="col-span-2 font-mono text-slate-800">
                      {result.network.netName}
                    </dd>
                  </div>
                )}
                {result.network.cidr && (
                  <div className="py-2 grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">Prefiks BGP / CIDR</dt>
                    <dd className="col-span-2 font-mono text-slate-800">{result.network.cidr}</dd>
                  </div>
                )}
                {result.network.country && (
                  <div className="py-2 grid grid-cols-3 gap-2">
                    <dt className="text-slate-500">Kraj rejestracji IP</dt>
                    <dd className="col-span-2 font-mono text-slate-800">
                      {result.network.country}
                    </dd>
                  </div>
                )}
                <div className="py-2 grid grid-cols-3 gap-2">
                  <dt className="text-slate-500">Reverse DNS (PTR)</dt>
                  <dd className="col-span-2 font-mono text-slate-800 break-all">
                    {result.network.ptrRecords.length > 0
                      ? result.network.ptrRecords.join(', ')
                      : 'Brak rekordu PTR'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* CERTIFICATE TRANSPARENCY (crt.sh) — SUBDOMAINS                    */}
      {/* ================================================================= */}
      {showSubdomains && (
        <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="font-display text-sm font-semibold text-slate-900">
                5. Subdomeny z Certificate Transparency (crt.sh)
              </h2>
              {result.ctSubdomains.available && (
                <p className="text-xs text-slate-500 tabular-nums">
                  Wykryto {result.ctSubdomains.totalUniqueSubdomains} unikalnych nazw z{' '}
                  {result.ctSubdomains.totalCertificates} wpisów certyfikatów
                  {result.ctSubdomains.earliestCertDate
                    ? ` (${result.ctSubdomains.earliestCertDate} — ${result.ctSubdomains.latestCertDate})`
                    : ''}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {result.ctSubdomains.subdomains.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopySubdomains}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                >
                  {copiedSubdomains ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Skopiowano</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                      <span>Kopiuj listę ({filteredSubdomains.length})</span>
                    </>
                  )}
                </button>
              )}
              {isSafeHttpUrl(result.ctSubdomains.sourceUrl) && (
                <a
                  href={result.ctSubdomains.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-md hover:bg-blue-50/40"
                >
                  <span>Zobacz w crt.sh</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
          <p className="px-5 py-2.5 text-xs text-slate-600 bg-blue-50/40 border-b border-slate-200/80 leading-relaxed">
            {RECON_DESCRIPTIONS.ctSubdomainsSection}
          </p>

          <div className="p-5 space-y-4 text-xs">
            {!result.ctSubdomains.available ? (
              <p className="text-slate-600">
                {result.ctSubdomains.note || 'Nie udało się pobrać danych z crt.sh.'}
              </p>
            ) : result.ctSubdomains.subdomains.length === 0 ? (
              <p className="text-slate-500">
                Brak zapisanych subdomen w logach Certificate Transparency dla{' '}
                <span className="font-mono">{result.ctSubdomains.queriedDomain}</span>.
              </p>
            ) : (
              <>
                <div className="relative max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={subQuery}
                    onChange={(e) => setSubQuery(e.target.value)}
                    placeholder="Filtruj subdomeny (np. mail, api, sklep)..."
                    aria-label="Filtruj subdomeny"
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg max-h-72 overflow-y-auto">
                  {filteredSubdomains.length === 0 ? (
                    <p className="text-slate-500">Brak subdomen pasujących do filtra.</p>
                  ) : (
                    <ul className="font-mono text-[11px] text-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5">
                      {filteredSubdomains.map((sub) => (
                        <li key={sub} className="truncate" title={sub}>
                          {sub}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
