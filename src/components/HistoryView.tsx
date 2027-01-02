import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  HardDriveDownload,
  HardDriveUpload,
  Trash2,
} from 'lucide-react';
import { type ChangeEvent, useRef, useState } from 'react';
import type { SavedScanRecord } from '../types.ts';
import {
  type BackupImportSummary,
  buildWorkspaceBackupJson,
  importWorkspaceBackupJson,
} from '../utils/backup.ts';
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
  reconCount?: number;
  onOpenRecord: (record: SavedScanRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
  onStartNewScan: () => void;
  onBackupImported?: (summary: BackupImportSummary) => void;
}

export function HistoryView({
  history,
  reconCount = 0,
  onOpenRecord,
  onDeleteRecord,
  onClearAll,
  onStartNewScan,
  onBackupImported,
}: HistoryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importFeedback, setImportFeedback] = useState<{
    type: 'ok' | 'error';
    message: string;
  } | null>(null);

  const handleExportBackup = () => {
    const json = buildWorkspaceBackupJson();
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      json,
      `adresownik-backup-${dateStamp}.json`,
      'application/json;charset=utf-8;'
    );
    setImportFeedback({
      type: 'ok',
      message: `Wyeksportowano pełną kopię roboczą (skany: ${history.length}, rekonesanse: ${reconCount}, tagi, notatki i ustawienia).`,
    });
  };

  const handleImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setImportFeedback({
        type: 'error',
        message: 'Plik kopii zapasowej jest zbyt duży (maksymalnie 12 MB).',
      });
      return;
    }

    try {
      const text = await file.text();
      const summary = importWorkspaceBackupJson(text, 'merge');
      onBackupImported?.(summary);
      setImportFeedback({
        type: 'ok',
        message: `Przywrócono kopię zapasową: dodano/połączono ${summary.scansAdded} skanów e-mail oraz ${summary.reconsAdded} raportów OSINT${summary.configsRestored ? ' (przywrócono też ustawienia)' : ''}.`,
      });
    } catch (err) {
      setImportFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Nie udało się wczytać pliku kopii zapasowej JSON.',
      });
    }
  };

  const backupCard = (
    <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/70 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Kopia zapasowa przestrzeni roboczej (JSON)
          </h2>
          <p className="text-xs text-slate-600">
            Wszystkie dane są zapisywane wyłącznie lokalnie w tej przeglądarce. Pobierz plik{' '}
            <span className="font-mono">adresownik-backup</span>, aby przenieść historię skanów (
            {history.length}), raporty OSINT ({reconCount}), tagi, notatki i ustawienia na inny
            komputer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportFileChange(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <HardDriveUpload className="w-3.5 h-3.5 text-slate-500" />
            <span>Importuj kopię (JSON)</span>
          </button>
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            <span>Eksportuj kopię (JSON)</span>
          </button>
        </div>
      </div>

      {importFeedback && (
        <div
          role="status"
          className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
            importFeedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {importFeedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
          )}
          <span>{importFeedback.message}</span>
        </div>
      )}
    </div>
  );

  if (history.length === 0) {
    return (
      <div className="space-y-5">
        {backupCard}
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

      {backupCard}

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
                        {record.tags && record.tags.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {record.tags.map((t) => (
                              <span
                                key={t}
                                className="px-1.5 py-0.5 text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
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


