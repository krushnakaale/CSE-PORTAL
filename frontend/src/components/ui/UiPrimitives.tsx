import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import type { SectionMeta } from '../../routes/sections';

export function Badge({
  children,
  variant = 'soft',
  className = '',
}: {
  children: React.ReactNode;
  variant?: 'solid' | 'soft' | 'outline' | 'danger' | 'success' | 'warning';
  className?: string;
}) {
  const styles: Record<string, string> = {
    solid: 'bg-accent text-white',
    soft: 'bg-accent/12 text-accent-text',
    outline: 'border border-line bg-bg text-ink',
    danger: 'border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400',
    success: 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
    warning: 'border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${styles[variant]} ${className}`}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title?: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="studio-card border border-dashed border-line bg-surface p-8 text-center shadow-xs">
      {title && <h3 className="mb-1 text-base font-bold text-ink">{title}</h3>}
      <p className="text-sm text-muted">{message}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="studio-btn mt-4 border border-line bg-bg px-4 py-2 text-xs font-semibold text-ink transition hover:border-accent-text hover:text-accent-text"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="studio-card animate-pulse border border-line bg-surface p-5"
        >
          <div className="mb-3 h-4 w-24 rounded-full bg-line/70" />
          <div className="mb-2 h-5 w-3/4 rounded bg-line/70" />
          <div className="h-4 w-full rounded bg-line/50" />
          <div className="mt-2 h-4 w-2/3 rounded bg-line/50" />
        </div>
      ))}
    </div>
  );
}

export function StatusAlert({
  kind = 'info',
  message,
  onClose,
}: {
  kind?: 'info' | 'error' | 'success';
  message: string;
  onClose?: () => void;
}) {
  if (!message) return null;
  const tone =
    kind === 'error'
      ? 'border-red-400/50 bg-red-500/10 text-red-700 dark:text-red-300'
      : kind === 'success'
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : 'border-accent/40 bg-accent/10 text-ink';
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      className={`studio-card flex items-center justify-between gap-3 border px-4 py-3 text-sm font-medium ${tone}`}
    >
      <span>{message}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss message"
          className="rounded p-1 opacity-75 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function SearchFilterBar({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 border-b border-line px-1 focus-within:border-accent sm:gap-2.5 sm:rounded-xl sm:border sm:bg-surface sm:px-3.5 sm:py-1.5">
      <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-h-[44px] min-w-0 w-full border-0 bg-transparent px-1 py-0 text-sm outline-none sm:min-h-0 sm:p-1.5"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="min-h-[44px] shrink-0 px-2.5 text-xs font-semibold text-accent-text hover:underline sm:min-h-0 sm:rounded-lg sm:border sm:border-line sm:bg-bg sm:py-1"
        >
          Clear
        </button>
      )}
    </div>
  );
}

export function PageHeroBanner({
  section,
  sectionNumber,
  count,
}: {
  section: SectionMeta;
  sectionNumber: number;
  count: number;
}) {
  const num = String(sectionNumber).padStart(2, '0');
  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-semibold text-muted">
        <Link to="/" className="hover:text-accent-text">
          Home
        </Link>
        <span aria-hidden="true">/</span>
        <span className="font-mono text-accent-text">SEC {num}</span>
        <span aria-hidden="true">/</span>
        <span className="text-ink">{section.name}</span>
      </nav>

      <section className="flex items-center justify-between gap-6 overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br from-secondary to-accent p-6 text-white shadow-xl sm:p-10 lg:p-12">
        <div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-slate-300">
            SEC // {num} · {section.group.toUpperCase()}
          </span>
          <h1 className="mt-2.5 mb-2 text-3xl font-black tracking-tight sm:text-5xl">
            {section.tagline}
          </h1>
          <p className="max-w-xl text-sm text-slate-200 sm:text-base">{section.description}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-semibold">
              {count} published {count === 1 ? 'entry' : 'entries'}
            </span>
            {section.topics.slice(0, 3).map((t) => (
              <span
                key={t}
                className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-medium text-slate-100"
              >
                {t}
              </span>
            ))}
          </div>
        </div>
        <span
          aria-hidden="true"
          className="hidden select-none font-black leading-none text-white/15 sm:block sm:text-8xl lg:text-[130px]"
        >
          {num}
        </span>
      </section>
    </div>
  );
}

