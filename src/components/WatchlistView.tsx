import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SavedReconRecord } from '../types.ts';
import { formatDateTimePl } from '../utils/export.ts';

export interface WatchlistAlertItem {
  severity: 'critical' | 'warning' | 'info';
  label: string;
}

export interface WatchlistDomainRow {
  record: SavedReconRecord;
  hostname: string;
  sslDays: number | null;
  rdapDays: number | null;
  scorecardScore: number | null;
  scorecardGrade: string | null;
  mailGrade: string | null;
  alerts: WatchlistAlertItem[];
  overallStatus: 'critical' | 'warning' | 'ok';
  hasDiffChanges: boolean;
}

export function evaluateWatchlistRecords(reconHistory: SavedReconRecord[]): WatchlistDomainRow[] {
  const now = Date.now();
  return reconHistory.map((record) => {
    const r = record.result;
    const alerts: WatchlistAlertItem[] = [];

    const sslDays =
      r.tls?.available && typeof r.tls.daysRemaining === 'number' ? r.tls.daysRemaining : null;
    if (sslDays !== null) {
      if (sslDays <= 0) {
        alerts.push({ severity: 'critical', label: 'Certyfikat SSL wygasł' });
      } else if (sslDays <= 7) {
        alerts.push({ severity: 'critical', label: `SSL wygasa za ${sslDays} dni` });
      } else if (sslDays <= 30) {
        alerts.push({ severity: 'warning', label: `SSL wygasa za ${sslDays} dni` });
      } else if (sslDays <= 60) {
        alerts.push({ severity: 'info', label: `SSL wygasa za ${sslDays} dni` });
      }
    } else if (r.finalUrl && !r.finalUrl.startsWith('https://')) {
      alerts.push({ severity: 'critical', label: 'Brak HTTPS' });
    }

    let rdapDays: number | null = null;
    if (r.rdapDomain?.expiresAt) {
      const expMs = Date.parse(r.rdapDomain.expiresAt);
      if (Number.isFinite(expMs)) {
        rdapDays = Math.floor((expMs - now) / 86_400_000);
        if (rdapDays <= 0) {
          alerts.push({ severity: 'critical', label: 'Domena wygasła (RDAP)' });
        } else if (rdapDays <= 30) {
          alerts.push({ severity: 'critical', label: `Domena wygasa za ${rdapDays} dni` });
        } else if (rdapDays <= 60) {
          alerts.push({ severity: 'warning', label: `Domena wygasa za ${rdapDays} dni` });
        }
      }
    }

    const exposure = r.exposureAndSecrets;
    if (exposure && exposure.exposedFiles.length > 0) {
      alerts.push({
        severity: 'critical',
        label: `Wystawione pliki: ${exposure.exposedFiles.map((f) => f.path).slice(0, 2).join(', ')}`,
      });
    }
    if (
      exposure &&
      exposure.secretFindings.some((s) => s.severity === 'critical' || s.severity === 'high')
    ) {
      alerts.push({
        severity: 'critical',
        label: `Wyciek sekretu w kodzie (${exposure.secretFindings.length})`,
      });
    }

    if (r.activeSubdomains?.takeoverRiskCount && r.activeSubdomains.takeoverRiskCount > 0) {
      alerts.push({
        severity: 'critical',
        label: `Subdomain Takeover (${r.activeSubdomains.takeoverRiskCount})`,
      });
    }

    if (r.reputation?.listedCount && r.reputation.listedCount > 0) {
      alerts.push({
        severity: 'warning',
        label: `DNSBL: na liście (${r.reputation.listedCount})`,
      });
    }

    if (r.extendedDns && !r.extendedDns.propagation.consistent) {
      alerts.push({
        severity: 'warning',
        label: `Rozbieżność DNS (${r.extendedDns.propagation.mismatchedTypes.join(', ')})`,
      });
    }

    const mailGrade = r.tlsAndMailAudit?.mailDeliverability?.grade || null;
    if (mailGrade === 'D' || mailGrade === 'F') {
      alerts.push({ severity: 'warning', label: `Słaba poczta (${mailGrade})` });
    }

    const scorecardScore = r.securityScorecard?.score ?? null;
    const scorecardGrade = r.securityScorecard?.grade ?? null;
    if (scorecardGrade === 'D' || scorecardGrade === 'F') {
      alerts.push({
        severity: 'warning',
        label: `Niska ocena Scorecard (${scorecardGrade}, ${scorecardScore}/100)`,
      });
    }

    const prev = record.previousSnapshots?.[0];
    const hasDiffChanges = Boolean(
      prev &&
        (prev.network?.primaryIp !== r.network?.primaryIp ||
          prev.tls?.validTo !== r.tls?.validTo ||
          (prev.ctSubdomains?.subdomains?.length ?? 0) !== (r.ctSubdomains?.subdomains?.length ?? 0) ||
          prev.securityScorecard?.score !== r.securityScorecard?.score)
    );
    if (hasDiffChanges) {
      alerts.push({ severity: 'info', label: 'Zmiany od poprzedniego skanu' });
    }

    const hasCrit = alerts.some((a) => a.severity === 'critical');
    const hasWarn = alerts.some((a) => a.severity === 'warning');
    const overallStatus: 'critical' | 'warning' | 'ok' = hasCrit
      ? 'critical'
      : hasWarn
        ? 'warning'
        : 'ok';

    return {
      record,
      hostname: r.hostname || r.apexDomain || r.targetUrl,
      sslDays,
      rdapDays,
      scorecardScore,
      scorecardGrade,
      mailGrade,
      alerts,
      overallStatus,
      hasDiffChanges,
    };
  });
}

