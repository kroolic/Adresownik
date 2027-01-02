import {
  Bell,
  BookOpen,
  Clock,
  Globe,
  Info,
  Loader2,
  Radar,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SavedScanRecord } from '../types.ts';
import { formatDateTimePl, formatHost } from '../utils/export.ts';
import { APP_VERSION, APP_VERSION_HISTORY } from '../version.ts';
import { AppLogo } from './AppLogo.tsx';

export type ActiveView = 'scanner' | 'recon' | 'watchlist' | 'history';

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  history: SavedScanRecord[];
  activeRecordId: string | null;
  onSelectRecord: (record: SavedScanRecord) => void;
  onDeleteRecord: (id: string) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  manualPdfLoading: boolean;
  onDownloadManualPdf: () => void;
  watchlistAlertCount?: number;
  watchlistCriticalCount?: number;
}

export function Sidebar({
  activeView,
  onSelectView,
  history,
  activeRecordId,
  onSelectRecord,
  onDeleteRecord,
  mobileOpen,
  onCloseMobile,
  manualPdfLoading,
  onDownloadManualPdf,
  watchlistAlertCount = 0,
  watchlistCriticalCount = 0,
}: SidebarProps) {
  const [showVersionModal, setShowVersionModal] = useState(false);

  useEffect(() => {
    if (!showVersionModal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowVersionModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showVersionModal]);

  const sidebarBody = (
    <div className="flex h-full flex-col bg-slate-50 border-r border-slate-200">
      <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectView('scanner');
            onCloseMobile();
          }}
          className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-md"
        >
          <AppLogo size={30} />
          <span>Adresownik</span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Zamknij panel boczny"
          className="lg:hidden p-2 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="Nawigacja główna" className="px-3 py-4 space-y-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            onSelectView('scanner');
            onCloseMobile();
          }}
          className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            activeView === 'scanner'
              ? 'bg-white text-slate-900 border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Globe className="w-4 h-4 shrink-0 text-slate-500" />
            <span className="truncate">Skaner strony</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectView('recon');
            onCloseMobile();
          }}
          className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            activeView === 'recon'
              ? 'bg-white text-slate-900 border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Radar className="w-4 h-4 shrink-0 text-slate-500" />
            <span className="truncate">Rekonesans domeny</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectView('watchlist');
            onCloseMobile();
          }}
          className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            activeView === 'watchlist'
              ? 'bg-white text-slate-900 border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Bell className="w-4 h-4 shrink-0 text-slate-500" />
            <span className="truncate">Alerty i wygasanie</span>
          </span>
          {watchlistAlertCount > 0 && (
            <span
              className={`font-mono text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded border ${
                watchlistCriticalCount > 0
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {watchlistAlertCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectView('history');
            onCloseMobile();
          }}
          className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
            activeView === 'history'
              ? 'bg-white text-slate-900 border border-slate-200'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 border border-transparent'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Clock className="w-4 h-4 shrink-0 text-slate-500" />
            <span className="truncate">Historia skanowań</span>
          </span>
          <span className="font-mono text-xs tabular-nums text-slate-500">{history.length}</span>
        </button>
      </nav>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="px-2.5 mb-2.5 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-500">Ostatnie skanowania</h2>
        </div>

        {history.length === 0 ? (
          <p className="px-2.5 text-xs leading-relaxed text-slate-500">
            Tutaj pojawią się przeskanowane domeny. Możesz do nich wrócić w jednym kliknięciu.
          </p>
        ) : (
          <ul className="space-y-1">
            {history.slice(0, 12).map((record) => {
              const isSelected = activeView === 'scanner' && activeRecordId === record.id;
              const host = record.result.finalUrl
                ? formatHost(record.result.finalUrl)
                : record.result.siteName;
              const count = record.result.contacts.length;

              return (
                <li key={record.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRecord(record);
                      onCloseMobile();
                    }}
                    className={`w-full text-left px-2.5 py-2 pr-8 rounded-lg transition-colors border ${
                      isSelected
                        ? 'bg-white border-slate-200 text-slate-900'
                        : 'border-transparent text-slate-700 hover:bg-slate-100/80'
                    }`}
                  >
                    <div className="text-sm font-medium truncate">{host}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                      <span>{count} adr.</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{formatDateTimePl(record.result.scannedAt)}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteRecord(record.id);
                    }}
                    aria-label={`Usuń skanowanie ${host}`}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded text-slate-400 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-red-600 hover:bg-slate-100 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="px-4 py-3.5 border-t border-slate-200 space-y-2.5 shrink-0">
        <button
          type="button"
          onClick={onDownloadManualPdf}
          disabled={manualPdfLoading}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:border-blue-300 hover:text-blue-700 disabled:opacity-60 transition-colors"
        >
          {manualPdfLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700 shrink-0" />
          ) : (
            <BookOpen className="w-3.5 h-3.5 text-blue-700 shrink-0" />
          )}
          <span className="truncate">
            {manualPdfLoading ? 'Generowanie instrukcji...' : 'Instrukcja obsługi (PDF)'}
          </span>
        </button>

        <div className="px-1 space-y-1.5">
          <div className="text-xs text-slate-500">Dane zapisywane lokalnie w przeglądarce</div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-mono tabular-nums text-slate-600">Wersja {APP_VERSION}</span>
            <button
              type="button"
              onClick={() => setShowVersionModal(true)}
              className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700 font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded"
            >
              <Info className="w-3.5 h-3.5" />
              <span>Opis wersji</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[264px] shrink-0 h-screen sticky top-0">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/35"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[280px] max-w-[85vw] h-full">{sidebarBody}</aside>
        </div>
      )}

      {showVersionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
          onClick={() => setShowVersionModal(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="version-modal-title"
        >
          <div
            className="w-full max-w-lg max-h-[85vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 shrink-0">
              <div className="flex items-center gap-3">
                <AppLogo size={32} />
                <div>
                  <h2
                    id="version-modal-title"
                    className="font-display text-base font-bold text-slate-900"
                  >
                    Adresownik{' '}
                    <span className="font-mono text-sm font-semibold tabular-nums text-blue-700">
                      v{APP_VERSION}
                    </span>
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Historia wydań i zasady numeracji wersji
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowVersionModal(false)}
                aria-label="Zamknij opis wersji"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
              <div className="p-3.5 rounded-lg bg-amber-50/70 border border-amber-200/80 text-xs text-slate-700 leading-relaxed space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
                    <span>Wyłącznie do celów edukacyjnych i własnych zasobów</span>
                  </div>
                  <button
                    type="button"
                    onClick={onDownloadManualPdf}
                    disabled={manualPdfLoading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-md hover:border-blue-400 disabled:opacity-60 transition-colors"
                  >
                    {manualPdfLoading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <BookOpen className="w-3 h-3" />
                    )}
                    <span>Instrukcja PDF</span>
                  </button>
                </div>
                <p>
                  Aplikacja została przygotowana wyłącznie do celów edukacyjnych, badawczych oraz
                  audytu własnych stron internetowych i środowisk laboratoryjnych (lub zasobów z
                  wyraźną pisemną zgodą ich właściciela). Twórca nie ponosi odpowiedzialności za
                  nieuprawnione użycie narzędzia — pełną odpowiedzialność prawną ponosi użytkownik.
                </p>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed space-y-1">
                <div className="font-semibold text-slate-900">Zasady numeracji wersji</div>
                <p>
                  Aplikacja korzysta z trzyczłonowej numeracji rozpoczynającej się od{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-900">1.0.0</span>.
                  Małe aktualizacje i poprawki zwiększają cyfrę po drugiej kropce (np.{' '}
                  <span className="font-mono tabular-nums">1.0.1</span>), natomiast większe
                  aktualizacje i nowe moduły zwiększają cyfrę po pierwszej kropce (np.{' '}
                  <span className="font-mono tabular-nums">1.1.0</span>).
                </p>
              </div>

              <div className="space-y-4">
                {APP_VERSION_HISTORY.map((entry) => (
                  <article
                    key={entry.version}
                    className="border-t border-slate-200 pt-4 first:border-t-0 first:pt-0 space-y-2"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="flex items-baseline gap-2.5">
                        <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                          v{entry.version}
                        </span>
                        <h3 className="text-sm font-semibold text-slate-900">{entry.title}</h3>
                      </div>
                      <time className="font-mono text-xs tabular-nums text-slate-500 shrink-0">
                        {entry.date}
                      </time>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed list-disc pl-4">
                      {entry.notes.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
