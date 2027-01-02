import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Contact,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import type { ExtractedContact, ExtractionResult } from '../types.ts';
import { exportContactsToExcel } from '../utils/excelExport.ts';
import {
  buildExportFilename,
  contactsToCsv,
  contactsToVcard,
  formatShortPath,
  isSafeEmail,
  isSafeHttpUrl,
  labelCategory,
  labelNameSource,
  labelVerificationStatus,
  triggerFileDownload,
} from '../utils/export.ts';

type FilterMode = 'all' | 'person' | 'department' | 'unnamed';
type SortColumn = 'recipientName' | 'email' | 'verification' | 'classification' | 'sourceUrl';
type SortDirection = 'asc' | 'desc';

interface ContactsTableProps {
  contacts: ExtractedContact[];
  siteName: string;
  primaryHost?: string;
  scanResult?: ExtractionResult | null;
  verifyingEmails?: boolean;
  onVerifyEmails?: () => void;
  onUpdateContact: (email: string, updates: { recipientName: string; role: string }) => void;
}

async function copyText(text: string): Promise<boolean> {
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

export function ContactsTable({
  contacts,
  siteName,
  primaryHost,
  scanResult,
  verifyingEmails = false,
  onVerifyEmails,
  onUpdateContact,
}: ContactsTableProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [sortColumn, setSortColumn] = useState<SortColumn | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [selectedEmails, setSelectedEmails] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedEmail, setExpandedEmail] = useState<string | null>(null);

  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftRole, setDraftRole] = useState('');

  const counts = useMemo(() => {
    let person = 0;
    let department = 0;
    let unnamed = 0;
    for (const c of contacts) {
      if (!c.recipientName.trim()) unnamed++;
      if (c.category === 'person') person++;
      else if (c.category === 'department') department++;
    }
    return { all: contacts.length, person, department, unnamed };
  }, [contacts]);

  const handleToggleSort = (column: SortColumn) => {
    if (sortColumn !== column) {
      setSortColumn(column);
      setSortDirection('asc');
    } else if (sortDirection === 'asc') {
      setSortDirection('desc');
    } else {
      setSortColumn(null);
      setSortDirection('asc');
    }
  };

  const filteredContacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = contacts.filter((c) => {
      if (filter === 'person' && c.category !== 'person') return false;
      if (filter === 'department' && c.category !== 'department') return false;
      if (filter === 'unnamed' && c.recipientName.trim().length > 0) return false;

      if (!q) return true;
      return (
        c.email.toLowerCase().includes(q) ||
        c.recipientName.toLowerCase().includes(q) ||
        c.role.toLowerCase().includes(q) ||
        c.sourceUrl.toLowerCase().includes(q)
      );
    });

    if (!sortColumn) return list;

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortColumn === 'verification') {
        const scoreA = a.verification ? a.verification.score : -1;
        const scoreB = b.verification ? b.verification.score : -1;
        if (scoreA !== scoreB) return (scoreB - scoreA) * dir;
        return a.email.localeCompare(b.email, 'pl');
      }

      let valA = '';
      let valB = '';

      if (sortColumn === 'recipientName') {
        valA = a.recipientName.trim();
        valB = b.recipientName.trim();
        // Keep unnamed entries at the bottom regardless of asc/desc for cleaner scanning
        if (!valA && valB) return 1;
        if (valA && !valB) return -1;
      } else if (sortColumn === 'email') {
        valA = a.email;
        valB = b.email;
      } else if (sortColumn === 'classification') {
        valA = `${labelCategory(a.category)} ${labelNameSource(a.nameSource)}`;
        valB = `${labelCategory(b.category)} ${labelNameSource(b.nameSource)}`;
      } else if (sortColumn === 'sourceUrl') {
        valA = formatShortPath(a.sourceUrl, primaryHost);
        valB = formatShortPath(b.sourceUrl, primaryHost);
      }

      const cmp = valA.localeCompare(valB, 'pl', { sensitivity: 'base' });
      if (cmp !== 0) return cmp * dir;
      return a.email.localeCompare(b.email, 'pl');
    });
  }, [contacts, filter, query, sortColumn, sortDirection, primaryHost]);

  const activeSelection = useMemo(() => {
    const selected = filteredContacts.filter((c) => selectedEmails.has(c.email));
    return selected.length > 0 ? selected : filteredContacts;
  }, [filteredContacts, selectedEmails]);

  const allFilteredSelected =
    filteredContacts.length > 0 && filteredContacts.every((c) => selectedEmails.has(c.email));

  const toggleAllFiltered = () => {
    setSelectedEmails((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        for (const c of filteredContacts) next.delete(c.email);
      } else {
        for (const c of filteredContacts) next.add(c.email);
      }
      return next;
    });
  };

  const toggleOne = (email: string) => {
    setSelectedEmails((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  };

  const markCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1800);
  };

  const handleCopyEmail = async (email: string) => {
    if (await copyText(email)) markCopied(`email:${email}`);
  };

  const handleCopyAllEmails = async () => {
    const list = activeSelection.map((c) => c.email).join('\n');
    if (list && (await copyText(list))) markCopied('bulk:emails');
  };

  const handleCopyNameEmailPairs = async () => {
    const list = activeSelection
      .map((c) => (c.recipientName ? `${c.recipientName} <${c.email}>` : c.email))
      .join('\n');
    if (list && (await copyText(list))) markCopied('bulk:pairs');
  };

  const handleExportCsv = () => {
    const csv = contactsToCsv(activeSelection);
    triggerFileDownload(csv, buildExportFilename(siteName, 'csv'), 'text/csv;charset=utf-8;');
  };

  const handleExportExcel = () => {
    if (activeSelection.length === 0) return;
    exportContactsToExcel(activeSelection, siteName, scanResult);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      activeSelection.map((c) => ({
        adresat: c.recipientName,
        stanowisko: c.role,
        email: c.email,
        typ: labelCategory(c.category),
        jakoscMx: c.verification ? labelVerificationStatus(c.verification.status) : 'Niesprawdzony',
        ocenaMx: c.verification?.score ?? null,
        serwerMx: c.verification?.mxHosts[0] || '',
        zrodloNazwy: labelNameSource(c.nameSource),
        stronaZrodlowa: c.sourceUrl,
      })),
      null,
      2
    );
    triggerFileDownload(
      payload,
      buildExportFilename(siteName, 'json'),
      'application/json;charset=utf-8;'
    );
  };

  const handleExportVcard = () => {
    if (activeSelection.length === 0) return;
    const vcf = contactsToVcard(activeSelection, siteName);
    triggerFileDownload(
      vcf,
      buildExportFilename(siteName, 'vcf'),
      'text/vcard;charset=utf-8;'
    );
  };

  const verificationStats = useMemo(() => {
    let checked = 0;
    let valid = 0;
    let risky = 0;
    let invalid = 0;
    for (const c of contacts) {
      if (!c.verification) continue;
      checked++;
      if (c.verification.status === 'valid') valid++;
      else if (c.verification.status === 'risky') risky++;
      else invalid++;
    }
    return { checked, valid, risky, invalid };
  }, [contacts]);

  const startEditing = (contact: ExtractedContact) => {
    setEditingEmail(contact.email);
    setDraftName(contact.recipientName);
    setDraftRole(contact.role);
  };

  const saveEdit = () => {
    if (!editingEmail) return;
    onUpdateContact(editingEmail, {
      recipientName: draftName.trim(),
      role: draftRole.trim(),
    });
    setEditingEmail(null);
  };

  const cancelEdit = () => {
    setEditingEmail(null);
  };

  const selectedCount = filteredContacts.filter((c) => selectedEmails.has(c.email)).length;

  const renderSortIcon = (column: SortColumn) => {
    if (sortColumn !== column) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-blue-700 shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-blue-700 shrink-0" />
    );
  };

  const getAriaSort = (column: SortColumn): 'ascending' | 'descending' | 'none' => {
    if (sortColumn !== column) return 'none';
    return sortDirection === 'asc' ? 'ascending' : 'descending';
  };

  return (
    <div className="space-y-4">
      {/* Toolbar: Search + Segmented Category Filter + Bulk Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Szukaj adresata, stanowiska lub e-maila..."
              aria-label="Filtruj wyniki"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 transition-colors"
            />
          </div>

          <div
            role="tablist"
            aria-label="Filtruj według typu adresata"
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start shrink-0"
          >
            {(
              [
                { id: 'all', label: 'Wszystkie', count: counts.all },
                { id: 'person', label: 'Osoby', count: counts.person },
                { id: 'department', label: 'Działy', count: counts.department },
                { id: 'unnamed', label: 'Bez nazwy', count: counts.unnamed },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums text-slate-500">
                  {tab.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onVerifyEmails && (
            <button
              type="button"
              onClick={onVerifyEmails}
              disabled={verifyingEmails || contacts.length === 0}
              title="Sprawdza składnię, aktywność rekordów DNS MX, domeny tymczasowe i adresy no-reply bez wysyłania wiadomości e-mail"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {verifyingEmails ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                  <span>Weryfikacja MX...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>
                    {verificationStats.checked > 0 ? 'Sprawdź MX ponownie' : 'Zweryfikuj e-maile (MX)'}
                  </span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyNameEmailPairs}
            disabled={activeSelection.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedKey === 'bulk:pairs' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                <span>Skopiowano</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  {selectedCount > 0 ? `Kopiuj zaznaczone (${selectedCount})` : 'Kopiuj adresatów'}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyAllEmails}
            disabled={activeSelection.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedKey === 'bulk:emails' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                <span>Skopiowano e-maile</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>Same e-maile</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            disabled={activeSelection.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>JSON</span>
          </button>

          <button
            type="button"
            onClick={handleExportVcard}
            disabled={activeSelection.length === 0}
            title="Pobierz książkę adresową vCard 3.0 (.vcf) do Outlook, Apple Contacts, Thunderbird lub telefonu"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Contact className="w-3.5 h-3.5 text-slate-500" />
            <span>vCard (.vcf)</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={activeSelection.length === 0}
            title="Pobierz wieloarkuszowy plik Excel (.xlsx) z podziałem na Osoby, Działy i Podsumowanie"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={activeSelection.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Pobierz CSV</span>
          </button>
        </div>
      </div>

      {verificationStats.checked > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-800">
              Weryfikacja jakości (bez wysyłki e-mail):
            </span>
            <span className="inline-flex items-center gap-1 text-emerald-800 font-mono tabular-nums">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              MX OK: {verificationStats.valid}
            </span>
            <span className="inline-flex items-center gap-1 text-amber-800 font-mono tabular-nums">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              Ryzykowne: {verificationStats.risky}
            </span>
            <span className="inline-flex items-center gap-1 text-red-700 font-mono tabular-nums">
              <XCircle className="w-3.5 h-3.5 text-red-600" />
              Błędne / Brak MX: {verificationStats.invalid}
            </span>
          </div>
          <span className="text-[11px] text-slate-500">
            Sprawdzenie DNS MX/A + filtr domen tymczasowych i no-reply
          </span>
        </div>
      )}

      {/* Data Grid */}
      <div className="border border-slate-200 rounded-lg bg-white overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead className="border-b border-slate-200 bg-slate-50/70">
            <tr className="text-xs font-medium text-slate-500">
              <th className="w-10 py-3 pl-4 pr-2">
                <input
                  type="checkbox"
                  checked={allFilteredSelected}
                  onChange={toggleAllFiltered}
                  aria-label="Zaznacz wszystkie widoczne wiersze"
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
              </th>
              <th aria-sort={getAriaSort('recipientName')} className="py-2.5 px-3 min-w-[220px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('recipientName')}
                  className={`inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors whitespace-nowrap ${
                    sortColumn === 'recipientName' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  <span>Adresat</span>
                  {renderSortIcon('recipientName')}
                </button>
              </th>
              <th aria-sort={getAriaSort('email')} className="py-2.5 px-3 min-w-[240px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('email')}
                  className={`inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors whitespace-nowrap ${
                    sortColumn === 'email' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  <span>Adres e-mail</span>
                  {renderSortIcon('email')}
                </button>
              </th>
              <th aria-sort={getAriaSort('verification')} className="py-2.5 px-3 min-w-[155px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('verification')}
                  className={`inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors whitespace-nowrap ${
                    sortColumn === 'verification' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  <span>Jakość (MX)</span>
                  {renderSortIcon('verification')}
                </button>
              </th>
              <th aria-sort={getAriaSort('classification')} className="py-2.5 px-3 min-w-[180px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('classification')}
                  className={`inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors whitespace-nowrap ${
                    sortColumn === 'classification' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  <span>Typ i źródło nazwy</span>
                  {renderSortIcon('classification')}
                </button>
              </th>
              <th aria-sort={getAriaSort('sourceUrl')} className="py-2.5 px-3 min-w-[150px]">
                <button
                  type="button"
                  onClick={() => handleToggleSort('sourceUrl')}
                  className={`inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors whitespace-nowrap ${
                    sortColumn === 'sourceUrl' ? 'text-slate-900 font-semibold' : ''
                  }`}
                >
                  <span>Strona źródłowa</span>
                  {renderSortIcon('sourceUrl')}
                </button>
              </th>
              <th className="py-2.5 pl-2 pr-4 w-20 text-right">Akcje</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 text-sm">
            {filteredContacts.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500">
                  Brak wyników pasujących do wybranych filtrów.
                </td>
              </tr>
            ) : (
              filteredContacts.map((contact) => {
                const isEditing = editingEmail === contact.email;
                const isExpanded = expandedEmail === contact.email;
                const isChecked = selectedEmails.has(contact.email);

                return (
                  <Fragment key={contact.email}>
                    <tr className="hover:bg-slate-50/70 transition-colors align-top">
                      <td className="py-3 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleOne(contact.email)}
                          aria-label={`Zaznacz ${contact.email}`}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                        />
                      </td>

                      <td className="py-3 px-3">
                        {isEditing ? (
                          <div className="space-y-2 max-w-xs">
                            <input
                              type="text"
                              value={draftName}
                              onChange={(e) => setDraftName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEdit();
                                if (e.key === 'Escape') cancelEdit();
                              }}
                              placeholder="Imię i nazwisko lub nazwa działu"
                              autoFocus
                              className="w-full px-2.5 py-1.5 text-sm border border-blue-600 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                            />
                            <input
                              type="text"
                              value={draftRole}
                              onChange={(e) => setDraftRole(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveEdit();
                                if (e.key === 'Escape') cancelEdit();
                              }}
                              placeholder="Stanowisko / funkcja (opcjonalnie)"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={saveEdit}
                                className="px-2.5 py-1 text-xs font-medium text-white bg-blue-700 rounded hover:bg-blue-800 whitespace-nowrap"
                              >
                                Zapisz
                              </button>
                              <button
                                type="button"
                                onClick={cancelEdit}
                                className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 rounded whitespace-nowrap"
                              >
                                Anuluj
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 leading-snug">
                              {contact.recipientName || (
                                <span className="text-slate-400 font-normal">Nieznany adresat</span>
                              )}
                            </div>
                            {contact.role && (
                              <div className="mt-0.5 text-xs text-slate-500 leading-snug">
                                {contact.role}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          {isSafeEmail(contact.email) ? (
                            <a
                              href={`mailto:${contact.email}`}
                              className="font-mono text-[13px] text-slate-900 hover:text-blue-700 hover:underline break-all"
                            >
                              {contact.email}
                            </a>
                          ) : (
                            <span className="font-mono text-[13px] text-slate-900 break-all">
                              {contact.email}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopyEmail(contact.email)}
                            aria-label={`Kopiuj adres ${contact.email}`}
                            title="Kopiuj adres e-mail"
                            className="p-1 rounded text-slate-400 hover:text-slate-900 hover:bg-slate-100 shrink-0 transition-colors"
                          >
                            {copiedKey === `email:${contact.email}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        {contact.verification ? (
                          <div className="space-y-0.5" title={contact.verification.reasons.join(' · ')}>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                                contact.verification.status === 'valid'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : contact.verification.status === 'risky'
                                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                                    : 'bg-red-50 border-red-200 text-red-700'
                              }`}
                            >
                              {contact.verification.status === 'valid' ? (
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                              ) : contact.verification.status === 'risky' ? (
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                              ) : (
                                <XCircle className="w-3 h-3 shrink-0" />
                              )}
                              <span>
                                {contact.verification.status === 'valid'
                                  ? `MX OK · ${contact.verification.score}`
                                  : contact.verification.isDisposable
                                    ? 'Tymczasowy'
                                    : contact.verification.isNoReply
                                      ? 'No-reply'
                                      : contact.verification.status === 'risky'
                                        ? `Ograniczony · ${contact.verification.score}`
                                        : 'Brak MX'}
                              </span>
                            </span>
                            {contact.verification.mxHosts[0] && (
                              <div className="text-[10px] font-mono text-slate-500 truncate max-w-[160px]">
                                {contact.verification.mxHosts[0]}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Niesprawdzony</span>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        <div className="text-xs text-slate-600 flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-slate-700">
                            {labelCategory(contact.category)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="text-slate-500">
                            {labelNameSource(contact.nameSource)}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        {isSafeHttpUrl(contact.sourceUrl) ? (
                          <a
                            href={contact.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-mono text-slate-600 hover:text-blue-700 hover:underline max-w-[200px]"
                            title={contact.sourceUrl}
                          >
                            <span className="truncate">
                              {formatShortPath(contact.sourceUrl, primaryHost)}
                            </span>
                            <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-500">Wklejona treść</span>
                        )}
                      </td>

                      <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => (isEditing ? cancelEdit() : startEditing(contact))}
                            aria-label={`Edytuj adresata dla ${contact.email}`}
                            title="Edytuj nazwę adresata"
                            className="p-1.5 rounded text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                          >
                            {isEditing ? (
                              <X className="w-3.5 h-3.5" />
                            ) : (
                              <Pencil className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {(contact.contextSnippet || contact.verification) && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedEmail((curr) =>
                                  curr === contact.email ? null : contact.email
                                )
                              }
                              aria-label={`Pokaż szczegóły dla ${contact.email}`}
                              title="Pokaż kontekst i szczegóły weryfikacji"
                              className="p-1.5 rounded text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (contact.contextSnippet || contact.verification) && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={7} className="px-4 py-2.5 pl-14 text-xs text-slate-600 space-y-1.5">
                          {contact.verification && (
                            <div>
                              <span className="font-medium text-slate-700 mr-2">
                                Weryfikacja MX ({contact.verification.score}/100):
                              </span>
                              <span>{contact.verification.reasons.join(' · ')}</span>
                            </div>
                          )}
                          {contact.contextSnippet && (
                            <div>
                              <span className="font-medium text-slate-700 mr-2">
                                Fragment ze strony:
                              </span>
                              <span className="font-mono text-[12px] text-slate-600 break-words">
                                {contact.contextSnippet}
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ContactsTableSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Trwa skanowanie strony">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-6 py-4 border-y border-slate-200">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <div className="h-3 w-24 bg-slate-200 rounded" />
            <div className="h-6 w-14 bg-slate-200 rounded" />
          </div>
        ))}
      </div>

      <div className="border border-slate-200 rounded-lg overflow-hidden">
        <div className="h-10 bg-slate-50 border-b border-slate-200" />
        <div className="divide-y divide-slate-200">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-12 px-4 flex items-center gap-6">
              <div className="h-4 w-4 bg-slate-200 rounded" />
              <div className="h-4 w-40 bg-slate-200 rounded" />
              <div className="h-4 w-52 bg-slate-200 rounded" />
              <div className="h-4 w-28 bg-slate-100 rounded hidden md:block" />
              <div className="h-4 w-24 bg-slate-100 rounded ml-auto hidden sm:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
