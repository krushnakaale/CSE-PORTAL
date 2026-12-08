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
      className="mt-3 flex flex-wrap items-center justify-between gap-x-4 border-t border-line sm:mt-8 sm:rounded-xl sm:border sm:bg-surface sm:px-5 sm:py-3.5"
    >
      <div>
        {prevItem ? (
          <Link
            to={prevItem.path}
            className="inline-flex min-h-[44px] items-center text-xs font-semibold text-accent-text hover:underline sm:rounded-lg sm:border sm:border-line sm:bg-bg sm:px-3.5 sm:py-2"
          >
            ← {prevItem.name}
          </Link>
        ) : (
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
            START // HOME
          </span>
        )}
      </div>

      <span className="hidden font-mono text-[11px] font-bold uppercase tracking-widest text-muted sm:inline">
        PAGE {String(idx + 1).padStart(2, '0')} / {String(ALL_PUBLIC_PATHS.length).padStart(2, '0')}
      </span>

      <div>
        <Link
          to={nextItem.path}
          className="inline-flex min-h-[44px] items-center text-xs font-bold text-accent-text hover:underline sm:rounded-lg sm:bg-accent sm:px-3.5 sm:py-2 sm:text-white"
        >
          {nextItem.name === 'Home' ? 'Back to Home ↺' : `Next: ${nextItem.name} →`}
        </Link>
      </div>
    </div>
  );
}
