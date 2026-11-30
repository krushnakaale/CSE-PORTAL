import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { Entry } from '../../types';
import { SECTION_DEFS, sectionPath } from '../../routes/sections';

export function GlobalSearchModal({
  open,
  onClose,
  entries,
}: {
  open: boolean;
  onClose: () => void;
  entries: Entry[];
}) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matchingSections = SECTION_DEFS.filter(
    (s) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.tagline.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q)
  ).slice(0, 6);

  const matchingEntries = q
    ? entries
        .filter(
          (e) =>
            e.published &&
            (e.title + ' ' + e.body + ' ' + e.category).toLowerCase().includes(q)
        )
        .slice(0, 10)
    : entries.filter((e) => e.published).slice(0, 5);

  const go = (to: string) => {
    navigate(to);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/65 p-4 pt-16 backdrop-blur-xs sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label="Global department search"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Search className="h-5 w-5 shrink-0 text-accent-text" />
          <input
            autoFocus
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search faculty, notices, academics, events, projects..."
            aria-label="Search department portal"
            className="w-full border-0 bg-transparent p-1 text-sm font-medium outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close global search"
            className="rounded-lg border border-line bg-bg p-1.5 text-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-4">
          <div className="mb-4">
            <p className="mb-2 px-2 font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
              Department Sections
            </p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {matchingSections.map((sec) => (
                <button
                  key={sec.slug}
                  type="button"
                  onClick={() => go(sec.path)}
                  className="flex items-center justify-between rounded-xl border border-line bg-bg px-3 py-2 text-left transition hover:border-accent-text"
                >
                  <div>
                    <div className="text-sm font-bold text-ink">{sec.name}</div>
                    <div className="text-xs text-muted">{sec.tagline}</div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-accent-text" />
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 px-2 font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
              {q ? 'Matching Records' : 'Recent Published Updates'}
            </p>
            {matchingEntries.length ? (
              <div className="flex flex-col gap-1.5">
                {matchingEntries.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => go(sectionPath(item.category))}
                    className="flex items-start justify-between gap-3 rounded-xl border border-line bg-bg px-3.5 py-2.5 text-left transition hover:border-accent-text"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-accent-text">
                        {item.category}
                      </span>
                      <div className="truncate text-sm font-bold text-ink">{item.title}</div>
                    </div>
                    <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-muted" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="px-2 py-3 text-sm text-muted">
                No published entries match "{query}".
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
