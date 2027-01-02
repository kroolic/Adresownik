import { Plus, StickyNote, Tag, X } from 'lucide-react';
import { useState } from 'react';

const PRESET_TAGS = ['Własna', 'Lab', 'Do poprawy', 'Zweryfikowana', 'Monitoring'];

interface RecordTagsNotesBarProps {
  tags: string[];
  notes: string;
  onUpdate: (next: { tags?: string[]; notes?: string }) => void;
}

export function RecordTagsNotesBar({ tags, notes, onUpdate }: RecordTagsNotesBarProps) {
  const [tagInput, setTagInput] = useState('');
  const [notesOpen, setNotesOpen] = useState(Boolean(notes.trim()));

  const addTag = (raw: string) => {
    const clean = raw.trim().slice(0, 32);
    if (!clean) return;
    if (tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTagInput('');
      return;
    }
    onUpdate({ tags: [...tags, clean] });
    setTagInput('');
  };

  const removeTag = (target: string) => {
    onUpdate({ tags: tags.filter((t) => t !== target) });
  };

  return (
    <div className="border border-slate-200 rounded-xl bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 mr-1">
            <Tag className="w-3.5 h-3.5 text-blue-700" />
            <span>Tagi:</span>
          </span>
          {tags.map((t) => (
            <span
              key={t}
              className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200 rounded-md"
            >
              <span>{t}</span>
              <button
                type="button"
                onClick={() => removeTag(t)}
                aria-label={`Usuń tag ${t}`}
                className="text-blue-600 hover:text-blue-900"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}

          {PRESET_TAGS.filter((p) => !tags.some((t) => t.toLowerCase() === p.toLowerCase())).map(
            (preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => addTag(preset)}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 text-[11px] font-medium text-slate-500 bg-slate-50 border border-dashed border-slate-300 rounded-md hover:border-blue-400 hover:text-blue-700 transition-colors"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>{preset}</span>
              </button>
            )
          )}
        </div>

        <button
          type="button"
          onClick={() => setNotesOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:border-blue-300 hover:text-blue-700 transition-colors shrink-0"
        >
          <StickyNote className="w-3.5 h-3.5 text-blue-700" />
          <span>{notes.trim() ? 'Notatki (zapisane)' : 'Dodaj notatkę do PDF'}</span>
        </button>
      </div>

      <div className="flex items-center gap-2 max-w-sm">
        <input
          type="text"
          value={tagInput}
          maxLength={32}
          onChange={(e) => setTagInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTag(tagInput);
            }
          }}
          placeholder="Wpisz własny tag i naciśnij Enter..."
          className="flex-1 px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-blue-700"
        />
        <button
          type="button"
          onClick={() => addTag(tagInput)}
          disabled={!tagInput.trim()}
          className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-slate-300 disabled:opacity-45"
        >
          Dodaj
        </button>
      </div>

      {notesOpen && (
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-slate-500">
            Notatki własne (zapisywane lokalnie w przeglądarce i dołączane do raportu PDF / Markdown):
          </label>
          <textarea
            rows={3}
            value={notes}
            maxLength={4000}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            placeholder="Np. Do wdrożenia HSTS i odnowienia SSL przed końcem miesiąca..."
            className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-700"
          />
        </div>
      )}
    </div>
  );
}