export function ModalDialog({
  open,
  title,
  onClose,
  children,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-2xl border border-line bg-surface p-6 shadow-2xl`}>
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-line pb-3">
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg border border-line bg-bg p-1.5 text-ink hover:border-accent-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export interface LightboxItem {
  title: string;
  caption?: string;
  imageUrl?: string;
  badge?: string;
}

export function GalleryLightbox({
  items,
  activeIndex,
  onClose,
  onNavigate,
}: {
  items: LightboxItem[];
  activeIndex: number | null;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
}) {
  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onNavigate((activeIndex + 1) % items.length);
      if (e.key === 'ArrowLeft') onNavigate((activeIndex - 1 + items.length) % items.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, items.length, onClose, onNavigate]);

  if (activeIndex === null || !items[activeIndex]) return null;
  const item = items[activeIndex];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative flex w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <div className="flex items-center gap-2.5">
            {item.badge && <Badge variant="solid">{item.badge}</Badge>}
            <span className="font-mono text-xs font-bold text-muted">
              {activeIndex + 1} / {items.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lightbox"
            className="rounded-lg border border-line bg-bg p-1.5 text-ink hover:border-accent-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-[280px] items-center justify-center bg-slate-950/40 p-4 sm:min-h-[380px]">
          {item.imageUrl ? (
            <img
              src={item.imageUrl}
              alt={item.title}
              className="max-h-[60vh] w-auto rounded-xl object-contain"
            />
          ) : (
            <div className="flex h-64 w-full max-w-xl flex-col items-center justify-center rounded-xl border border-white/15 bg-gradient-to-br from-secondary to-accent p-8 text-center text-white">
              <span className="font-mono text-xs uppercase tracking-widest text-blue-200">
                CSE CAMPUS ARCHIVE
              </span>
              <h3 className="mt-2 text-2xl font-black">{item.title}</h3>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line px-6 py-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-bold text-ink">{item.title}</h3>
            {item.caption && <p className="mt-1 text-sm text-muted">{item.caption}</p>}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate((activeIndex - 1 + items.length) % items.length)}
              aria-label="Previous image"
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-line bg-bg px-3 py-2 text-xs font-semibold text-ink hover:border-accent-text"
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </button>
            <button
              type="button"
              onClick={() => onNavigate((activeIndex + 1) % items.length)}
              aria-label="Next image"
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-accent px-3 py-2 text-xs font-bold text-white hover:brightness-90"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * Compact Progressive Disclosure & Responsive Navigation Primitives
 * ========================================================================== */

export function CompactTabs<T extends string>({
  tabs,
  active,
  onChange,
  ariaLabel,
  underlined = false,
}: {
  tabs: Array<{ id: T; label: string; badge?: string | number; icon?: React.ComponentType<{ className?: string }> }>;
  active: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  underlined?: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`no-scrollbar flex max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex-wrap ${
        underlined ? 'max-sm:justify-between' : 'sm:rounded-xl sm:border sm:border-line sm:bg-surface sm:p-1'
      }`}
    >
      {tabs.map((t) => {
        const isActive = active === t.id;
        const Icon = t.icon;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(t.id)}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap px-2 py-1 text-xs font-bold transition sm:min-h-[36px] sm:px-3 sm:py-1.5 ${
              underlined
                ? `border-b-2 ${isActive ? 'border-accent-text text-accent-text' : 'border-transparent text-muted hover:text-ink'}`
                : `rounded-lg ${isActive ? 'bg-accent text-white shadow-xs' : 'text-muted hover:bg-bg hover:text-ink'}`
            }`}
          >
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
            <span>{t.label}</span>
            {t.badge !== undefined && (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                  isActive ? 'bg-white/20 text-white' : 'bg-bg text-ink'
                }`}
              >
                {t.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function AccordionItem({
  title,
  subtitle,
  badge,
  defaultOpen = false,
  children,
}: {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="studio-card border border-line bg-surface shadow-xs">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-bg/50"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-ink">{title}</span>
            {badge}
          </div>
          {subtitle && <p className="mt-0.5 truncate text-xs text-muted">{subtitle}</p>}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && <div className="border-t border-line px-4 py-3.5">{children}</div>}
    </div>
  );
}

export function ExpandableText({
  text,
  maxChars = 170,
  className = 'text-xs leading-relaxed text-muted sm:text-sm',
}: {
  text: string;
  maxChars?: number;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const clean = (text || '').trim();
  const truncated = clean.length > maxChars;
  if (!clean) return null;
  return (
    <div>
      <p className={className}>
        {truncated && !expanded ? `${clean.slice(0, maxChars).trimEnd()}...` : clean}
      </p>
      {truncated && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="mt-1 inline-flex min-h-[44px] items-center text-xs font-bold text-accent-text hover:underline sm:min-h-[36px]"
        >
          {expanded ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  );
}

export function PaginationBar({
  page,
  totalItems,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize && !onPageSizeChange) return null;
  const start = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-y border-line text-xs sm:rounded-xl sm:border sm:bg-surface sm:px-3.5 sm:py-2">
      <span className="font-mono text-muted">
        Showing <strong className="text-ink">{start}–{end}</strong> of <strong className="text-ink">{totalItems}</strong>
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-1 sm:gap-2">
        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-muted">
            <span>Rows</span>
            <select
              aria-label="Items per page"
              value={pageSize}
              onChange={(e) => {
                onPageSizeChange(Number(e.target.value));
                onPageChange(1);
              }}
              className="compact-filter-select min-h-[38px] px-2 py-1 text-xs"
            >
              {[4, 6, 10, 12].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="inline-flex min-h-[44px] items-center gap-1 px-2 font-semibold text-accent-text hover:underline disabled:opacity-40 sm:min-h-[36px] sm:rounded-lg sm:border sm:border-line sm:bg-bg sm:px-3"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </button>
        <span className="font-mono font-bold text-ink">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="inline-flex min-h-[44px] items-center gap-1 px-2 font-semibold text-accent-text hover:underline disabled:opacity-40 sm:min-h-[36px] sm:rounded-lg sm:border sm:border-line sm:bg-bg sm:px-3"
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
