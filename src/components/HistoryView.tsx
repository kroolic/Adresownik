import { ArrowUpRight, Download, Trash2 } from 'lucide-react';
import type { SavedScanRecord } from '../types.ts';
import {
  buildExportFilename,
  contactsToCsv,
  formatDateTimePl,
  formatDuration,
  formatHost,
  triggerFileDownload,
} from '../utils/export.ts';

interface HistoryViewProps {
  history: SavedScanRecord[];
  onOpenRecord: (record: SavedScanRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
  onStartNewScan: () => void;
}

export function HistoryView({
  history,
  onOpenRecord,
  onDeleteRecord,
  onClearAll,
  onStartNewScan,
}: HistoryViewProps) {
  if (history.length === 0) {
    return (
      <div className="py-16 text-center border border-slate-200 rounded-lg bg-slate-50/40 px-6">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Historia skanowań jest pusta
        </h2>
        <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
          Każde wykonane skanowanie strony zapisuje się automatycznie w tej przeglądarce, aby można
          było szybko wrócić do listy adresów lub pobrać ją ponownie w formacie CSV.
        </p>
        <button
          type="button"
          onClick={onStartNewScan}
          className="mt-5 inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
        >
          Przejdź do skanera
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Historia skanowań
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Zapisane wyniki z ostatnich analiz ({history.length}). Kliknij wybraną domenę, aby
            przejrzeć i edytować kontakty.
          </p>
        </div>

        <button
          type="button"
          onClick={onClearAll}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-slate-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Wyczyść historię</span>
        </button>
      </div>

      <div className="border border-slate-200 rounded-lg bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                <th className="py-3 pl-4 pr-3">Domena / źródło</th>
                <th className="py-3 px-3 text-right">Adresy e-mail</th>
                <th className="py-3 px-3 text-right">Z nazwą</th>
                <th className="py-3 px-3 text-right">Podstrony</th>
                <th className="py-3 px-3 text-right">Czas</th>
                <th className="py-3 px-3">Data</th>
                <th className="py-3 pl-3 pr-4 text-right">Akcje</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 text-sm">
              {history.map((record) => {
                const { result } = record;
                const host = result.finalUrl ? formatHost(result.finalUrl) : result.siteName;
                const namedCount = result.contacts.filter((c) => c.recipientName.trim()).length;

                return (
                  <tr key={record.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 pl-4 pr-3">
                      <button
                        type="button"
                        onClick={() => onOpenRecord(record)}
                        className="text-left group"
                      >
                        <div className="font-medium text-slate-900 group-hover:text-blue-700 transition-colors">
                          {host}
                        </div>
                        <div className="text-xs font-mono text-slate-500 truncate max-w-xs">
                          {result.targetUrl}
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                      {result.contacts.length}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                      {namedCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                      {result.pagesScanned.length}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                      {formatDuration(result.durationMs)}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatDateTimePl(result.scannedAt)}
                    </td>
                    <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenRecord(record)}
                          title="Otwórz wyniki"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-blue-700 hover:bg-slate-100 rounded transition-colors"
                        >
                          <span>Otwórz</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={result.contacts.length === 0}
                          onClick={() => {
                            const csv = contactsToCsv(result.contacts);
                            triggerFileDownload(
                              csv,
                              buildExportFilename(result.siteName, 'csv'),
                              'text/csv;charset=utf-8;'
                            );
                          }}
                          aria-label={`Pobierz CSV dla ${host}`}
                          title="Pobierz CSV"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded disabled:opacity-35 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(record.id)}
                          aria-label={`Usuń zapis ${host}`}
                          title="Usuń z historii"
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-slate-100 rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}


