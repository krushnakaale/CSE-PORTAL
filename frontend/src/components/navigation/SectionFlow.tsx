import React from 'react';
import { Link } from 'react-router-dom';
import { ALL_PUBLIC_PATHS } from '../../routes/sections';

export function SectionFlow({ currentName }: { currentName: string }) {
  const idx = ALL_PUBLIC_PATHS.findIndex((p) => p.name === currentName);
  const prevItem = idx > 0 ? ALL_PUBLIC_PATHS[idx - 1] : null;
  const nextItem =
    idx >= 0 && idx < ALL_PUBLIC_PATHS.length - 1
      ? ALL_PUBLIC_PATHS[idx + 1]
      : ALL_PUBLIC_PATHS[0];

  return (
    <div
      aria-label="Page navigation"
      className="studio-card mt-5 flex flex-wrap items-center justify-between gap-2.5 border border-line bg-surface px-3.5 py-2.5 shadow-xs sm:mt-8 sm:px-5 sm:py-3.5"
    >
      <div>
        {prevItem ? (
          <Link
            to={prevItem.path}
            className="studio-btn inline-flex min-h-[44px] items-center border border-line bg-bg px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-accent-text hover:text-accent-text"
          >
            ← {prevItem.name}
          </Link>
        ) : (
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
            START // HOME
          </span>
        )}
      </div>

      <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-muted">
        PAGE {String(idx + 1).padStart(2, '0')} / {String(ALL_PUBLIC_PATHS.length).padStart(2, '0')}
      </span>

      <div>
        <Link
          to={nextItem.path}
          className="studio-btn inline-flex min-h-[44px] items-center bg-accent px-3.5 py-2 text-xs font-bold text-white transition hover:brightness-90"
        >
          {nextItem.name === 'Home' ? 'Back to Home ↺' : `Next: ${nextItem.name} →`}
        </Link>
      </div>
    </div>
  );
}
