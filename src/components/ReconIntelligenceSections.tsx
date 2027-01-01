import {
  AlertTriangle,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  CreditCard,
  ExternalLink,
  FileSpreadsheet,
  GitBranch,
  Globe,
  History,
  Landmark,
  MailCheck,
  MapPin,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { useMemo } from 'react';
import type { DomainReconResult, SavedReconRecord } from '../types.ts';
import { isSafeHttpUrl } from '../utils/export.ts';
import { RECON_DESCRIPTIONS } from '../utils/reconDescriptions.ts';

interface ReconIntelligenceSectionsProps {
  result: DomainReconResult;
  allReconHistory: SavedReconRecord[];
  showBankingAndLegal: boolean;
  showCommsAndTeam: boolean;
  showTlsAndMailAudit: boolean;
  showCloudAndCms: boolean;
  showOfficeAndExif: boolean;
  showReverseOsint: boolean;
  copiedId: string | null;
  onCopy: (id: string, value: string) => void;
  onSendToEmailScanner: (url: string) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ReconIntelligenceSections({
  result,
  allReconHistory,
  showBankingAndLegal,
  showCommsAndTeam,
  showTlsAndMailAudit,
  showCloudAndCms,
  showOfficeAndExif,
  showReverseOsint,
  copiedId,
  onCopy,
  onSendToEmailScanner,
}: ReconIntelligenceSectionsProps) {
  const banking = result.bankingAndLegal;
  const comms = result.commsAndTeam;
  const mailTls = result.tlsAndMailAudit;
  const cloudCms = result.cloudAndCms;
  const officeExif = result.officeAndExif;
  const reverse = result.reverseOsint;

  // Cross-domain local history pivots (shared IP, GTM/GA4/Pixel, NIP/KRS, Favicon mmh3)
  const localPivots = useMemo(() => {
    const out: Array<{
      reason: string;
      sharedValue: string;
      domains: string[];
    }> = [];
    const selfHost = (result.hostname || '').toLowerCase();
    const others = allReconHistory.filter(
      (r) => (r.result.hostname || '').toLowerCase() !== selfHost
    );
    if (others.length === 0) return out;

    const addPivot = (reason: string, sharedValue: string, domains: string[]) => {
      if (domains.length > 0) {
        out.push({ reason, sharedValue, domains: Array.from(new Set(domains)) });
      }
    };

    // 1. Shared IP
    const myIp = result.network?.primaryIp;
    if (myIp) {
      const matched = others
        .filter((r) => r.result.network?.primaryIp === myIp)
        .map((r) => r.result.hostname);
      addPivot('Wspólny adres IP', myIp, matched);
    }

    // 2. Shared NIP
    for (const nip of result.business?.identifiers?.nip || []) {
      const matched = others
        .filter((r) => (r.result.business?.identifiers?.nip || []).includes(nip))
        .map((r) => r.result.hostname);
      addPivot('Wspólny NIP', nip, matched);
    }

    // 3. Shared Tracking IDs (GTM, GA4, Pixel, AdSense)
    for (const tr of result.saasAndTracking?.trackingIds || []) {
      const matched = others
        .filter((r) =>
          (r.result.saasAndTracking?.trackingIds || []).some(
            (x) => x.provider === tr.provider && x.id === tr.id
          )
        )
        .map((r) => r.result.hostname);
      addPivot(`Wspólny kod ${tr.provider}`, tr.id, matched);
    }

    // 4. Shared Favicon MurmurHash3
    const myFav = result.saasAndTracking?.favicon?.mmh3;
    if (myFav !== null && myFav !== undefined) {
      const matched = others
        .filter((r) => r.result.saasAndTracking?.favicon?.mmh3 === myFav)
        .map((r) => r.result.hostname);
      addPivot('Identyczny hash Favicon (mmh3)', String(myFav), matched);
    }

    return out;
  }, [result, allReconHistory]);

  return (
    <>
      {/* 1. Banking (IBAN/NRB + White List), BDO, Legal, E-Commerce & BIP/Grants */}
      {showBankingAndLegal && banking && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Rachunki IBAN, BDO, regulaminy, e-commerce i BIP / dotacje
                </h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {banking.bankAccounts.length} kont · {banking.paymentGateways.length} bramek ·{' '}
                {banking.shippingProviders.length} kurierów
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {RECON_DESCRIPTIONS.bankingAndLegalSection}
            </p>
          </div>

          <div className="p-5 space-y-5">
            {/* Bank Accounts Table */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                Wykryte rachunki bankowe (NRB / IBAN) i weryfikacja z Białą Listą VAT
              </div>
              {banking.bankAccounts.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nie znaleziono numerów rachunków bankowych na przeskanowanych podstronach.
                </p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2 px-3">Numer rachunku (IBAN / NRB)</th>
                        <th className="py-2 px-3">Bank</th>
                        <th className="py-2 px-3">Biała Lista VAT</th>
                        <th className="py-2 px-3 text-right">Akcja</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {banking.bankAccounts.map((acc) => (
                        <tr key={acc.compact} className="hover:bg-slate-50/60">
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {acc.formatted}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{acc.bankName}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {acc.matchedWhiteList ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Potwierdzony (NIP {acc.matchedNip})
                              </span>
                            ) : (
                              <span className="text-slate-500">
                                Suma MOD-97 OK · niepotwierdzony w MF
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => onCopy(`iban-${acc.compact}`, acc.formatted)}
                              className="inline-flex items-center gap-1 text-slate-500 hover:text-blue-700 transition-colors"
                              aria-label={`Kopiuj numer konta ${acc.formatted}`}
                            >
                              {copiedId === `iban-${acc.compact}` ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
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

            {/* Legal details: BDO, Court, Share capital, Licenses */}
            {(banking.bdoNumbers.length > 0 ||
              banking.shareCapital.length > 0 ||
              banking.courtMentions.length > 0 ||
              banking.licenseMentions.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 text-xs">
                {banking.bdoNumbers.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-700">Numer rejestrowy BDO</div>
                    <div className="flex flex-wrap gap-2 font-mono tabular-nums text-slate-900">
                      {banking.bdoNumbers.map((bdo) => (
                        <span key={bdo} className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200">
                          {bdo}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {banking.shareCapital.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-semibold text-slate-700">Kapitał zakładowy (z regulaminu / noty)</div>
                    <ul className="space-y-1 text-slate-700">
                      {banking.shareCapital.map((cap, i) => (
                        <li key={i}>{cap}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {banking.courtMentions.length > 0 && (
                  <div className="space-y-1 md:col-span-2">
                    <div className="font-semibold text-slate-700">Sąd rejestrowy</div>
                    <ul className="space-y-1 text-slate-700">
                      {banking.courtMentions.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {banking.licenseMentions.length > 0 && (
                  <div className="space-y-1 md:col-span-2">
                    <div className="font-semibold text-slate-700">Nadzór, zezwolenia i licencje (KNF / URE / rejestry)</div>
                    <ul className="space-y-1 text-slate-700">
                      {banking.licenseMentions.map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* E-commerce: Payment Gateways & Shipping */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 text-xs">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                  <span>Wykryte bramki i metody płatności</span>
                </div>
                {banking.paymentGateways.length === 0 ? (
                  <p className="text-slate-500">Nie wykryto typowych bramek e-commerce.</p>
                ) : (
                  <p className="text-slate-800 leading-relaxed">
                    {banking.paymentGateways.map((g) => g.name).join(' · ')}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <Truck className="w-3.5 h-3.5 text-slate-500" />
                  <span>Firmy kurierskie i dostawa</span>
                </div>
                {banking.shippingProviders.length === 0 ? (
                  <p className="text-slate-500">Nie wykryto sygnatur operatorów logistycznych.</p>
                ) : (
                  <p className="text-slate-800 leading-relaxed">
                    {banking.shippingProviders.map((s) => s.name).join(' · ')}
                  </p>
                )}
              </div>
            </div>

            {/* BIP, Public Procurement & EU Grants */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5 text-xs">
              <div className="font-semibold text-slate-700">
                BIP, zamówienia publiczne i dotacje UE
              </div>

              {banking.bipAndGrants.bipUrls.length > 0 && (
                <div className="space-y-1">
                  <div className="text-slate-500">Wykryte linki BIP:</div>
                  <div className="flex flex-wrap gap-2">
                    {banking.bipAndGrants.bipUrls
                      .filter((u) => isSafeHttpUrl(u))
                      .map((u) => (
                        <a
                          key={u}
                          href={u}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline font-mono text-[11px]"
                        >
                          <span className="truncate max-w-xs">{u}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ))}
                  </div>
                </div>
              )}

              {banking.bipAndGrants.procurementLinks.length > 0 && (
                <div className="space-y-1">
                  <div className="text-slate-500">Linki do postępowań i platform zakupowych:</div>
                  <div className="flex flex-wrap gap-2">
                    {banking.bipAndGrants.procurementLinks
                      .filter((l) => isSafeHttpUrl(l.url))
                      .map((l) => (
                        <a
                          key={l.url}
                          href={l.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-blue-700 hover:border-blue-300"
                        >
                          <span>{l.platform}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                  </div>
                </div>
              )}

              {banking.bipAndGrants.grantMentions.length > 0 && (
                <div className="space-y-1">
                  <div className="text-slate-500">Wzmianki o dofinansowaniu / Funduszach UE:</div>
                  <ul className="space-y-1 text-slate-700 list-disc pl-4">
                    {banking.bipAndGrants.grantMentions.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                </div>
              )}

              {banking.bipAndGrants.lookupLinks.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-slate-500">Szybkie sprawdzenie w bazach publicznych:</span>
                  {banking.bipAndGrants.lookupLinks
                    .filter((l) => isSafeHttpUrl(l.url))
                    .map((l) => (
                      <a
                        key={l.label}
                        href={l.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50/70 border border-blue-200 rounded-md hover:bg-blue-100 transition-colors"
                      >
                        <span>{l.label}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 2. Messengers, Booking/Support & Team Structure */}
      {showCommsAndTeam && comms && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Komunikatory, rezerwacje, wsparcie i struktura zespołu
                </h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {comms.messengers.length} komunikatorów · {comms.bookingAndSupport.length} systemów ·{' '}
                {comms.teamMembers.length} osób
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {RECON_DESCRIPTIONS.commsAndTeamSection}
            </p>
          </div>

          <div className="p-5 space-y-5 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Messengers */}
              <div className="space-y-2">
                <div className="font-semibold text-slate-700">Wykryte komunikatory</div>
                {comms.messengers.length === 0 ? (
                  <p className="text-slate-500">
                    Brak linków WhatsApp, Telegram, Signal, Discord, Messenger lub Teams.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {comms.messengers.map((msg, idx) => (
                      <div
                        key={`${msg.platform}-${msg.handle}-${idx}`}
                        className="px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800">{msg.platform}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="font-mono text-slate-600 break-all">{msg.handle}</span>
                        </div>
                        {isSafeHttpUrl(msg.url) && (
                          <a
                            href={msg.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-700 hover:underline shrink-0 inline-flex items-center gap-1"
                          >
                            <span>Otwórz</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Booking, Helpdesk & Live Chat */}
              <div className="space-y-2">
                <div className="font-semibold text-slate-700">
                  Systemy rezerwacji, kalendarze i wsparcie klienta
                </div>
                {comms.bookingAndSupport.length === 0 ? (
                  <p className="text-slate-500">
                    Nie wykryto Calendly, Booksy, ZnanyLekarz, Zendesk, Intercom ani widżetów czatu.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {comms.bookingAndSupport.map((sys) => (
                      <div
                        key={sys.name}
                        className="px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800">{sys.name}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="text-slate-500">{sys.category}</span>
                        </div>
                        {isSafeHttpUrl(sys.url) && (
                          <a
                            href={sys.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-700 hover:underline shrink-0 inline-flex items-center gap-1"
                          >
                            <span>Link</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Physical addresses with Maps links */}
            {result.business.addresses.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <MapPin className="w-3.5 h-3.5 text-slate-500" />
                  <span>Wykryte adresy fizyczne — podgląd na mapie</span>
                </div>
                <div className="space-y-1.5">
                  {result.business.addresses.slice(0, 6).map((addr, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 py-1.5 px-3 rounded-lg bg-slate-50/70 border border-slate-200/80"
                    >
                      <span className="text-slate-800">{addr}</span>
                      <div className="flex items-center gap-3 shrink-0">
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-700 hover:underline inline-flex items-center gap-1"
                        >
                          <span>Google Maps</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(addr)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-700 hover:underline inline-flex items-center gap-1"
                        >
                          <span>OpenStreetMap</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Team Structure Table */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                <Users className="w-3.5 h-3.5 text-slate-500" />
                <span>Wykryta struktura zespołu i osoby kontaktowe</span>
              </div>
              {comms.teamMembers.length === 0 ? (
                <p className="text-slate-500">
                  Nie wykryto ustrukturyzowanych wizytówek zespołu (osób ze stanowiskiem lub danymi kontaktowymi).
                </p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2 px-3">Imię i nazwisko</th>
                        <th className="py-2 px-3">Stanowisko / rola</th>
                        <th className="py-2 px-3">E-mail / Telefon</th>
                        <th className="py-2 px-3">Profil</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {comms.teamMembers.map((member) => (
                        <tr key={member.name} className="hover:bg-slate-50/60">
                          <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                            {member.name}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{member.role || '—'}</td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-700">
                            {[member.email, member.phone].filter(Boolean).join(' · ') || '—'}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {isSafeHttpUrl(member.linkedinUrl) ? (
                              <a
                                href={member.linkedinUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-700 hover:underline inline-flex items-center gap-1"
                              >
                                <span>LinkedIn</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 3. Mail Deliverability Audit (A+..F, SPF Lookups, BIMI SVG) & TLS / HSTS Preload */}
      {showTlsAndMailAudit && mailTls && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MailCheck className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Audyt dostarczalności poczty (Ocena A–F, BIMI) i protokołów TLS / HSTS Preload
                </h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-600">
                Ocena poczty: <strong className="text-slate-900">{mailTls.mailDeliverability.grade}</strong> (
                {mailTls.mailDeliverability.score}/100)
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {RECON_DESCRIPTIONS.tlsAndMailAuditSection}
            </p>
          </div>

          <div className="p-5 space-y-5 text-xs">
            {/* Mail Deliverability Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-[11px] text-slate-500">Ocena dostarczalności</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span
                    className={`font-display text-2xl font-bold tabular-nums ${
                      mailTls.mailDeliverability.score >= 80
                        ? 'text-emerald-700'
                        : mailTls.mailDeliverability.score >= 52
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }`}
                  >
                    {mailTls.mailDeliverability.grade}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-500">
                    {mailTls.mailDeliverability.score}/100 pkt
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-[11px] text-slate-500">Zapytania DNS w SPF</div>
                <div className="mt-1 font-mono text-lg font-bold tabular-nums">
                  <span
                    className={
                      mailTls.mailDeliverability.spfExceedsLimit
                        ? 'text-red-700'
                        : mailTls.mailDeliverability.spfPresent
                          ? 'text-slate-900'
                          : 'text-slate-400'
                    }
                  >
                    {mailTls.mailDeliverability.spfLookupCount}/10
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {mailTls.mailDeliverability.spfAllMechanism}
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-[11px] text-slate-500">Polityka DMARC / DKIM</div>
                <div className="mt-1 font-mono text-sm font-bold text-slate-900">
                  p={mailTls.mailDeliverability.dmarcPolicy}
                </div>
                <div className="text-[11px] text-slate-500">
                  DKIM: {mailTls.mailDeliverability.dkimCount} sel. · MTA-STS:{' '}
                  {mailTls.mailDeliverability.mtaStsMode}
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <div className="text-[11px] text-slate-500">Logo poczty BIMI SVG</div>
                <div className="mt-1 font-semibold text-slate-900">
                  {mailTls.mailDeliverability.bimiSvg.svgValid
                    ? 'Zweryfikowany SVG'
                    : mailTls.mailDeliverability.bimiSvg.found
                      ? 'Wykryty rekord'
                      : 'Brak BIMI'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {mailTls.mailDeliverability.bimiSvg.hasVmc
                    ? 'Certyfikat VMC obecny'
                    : mailTls.mailDeliverability.bimiSvg.found
                      ? 'Bez certyfikatu VMC'
                      : 'Brak logo marki'}
                </div>
              </div>
            </div>

            {/* BIMI Logo link if present */}
            {mailTls.mailDeliverability.bimiSvg.found &&
              isSafeHttpUrl(mailTls.mailDeliverability.bimiSvg.logoUrl) && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50/70 border border-slate-200">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-slate-800">Adres logo marki BIMI (SVG)</div>
                    <div className="font-mono text-[11px] text-slate-600 truncate">
                      {mailTls.mailDeliverability.bimiSvg.logoUrl}
                    </div>
                  </div>
                  <a
                    href={mailTls.mailDeliverability.bimiSvg.logoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline shrink-0"
                  >
                    <span>Otwórz SVG ({formatBytes(mailTls.mailDeliverability.bimiSvg.sizeBytes)})</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

            {/* Actionable Polish Recommendations */}
            {mailTls.mailDeliverability.recommendations.length > 0 && (
              <div className="space-y-2">
                <div className="font-semibold text-slate-700">Diagnoza i rekomendacje pocztowe</div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {mailTls.mailDeliverability.recommendations.map((rec, i) => (
                    <div key={i} className="px-3.5 py-2.5 flex items-start gap-2.5">
                      {rec.severity === 'ok' ? (
                        <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : rec.severity === 'warn' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-0.5">
                        <div className="font-semibold text-slate-900">{rec.title}</div>
                        <p className="text-slate-600 leading-relaxed">{rec.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TLS Protocols, Key Strength, HTTP/2, HTTP/3 & HSTS Preload */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="font-semibold text-slate-700">
                Audyt protokołów szyfrowania TLS, HTTP/2–3 i listy HSTS Preload
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {mailTls.tlsAudit.supportedProtocols.length === 0 ? (
                    <div className="p-3 text-slate-500">
                      Brak danych protokołów TLS (np. tryb ręczny lub brak portu HTTPS).
                    </div>
                  ) : (
                    mailTls.tlsAudit.supportedProtocols.map((p) => (
                      <div key={p.version} className="px-3 py-2 flex items-center justify-between">
                        <span className="font-mono font-medium text-slate-800">{p.version}</span>
                        {p.supported ? (
                          p.deprecated ? (
                            <span className="font-semibold text-red-700">
                              AKCEPTUJE (przestarzały — wyłącz!)
                            </span>
                          ) : (
                            <span className="font-semibold text-emerald-700">Obsługiwany (OK)</span>
                          )
                        ) : (
                          <span className="text-slate-500">
                            {p.deprecated ? 'Wyłączony (bezpiecznie)' : 'Nieobsługiwany'}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Klucz publiczny i łańcuch</span>
                    <span className="font-mono text-slate-900 text-right">
                      {mailTls.tlsAudit.keyType || '—'}
                      {mailTls.tlsAudit.chainLength > 0
                        ? ` · łańcuch: ${mailTls.tlsAudit.chainLength}`
                        : ''}
                    </span>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">HTTP/2 (ALPN) i HTTP/3 (Alt-Svc)</span>
                    <span className="font-mono text-slate-900">
                      HTTP/2: {mailTls.tlsAudit.http2Supported ? 'TAK' : 'NIE'} · HTTP/3:{' '}
                      {mailTls.tlsAudit.http3Advertised ? 'TAK' : 'NIE'}
                    </span>
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">HSTS Preload (hstspreload.org)</span>
                    <span className="font-mono text-slate-900">
                      {mailTls.tlsAudit.hstsPreload.checked
                        ? mailTls.tlsAudit.hstsPreload.status === 'preloaded'
                          ? 'Preloaded (na liście przeglądarek)'
                          : mailTls.tlsAudit.hstsPreload.status
                        : 'Nie sprawdzono'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 4. Cloud Resources, Exposed Endpoints, CMS (WP) & JS Libraries */}
      {showCloudAndCms && cloudCms && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Zasoby chmurowe, otwarte punkty końcowe, CMS i wersje bibliotek JS
                </h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {cloudCms.cloudResources.length} chmura · {cloudCms.exposedEndpoints.length} API/well-known ·{' '}
                {cloudCms.cmsProfile.plugins.length} wtyczek CMS
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {RECON_DESCRIPTIONS.cloudAndCmsSection}
            </p>
          </div>

          <div className="p-5 space-y-5 text-xs">
            {/* Cloud Buckets & Backends */}
            <div className="space-y-2">
              <div className="font-semibold text-slate-700">
                Wykryte zasoby chmurowe (AWS S3, Azure Blob, GCS, Firebase, Supabase, R2)
              </div>
              {cloudCms.cloudResources.length === 0 ? (
                <p className="text-slate-500">
                  Nie wykryto bezpośrednich odwołań do bucketów chmurowych ani baz Firebase/Supabase w kodzie strony.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {cloudCms.cloudResources.map((c) => (
                    <div
                      key={`${c.provider}-${c.resource}`}
                      className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900">{c.provider}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-mono text-[11px] text-slate-700 break-all">
                          {c.resource}
                        </span>
                      </div>
                      {isSafeHttpUrl(c.url) && (
                        <a
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-700 hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          <span>Sprawdź</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Public API / Well-Known / Source Maps */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="font-semibold text-slate-700">
                Publiczne punkty końcowe API, pliki well-known i Source Maps
              </div>
              {cloudCms.exposedEndpoints.length === 0 ? (
                <p className="text-slate-500">
                  Nie wykryto publicznych plików OpenAPI/Swagger, GraphQL, .js.map, nostr.json ani atproto-did.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {cloudCms.exposedEndpoints.map((ep) => (
                    <div
                      key={ep.url}
                      className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{ep.label}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500">{ep.category}</span>
                        </div>
                        <div className="text-slate-600">{ep.detail}</div>
                      </div>
                      {isSafeHttpUrl(ep.url) && (
                        <a
                          href={ep.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-[11px] text-blue-700 hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          <span>Otwórz</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* CMS Profile (WordPress themes & plugins) + JS Libraries */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-slate-100">
              <div className="space-y-2">
                <div className="font-semibold text-slate-700">Profil CMS, motywy i wtyczki</div>
                {!cloudCms.cmsProfile.cmsName &&
                cloudCms.cmsProfile.themes.length === 0 &&
                cloudCms.cmsProfile.plugins.length === 0 ? (
                  <p className="text-slate-500">
                    Nie wykryto jawnych ścieżek wtyczek/motywów CMS (WordPress/Joomla/PrestaShop).
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {cloudCms.cmsProfile.cmsName && (
                      <div className="text-slate-800">
                        CMS:{' '}
                        <strong className="text-slate-900">
                          {cloudCms.cmsProfile.cmsName}
                          {cloudCms.cmsProfile.cmsVersion
                            ? ` ${cloudCms.cmsProfile.cmsVersion}`
                            : ''}
                        </strong>
                      </div>
                    )}
                    {cloudCms.cmsProfile.themes.length > 0 && (
                      <div className="text-slate-700">
                        Motywy:{' '}
                        <span className="font-mono text-[11px]">
                          {cloudCms.cmsProfile.themes.join(', ')}
                        </span>
                      </div>
                    )}
                    {cloudCms.cmsProfile.plugins.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-slate-500">
                          Wykryte wtyczki ({cloudCms.cmsProfile.plugins.length}):
                        </div>
                        <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                          {cloudCms.cmsProfile.plugins.map((pl) => (
                            <div
                              key={pl.slug}
                              className="px-2.5 py-1.5 flex items-center justify-between font-mono text-[11px]"
                            >
                              <span className="text-slate-800">{pl.slug}</span>
                              <span className="text-slate-500">{pl.version || '—'}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-slate-700">
                  Wykryte wersje bibliotek JS i ostrzeżenia
                </div>
                {cloudCms.jsLibraries.length === 0 ? (
                  <p className="text-slate-500">
                    Nie wykryto jawnych numerów wersji bibliotek frontendowych w nazwach zasobów.
                  </p>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {cloudCms.jsLibraries.map((lib) => (
                      <div key={lib.name} className="px-3 py-2 space-y-0.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">{lib.name}</span>
                          <span className="font-mono text-slate-700">v{lib.version}</span>
                        </div>
                        {lib.outdatedWarning && (
                          <div className="text-[11px] text-amber-700 flex items-start gap-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>{lib.outdatedWarning}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 5. Office Document Metadata (DOCX/XLSX/PPTX) & Image EXIF */}
      {showOfficeAndExif && officeExif && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Metadane dokumentów Office (DOCX, XLSX, PPTX) i zdjęć EXIF
                </h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {officeExif.officeDocs.length} plików Office · {officeExif.exifImages.length} zdjęć z EXIF
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {RECON_DESCRIPTIONS.officeAndExifSection}
            </p>
          </div>

          <div className="p-5 space-y-5 text-xs">
            {/* Office Docs */}
            <div className="space-y-2">
              <div className="font-semibold text-slate-700">
                Publiczne dokumenty Word / Excel / PowerPoint (znaleziono linków:{' '}
                {officeExif.officeUrlsFound})
              </div>
              {officeExif.officeDocs.length === 0 ? (
                <p className="text-slate-500">
                  Nie odnaleziono na przeskanowanych stronach publicznych plików .docx, .xlsx ani .pptx z metadanymi.
                </p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2 px-3">Plik</th>
                        <th className="py-2 px-3">Autor / Edytor</th>
                        <th className="py-2 px-3">Firma / Program</th>
                        <th className="py-2 px-3">Daty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {officeExif.officeDocs.map((doc) => (
                        <tr key={doc.url} className="hover:bg-slate-50/60">
                          <td className="py-2 px-3">
                            {isSafeHttpUrl(doc.url) ? (
                              <a
                                href={doc.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono text-blue-700 hover:underline inline-flex items-center gap-1"
                              >
                                <span>{doc.fileName}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="font-mono text-slate-800">{doc.fileName}</span>
                            )}
                            <div className="text-[11px] text-slate-500">
                              {doc.format} · {formatBytes(doc.fileSizeBytes)}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-slate-800">
                            <div>{doc.creator || '—'}</div>
                            {doc.lastModifiedBy && doc.lastModifiedBy !== doc.creator && (
                              <div className="text-[11px] text-slate-500">
                                Ost. edycja: {doc.lastModifiedBy}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-700">
                            {[doc.company, doc.application].filter(Boolean).join(' · ') || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] tabular-nums text-slate-600">
                            {doc.created || doc.modified || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* EXIF Images */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                <Camera className="w-3.5 h-3.5 text-slate-500" />
                <span>Metadane EXIF zdjęć JPG (sprawdzono: {officeExif.imagesChecked})</span>
              </div>
              {officeExif.exifImages.length === 0 ? (
                <p className="text-slate-500">
                  Sprawdzone zdjęcia nie zawierały nieusuniętych nagłówków EXIF (dobra praktyka prywatności).
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {officeExif.exifImages.map((img) => (
                    <div
                      key={img.url}
                      className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="font-mono text-slate-900 font-medium">{img.fileName}</div>
                        <div className="text-slate-600">
                          {[
                            [img.make, img.model].filter(Boolean).join(' '),
                            img.software ? `Program: ${img.software}` : '',
                            img.dateTimeOriginal ? `Data: ${img.dateTimeOriginal}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        {img.hasGps &&
                          img.gpsLat !== undefined &&
                          img.gpsLon !== undefined && (
                            <div className="text-red-700 font-medium flex items-center gap-1.5 pt-0.5">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>
                                Wykryto współrzędne GPS: {img.gpsLat}, {img.gpsLon}
                              </span>
                              <a
                                href={`https://www.openstreetmap.org/?mlat=${img.gpsLat}&mlon=${img.gpsLon}#map=14/${img.gpsLat}/${img.gpsLon}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="underline ml-1"
                              >
                                Pokaż na mapie
                              </a>
                            </div>
                          )}
                      </div>
                      {isSafeHttpUrl(img.url) && (
                        <a
                          href={img.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-700 hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          <span>Zdjęcie</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 6. Reverse OSINT: SAN Neighbors, Reverse IP, Wayback Timeline & Local History Pivots */}
      {showReverseOsint && reverse && (
        <section className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitBranch className="w-4 h-4 text-blue-700 shrink-0" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Powiązania międzydomenowe (Reverse IP, SAN, pivoty) i historia zmian Wayback
                </h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {reverse.sanSharedDomains.length} SAN · {reverse.reverseIp.domains.length} Reverse IP ·{' '}
                {reverse.waybackTimeline.length} migawek
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {RECON_DESCRIPTIONS.reverseOsintSection}
            </p>
          </div>

          <div className="p-5 space-y-5 text-xs">
            {/* Local History Cross-Domain Pivots */}
            {localPivots.length > 0 && (
              <div className="p-3.5 rounded-lg bg-blue-50/60 border border-blue-200 space-y-2">
                <div className="font-semibold text-blue-900 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Powiązania wykryte z innymi domenami w Twojej lokalnej historii</span>
                </div>
                <div className="space-y-1.5">
                  {localPivots.map((pv, i) => (
                    <div key={i} className="text-slate-800">
                      <span className="font-semibold">{pv.reason}</span> (
                      <span className="font-mono text-[11px]">{pv.sharedValue}</span>):{' '}
                      <span className="font-mono text-blue-800">{pv.domains.join(', ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Shared SSL SAN */}
              <div className="space-y-2">
                <div className="font-semibold text-slate-700">
                  Inne domeny na tym samym certyfikacie SSL (SAN)
                </div>
                {reverse.sanSharedDomains.length === 0 ? (
                  <p className="text-slate-500">
                    Certyfikat SSL nie zawiera innych domen głównych poza badaną domeną.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {reverse.sanSharedDomains.map((dom) => (
                      <div
                        key={dom}
                        className="px-3 py-1.5 flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-slate-800 truncate">{dom}</span>
                        <button
                          type="button"
                          onClick={() => onSendToEmailScanner(`https://${dom}`)}
                          className="text-[11px] text-blue-700 hover:underline shrink-0"
                        >
                          Skanuj e-maile
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Reverse IP */}
              <div className="space-y-2">
                <div className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    Domeny na wspólnym IP ({reverse.reverseIp.ip || 'brak'} · łącznie:{' '}
                    {reverse.reverseIp.totalCount})
                  </span>
                </div>
                {reverse.reverseIp.domains.length === 0 ? (
                  <p className="text-slate-500">
                    {reverse.reverseIp.note ||
                      'Brak innych publicznych domen zwróconych dla tego adresu IP (dedykowany serwer lub limit API).'}
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {reverse.reverseIp.domains.map((dom) => (
                      <div
                        key={dom}
                        className="px-3 py-1.5 flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-slate-800 truncate">{dom}</span>
                        <button
                          type="button"
                          onClick={() => onSendToEmailScanner(`https://${dom}`)}
                          className="text-[11px] text-blue-700 hover:underline shrink-0"
                        >
                          Skanuj e-maile
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Wayback Machine Historical Evolution */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                <History className="w-3.5 h-3.5 text-slate-500" />
                <span>Ewolucja witryny w czasie (analiza migawek Wayback Machine)</span>
              </div>
              {reverse.waybackTimeline.length === 0 ? (
                <p className="text-slate-500">
                  Nie pobrano archiwalnych migawek HTML do porównania historycznego dla tej domeny.
                </p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <th className="py-2 px-3">Data migawki</th>
                        <th className="py-2 px-3">Tytuł strony</th>
                        <th className="py-2 px-3">CMS</th>
                        <th className="py-2 px-3">Wykryte NIP / Telefony</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {reverse.waybackTimeline.map((snap) => (
                        <tr key={snap.timestamp} className="hover:bg-slate-50/60">
                          <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                            {isSafeHttpUrl(snap.archiveUrl) ? (
                              <a
                                href={snap.archiveUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-700 hover:underline inline-flex items-center gap-1"
                              >
                                <span>{snap.dateFormatted}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              snap.dateFormatted
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-800 max-w-xs truncate">
                            {snap.title || '—'}
                          </td>
                          <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                            {snap.cmsHint || '—'}
                          </td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-700">
                            {[
                              snap.nips.length > 0 ? `NIP: ${snap.nips.join(', ')}` : '',
                              snap.phones.length > 0 ? `Tel: ${snap.phones.join(', ')}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
