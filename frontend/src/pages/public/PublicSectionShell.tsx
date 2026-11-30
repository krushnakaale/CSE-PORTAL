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
  children: React.ReactNode;
}

export function PublicSectionShell({
  sectionName,
  title,
  subtitle,
  rightSlot,
  children,
}: PublicSectionShellProps) {
  const section = SECTION_DEFS.find((s) => s.name === sectionName);
  if (!section) return null;

  return (
    <div className="flex flex-col gap-8">
      {/* Clean Editorial Header — Zero Repetitive Banners or Sidebars */}
      <header className="flex flex-col gap-3 border-b border-line pb-6">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-muted">
          <Link to="/" className="transition-colors hover:text-accent-text">
            Home
          </Link>
          <span aria-hidden="true">/</span>
          <span className="text-ink">{section.name}</span>
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 max-w-3xl">
            <h1 className="text-3xl font-black tracking-tight text-ink sm:text-5xl">
              {title || section.name}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted sm:text-base">
              {subtitle || section.description}
            </p>
          </div>
          {rightSlot && <div className="min-w-0 max-w-full">{rightSlot}</div>}
        </div>
      </header>

      <div className="min-w-0 max-w-full">{children}</div>

      <SectionFlow currentName={sectionName} />
    </div>
  );
}