interface WatchlistViewProps {
  reconHistory: SavedReconRecord[];
  onOpenRecon: (record: SavedReconRecord) => void;
  onRescanDomain: (url: string) => void;
  onGoToRecon: () => void;
}

export function WatchlistView({
  reconHistory,
  onOpenRecon,
  onRescanDomain,
  onGoToRecon,
}: WatchlistViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'critical' | 'warning' | 'ok'>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');

  const rows = useMemo(() => evaluateWatchlistRecords(reconHistory), [reconHistory]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const r of reconHistory) {
      for (const t of r.tags || []) set.add(t);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pl'));
  }, [reconHistory]);

  const stats = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let expiringSoon = 0;
    for (const row of rows) {
      if (row.overallStatus === 'critical') critical += 1;
      else if (row.overallStatus === 'warning') warning += 1;
      if ((row.sslDays !== null && row.sslDays <= 30) || (row.rdapDays !== null && row.rdapDays <= 30)) {
        expiringSoon += 1;
      }
    }
    return { total: rows.length, critical, warning, expiringSoon };
  }, [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      if (statusFilter !== 'all' && row.overallStatus !== statusFilter) return false;
      if (tagFilter !== 'all' && !(row.record.tags || []).includes(tagFilter)) return false;
      return true;
    });
  }, [rows, statusFilter, tagFilter]);

  if (reconHistory.length === 0) {
    return (
      <div className="py-16 text-center border border-slate-200 rounded-xl bg-slate-50/40 px-6">
        <Bell className="w-8 h-8 text-slate-400 mx-auto mb-3" />
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Brak monitorowanych domen w lokalnej historii
        </h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
          Wykonaj rekonesans swoich domen w zakładce „Rekonesans domeny”. Panel alertów automatycznie
          wykryje zbliżające się wygaśnięcie certyfikatów SSL i domen (RDAP), błędy DNS/poczty oraz zmiany.
        </p>
        <button
          type="button"
          onClick={onGoToRecon}
          className="mt-5 inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
        >
          Przejdź do rekonesansu
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
          Alerty i wygasanie domen (Watchlist)
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Zbiorczy przegląd wygasających certyfikatów SSL, terminów RDAP, oceny bezpieczeństwa i zmian
          w lokalnej historii przeskanowanych domen.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl border border-slate-200 bg-white">
          <div className="text-xs text-slate-500">Domeny w historii</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-red-200 bg-red-50/40">
          <div className="text-xs text-red-700 font-medium">Alerty krytyczne</div>
          <div className="mt-1 font-mono text-2xl font-bold text-red-700 tabular-nums">
            {stats.critical}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/40">
          <div className="text-xs text-amber-800 font-medium">Ostrzeżenia</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-800 tabular-nums">
            {stats.warning}
          </div>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 bg-white">
          <div className="text-xs text-slate-500">Wygasa w ciągu 30 dni</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {stats.expiringSoon}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg text-xs">
          {(
            [
              ['all', `Wszystkie (${rows.length})`],
              ['critical', `Krytyczne (${stats.critical})`],
              ['warning', `Ostrzeżenia (${stats.warning})`],
              ['ok', `OK (${rows.length - stats.critical - stats.warning})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
                statusFilter === key
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {allTags.length > 0 && (
          <div className="flex items-center gap-2 text-xs">
            <Tag className="w-3.5 h-3.5 text-slate-500" />
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              aria-label="Filtruj po tagu"
              className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-blue-700"
            >
              <option value="all">Wszystkie tagi</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Domain List */}
      <div className="space-y-3">
        {filteredRows.map((row) => (
          <div
            key={row.record.id}
            className={`p-4 rounded-xl border bg-white space-y-3 ${
              row.overallStatus === 'critical'
                ? 'border-red-200'
                : row.overallStatus === 'warning'
                  ? 'border-amber-200'
                  : 'border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {row.overallStatus === 'critical' ? (
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                  ) : row.overallStatus === 'warning' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenRecon(row.record)}
                    className="font-display text-base font-bold text-slate-900 hover:text-blue-700 transition-colors"
                  >
                    {row.hostname}
                  </button>
                  {row.scorecardGrade && (
                    <span className="px-2 py-0.5 text-[11px] font-mono font-bold rounded bg-slate-100 border border-slate-200 text-slate-800">
                      Scorecard {row.scorecardGrade} ({row.scorecardScore}/100)
                    </span>
                  )}
                  {row.mailGrade && (
                    <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded bg-slate-50 border border-slate-200 text-slate-700">
                      Poczta {row.mailGrade}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    Ostatni skan: {formatDateTimePl(row.record.result.scannedAt)}
                  </span>
                  <span>
                    SSL:{' '}
                    <strong className="font-mono text-slate-800">
                      {row.sslDays !== null ? `${row.sslDays} dni` : '—'}
                    </strong>
                  </span>
                  <span>
                    Domena RDAP:{' '}
                    <strong className="font-mono text-slate-800">
                      {row.rdapDays !== null ? `${row.rdapDays} dni` : '—'}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onRescanDomain(row.record.result.finalUrl || row.hostname)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-blue-300 hover:text-blue-700 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Skanuj ponownie</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRecon(row.record)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors"
                >
                  <span>Otwórz raport</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Alerts & Tags */}
            {(row.alerts.length > 0 || (row.record.tags && row.record.tags.length > 0)) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {row.alerts.map((al, idx) => (
                  <span
                    key={`${al.label}-${idx}`}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded-md border ${
                      al.severity === 'critical'
                        ? 'bg-red-50 text-red-800 border-red-200'
                        : al.severity === 'warning'
                          ? 'bg-amber-50 text-amber-900 border-amber-200'
                          : 'bg-blue-50 text-blue-800 border-blue-200'
                    }`}
                  >
                    {al.label}
                  </span>
                ))}
                {(row.record.tags || []).map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-slate-100 text-slate-700 border border-slate-200"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}

            {row.record.notes && row.record.notes.trim() && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 line-clamp-2">
                {row.record.notes.trim()}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
