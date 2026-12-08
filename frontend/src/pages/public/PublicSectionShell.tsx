import React from 'react';
import { Link } from 'react-router-dom';
import { Entry } from '../../types';
import { SECTION_DEFS } from '../../routes/sections';
import { SectionFlow } from '../../components/navigation/SectionFlow';

interface PublicSectionShellProps {
  sectionName: string;
  entries?: Entry[];
  title?: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  compactHeader?: boolean;
  hideSectionFlow?: boolean;
  children: React.ReactNode;
}

export function PublicSectionShell({
  sectionName,
  title,
  subtitle,
  rightSlot,
  compactHeader = false,
  hideSectionFlow = false,
  children,
}: PublicSectionShellProps) {
  const section = SECTION_DEFS.find((s) => s.name === sectionName);
  if (!section) return null;

  return (
    <div className={compactHeader ? 'flex flex-col gap-2.5 sm:gap-4' : 'flex flex-col gap-3 sm:gap-6'}>
      {/* Compact Editorial Header — Tight Mobile Spacing & Instant Fold Access */}
      <header
        className={
          compactHeader
            ? 'flex flex-col gap-1 border-b border-line pb-2.5 sm:gap-1.5 sm:pb-3'
            : 'flex flex-col gap-1.5 border-b border-line pb-2.5 sm:gap-2.5 sm:pb-5'
        }
      >
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-semibold text-muted">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center -my-2 transition-colors hover:text-accent-text md:my-0 md:min-h-[28px]"
          >
            Home
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-ink">{section.name}</span>
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-2.5">
          <div className="min-w-0 max-w-3xl">
            <h1
              className={
                compactHeader
                  ? 'text-xl font-black tracking-tight text-ink sm:text-2xl'
                  : 'text-[1.375rem] leading-tight font-black tracking-tight text-ink sm:text-4xl'
              }
            >
              {title || section.name}
            </h1>
            <p
              className={
                compactHeader
                  ? 'mt-0.5 text-xs leading-snug text-muted sm:text-[13px]'
                  : 'mt-1 text-xs leading-relaxed text-muted sm:mt-1.5 sm:text-sm'
              }
            >
              {subtitle || section.description}
            </p>
          </div>
          {rightSlot && <div className="min-w-0 max-w-full">{rightSlot}</div>}
        </div>
      </header>

      <div className="min-w-0 max-w-full">{children}</div>

      {!hideSectionFlow && <SectionFlow currentName={sectionName} />}
    </div>
  );
}
