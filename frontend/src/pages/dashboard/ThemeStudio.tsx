import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Eye, Palette, RotateCcw, Sparkles } from 'lucide-react';
import { api } from '../../services/api';
import { StudioTheme } from '../../types';
import { BUILTIN_THEMES } from '../../themes/themeConfig';
import { useTheme } from '../../themes/ThemeContext';
import { Badge, StatusAlert } from '../../components/ui/UiPrimitives';

export function ThemeStudio() {
  const {
    theme,
    setTheme,
    studioOverride,
    previewOverride,
    setPreviewOverride,
    refreshPublishedTheme,
  } = useTheme();

  const [slug, setSlug] = useState(studioOverride?.slug || 'cse-custom');
  const [name, setName] = useState(studioOverride?.name || 'Custom Department Accent');
  const [accent, setAccent] = useState(studioOverride?.accent || '#2563EB');
  const [cardRadius, setCardRadius] = useState(studioOverride?.card_radius_px || 12);
  const [buttonRadius, setButtonRadius] = useState(studioOverride?.button_radius_px || 8);
  const [fontHeading, setFontHeading] = useState<'Plus Jakarta Sans' | 'Inter' | 'System Sans'>(
    studioOverride?.font_heading || 'Plus Jakarta Sans'
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const { data: savedThemes = [], refetch } = useQuery<StudioTheme[]>({
    queryKey: ['admin-themes'],
    queryFn: () => api<StudioTheme[]>('admin/themes'),
  });

  const draftPayload: StudioTheme = {
    slug: slug.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
    name,
    accent,
    card_radius_px: cardRadius,
    button_radius_px: buttonRadius,
    font_heading: fontHeading,
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await api('admin/themes', 'POST', draftPayload);
      setStatus(`Saved theme draft "${name}". Click Publish to apply site-wide.`);
      await refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save theme');
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async (targetSlug: string) => {
    setBusy(true);
    setError('');
    try {
      await api(`admin/themes/${encodeURIComponent(targetSlug)}/publish`, 'POST');
      setPreviewOverride(null);
      await refreshPublishedTheme();
      await refetch();
      setStatus(`Published theme "${targetSlug}" to all visitors.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish theme');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setError('');
    try {
      await api('admin/themes/reset', 'POST');
      setPreviewOverride(null);
      await refreshPublishedTheme();
      await refetch();
      setStatus('Reset to built-in portal theme tokens.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-accent-text">
            APPEARANCE ENGINE
          </span>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Theme studio
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {previewOverride ? (
            <button
              type="button"
              onClick={() => setPreviewOverride(null)}
              className="studio-btn border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-700 dark:text-amber-300"
            >
              Exit Live Preview
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPreviewOverride(draftPayload)}
              className="studio-btn inline-flex items-center gap-1.5 border border-line bg-surface px-4 py-2 text-xs font-bold text-ink hover:border-accent-text"
            >
              <Eye className="h-3.5 w-3.5" /> Live Preview Draft
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            disabled={busy}
            className="studio-btn inline-flex items-center gap-1.5 border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink hover:border-accent-text"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Overrides
          </button>
        </div>
      </div>

      <StatusAlert kind="success" message={status} onClose={() => setStatus('')} />
      <StatusAlert kind="error" message={error} onClose={() => setError('')} />

      {/* 6 Protected Built-in Theme Presets */}
      <div className="studio-card border border-line bg-surface p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-bold text-ink">Protected Built-in Presets (18 Theme × Mode combinations)</h3>
          <Badge>{theme}</Badge>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {BUILTIN_THEMES.map((preset) => {
            const active = theme === preset.name;
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => setTheme(preset.name)}
                className={`studio-card flex items-center justify-between border p-3.5 text-left transition ${
                  active
                    ? 'border-accent bg-accent/10'
                    : 'border-line bg-bg hover:border-accent-text'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="h-8 w-8 rounded-lg border border-black/10"
                    style={{ backgroundColor: preset.primary }}
                  />
                  <div>
                    <div className="text-sm font-bold text-ink">{preset.name}</div>
                    <div className="text-xs text-muted">{preset.styleNote}</div>
                  </div>
                </div>
                {active && <Check className="h-4 w-4 text-accent-text" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Studio Editor */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]">
        <form
          onSubmit={handleSaveDraft}
          className="studio-card flex flex-col gap-4 border border-line bg-surface p-6 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-accent-text" />
            <h3 className="text-lg font-bold text-ink">Customize Validated Design Tokens</h3>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Preset Slug
              <input
                required
                pattern="[a-z0-9-]+"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase())}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Display Name
              <input required value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Primary Accent Color ({accent})
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={accent}
                  onChange={(e) => {
                    setAccent(e.target.value);
                    if (previewOverride) setPreviewOverride({ ...draftPayload, accent: e.target.value });
                  }}
                  className="h-11 w-14 cursor-pointer p-1"
                />
                <input
                  value={accent}
                  onChange={(e) => setAccent(e.target.value)}
                  className="flex-1 font-mono text-xs"
                />
              </div>
            </label>

            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Heading Font Family
              <select
                value={fontHeading}
                onChange={(e) =>
                  setFontHeading(e.target.value as 'Plus Jakarta Sans' | 'Inter' | 'System Sans')
                }
              >
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                <option value="Inter">Inter</option>
                <option value="System Sans">System Sans</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Card Radius: {cardRadius}px
              <input
                type="range"
                min={4}
                max={24}
                value={cardRadius}
                onChange={(e) => setCardRadius(Number(e.target.value))}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              Button Radius: {buttonRadius}px
              <input
                type="range"
                min={4}
                max={20}
                value={buttonRadius}
                onChange={(e) => setButtonRadius(Number(e.target.value))}
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="submit"
              disabled={busy}
              className="studio-btn bg-accent px-5 py-2.5 text-sm font-bold text-white hover:brightness-90 disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Save Theme Draft'}
            </button>
          </div>
        </form>

        {/* Saved Custom Themes */}
        <div className="studio-card flex flex-col gap-3 border border-line bg-surface p-6 shadow-xs">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-accent-text" />
            <h3 className="text-lg font-bold text-ink">Saved &amp; Published Presets</h3>
          </div>
          {savedThemes.map((t) => (
            <div
              key={t.slug}
              className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg p-3.5"
            >
              <div className="flex items-center gap-3">
                <span className="h-7 w-7 rounded-lg" style={{ backgroundColor: t.accent }} />
                <div>
                  <div className="text-sm font-bold text-ink">{t.name}</div>
                  <div className="font-mono text-[11px] text-muted">
                    {t.slug} · R:{t.card_radius_px}px
                  </div>
                </div>
              </div>
              {t.published ? (
                <Badge variant="success">Published</Badge>
              ) : (
                <button
                  type="button"
                  onClick={() => handlePublish(t.slug)}
                  className="studio-btn bg-accent px-3 py-1.5 text-xs font-bold text-white hover:brightness-90"
                >
                  Publish
                </button>
              )}
            </div>
          ))}
          {!savedThemes.length && (
            <p className="text-sm text-muted">
              No custom drafts saved yet. Configure tokens on the left and save a draft.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
