import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { SiteFileInspectionResult, SiteFileKind } from '../types.ts';
import { formatHost, isSafeHttpUrl } from '../utils/export.ts';

interface SiteFileModalProps {
  open: boolean;
  activeFile: SiteFileKind;
  targetUrl: string;
  loading: boolean;
  error: string | null;
  data: SiteFileInspectionResult | null;
  onSelectFile: (file: SiteFileKind) => void;
  onRefresh: () => void;
  onClose: () => void;
}

async function copyPlainText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}

export function SiteFileModal({
  open,
  activeFile,
  targetUrl,
  loading,
  error,
  data,
  onSelectFile,
  onRefresh,
  onClose,
}: SiteFileModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    setCopied(false);
  }, [activeFile, data?.fetchedAt, open]);

  const lineCount = useMemo(() => {
    if (!data?.found || !data.content) return 0;
    return data.content.split(/\r?\n/).length;
  }, [data]);

  if (!open) return null;

  const hostLabel = formatHost(data?.origin || targetUrl);

  const handleCopy = async () => {
    if (!data?.content) return;
    if (await copyPlainText(data.content)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="site-file-modal-title"
    >
      <div
        className="w-full max-w-3xl max-h-[86vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <h2
              id="site-file-modal-title"
              className="font-display text-base font-bold text-slate-900 truncate"
            >
              Podgląd pliku{' '}
              <span className="font-mono text-blue-700">
                {activeFile === 'robots' ? 'robots.txt' : 'security.txt'}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 font-mono truncate">{hostLabel}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              role="tablist"
              aria-label="Wybierz plik do podglądu"
              className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeFile === 'robots'}
                onClick={() => onSelectFile('robots')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeFile === 'robots'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>robots.txt</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeFile === 'security'}
                onClick={() => onSelectFile('security')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeFile === 'security'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>security.txt</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij podgląd pliku"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Metadata & Action Bar */}
        <div className="px-5 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0 text-slate-600">
            {data?.finalUrl && isSafeHttpUrl(data.finalUrl) ? (
              <a
                href={data.finalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-slate-700 hover:text-blue-700 hover:underline inline-flex items-center gap-1 truncate max-w-md"
              >
                <span className="truncate">{data.finalUrl}</span>
                <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
              </a>
            ) : (
              <span className="font-mono text-slate-500">
                {activeFile === 'robots' ? '/robots.txt' : '/.well-known/security.txt'}
              </span>
            )}

            {data && !loading && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-600">
                  {data.statusCode ? `HTTP ${data.statusCode}` : 'Brak odpowiedzi'}
                </span>
                {data.found && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {lineCount} linii
                    </span>
                  </>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Odśwież</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              disabled={loading || !data?.found || !data.content}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Skopiowano</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  <span>Kopiuj treść</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-sm text-slate-600">
              <Loader2 className="w-5 h-5 animate-spin text-blue-700" />
              <span>
                Pobieranie pliku{' '}
                <span className="font-mono font-medium text-slate-900">
                  {activeFile === 'robots' ? 'robots.txt' : 'security.txt'}
                </span>
                ...
              </span>
            </div>
          ) : error ? (
            <div
              role="alert"
              className="p-4 border border-red-200 bg-red-50/70 rounded-lg flex items-start gap-2.5 text-sm text-red-800"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
              <span>{error}</span>
            </div>
          ) : data && data.found ? (
            <div className="space-y-3">
              {data.note && (
                <div className="px-3.5 py-2.5 border border-amber-200 bg-amber-50/70 rounded-lg text-xs text-amber-900">
                  {data.note}
                </div>
              )}
              {data.content.trim().length === 0 ? (
                <p className="text-sm text-slate-600">
                  Plik został znaleziony (HTTP {data.statusCode}), ale jego zawartość jest pusta.
                </p>
              ) : (
                <pre className="p-4 bg-slate-50 border border-slate-200 rounded-lg font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap break-words overflow-x-auto">
                  {data.content}
                </pre>
              )}
            </div>
          ) : data ? (
            <div className="p-4 border border-slate-200 bg-slate-50/80 rounded-lg space-y-2.5 text-sm text-slate-700">
              <p className="font-medium text-slate-900">
                Brak pliku{' '}
                <span className="font-mono">{data.fileName}</span> na tym serwerze.
              </p>
              {data.note && <p className="text-xs text-slate-600 leading-relaxed">{data.note}</p>}
              {data.checkedUrls.length > 0 && (
                <div className="pt-1 text-xs text-slate-500 space-y-1">
                  <div className="font-medium text-slate-600">Sprawdzone lokalizacje:</div>
                  <ul className="font-mono space-y-0.5">
                    {data.checkedUrls.map((u) => (
                      <li key={u} className="truncate">
                        {u}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
