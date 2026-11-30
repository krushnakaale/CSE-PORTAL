import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppearanceMode, StudioTheme, THEMES, User } from '../types';
import { api } from '../services/api';

interface ThemeContextValue {
  theme: string;
  mode: AppearanceMode;
  studioOverride: StudioTheme | null;
  previewOverride: StudioTheme | null;
  setTheme: (theme: string) => void;
  setMode: (mode: AppearanceMode) => void;
  setPreviewOverride: (override: StudioTheme | null) => void;
  refreshPublishedTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

function applySafeStudioTokens(override: StudioTheme | null) {
  const root = document.documentElement;
  if (!override) {
    root.style.removeProperty('--accent');
    root.style.removeProperty('--accent-text');
    root.style.removeProperty('--radius-card');
    root.style.removeProperty('--radius-btn');
    root.style.removeProperty('--font-heading-override');
    return;
  }
  if (HEX_RE.test(override.accent)) {
    root.style.setProperty('--accent', override.accent);
    root.style.setProperty('--accent-text', override.accent);
  }
  const cardPx = Math.min(24, Math.max(4, Number(override.card_radius_px) || 12));
  const btnPx = Math.min(20, Math.max(4, Number(override.button_radius_px) || 8));
  root.style.setProperty('--radius-card', `${cardPx}px`);
  root.style.setProperty('--radius-btn', `${btnPx}px`);

  const fontMap: Record<string, string> = {
    'Plus Jakarta Sans': '"Plus Jakarta Sans"',
    Inter: '"Inter"',
    'System Sans': 'system-ui',
  };
  const chosenFont = fontMap[override.font_heading] || '"Plus Jakarta Sans"';
  root.style.setProperty('--font-heading-override', chosenFont);
}

export function ThemeProvider({
  user,
  children,
}: {
  user: User | null;
  children: React.ReactNode;
}) {
  const [theme, setThemeState] = useState<string>(
    () => localStorage.getItem('theme') || THEMES[0]
  );
  const [mode, setModeState] = useState<AppearanceMode>(
    () => (localStorage.getItem('mode') as AppearanceMode) || 'system'
  );
  const [studioOverride, setStudioOverride] = useState<StudioTheme | null>(null);
  const [previewOverride, setPreviewOverride] = useState<StudioTheme | null>(null);
  const [userPickedBuiltIn, setUserPickedBuiltIn] = useState(false);

  async function refreshPublishedTheme() {
    try {
      const res = await api<{ theme: StudioTheme | null }>('themes/published');
      setStudioOverride(res.theme ?? null);
    } catch {
      // ignore offline
    }
  }

  useEffect(() => {
    refreshPublishedTheme();
  }, []);

  useEffect(() => {
    if (!user) return;
    api<{ theme: string; mode: AppearanceMode }>('preferences')
      .then((pref) => {
        if (pref.theme && THEMES.includes(pref.theme as (typeof THEMES)[number])) {
          setThemeState(pref.theme);
        }
        if (pref.mode === 'light' || pref.mode === 'dark' || pref.mode === 'system') {
          setModeState(pref.mode);
        }
      })
      .catch(() => {});
  }, [user?.username]);

  useEffect(() => {
    const idx = THEMES.indexOf(theme as (typeof THEMES)[number]);
    document.documentElement.dataset.theme = String(idx >= 0 ? idx : 0);
    document.documentElement.dataset.mode = mode;
    localStorage.setItem('theme', theme);
    localStorage.setItem('mode', mode);
  }, [theme, mode]);

  useEffect(() => {
    const active = previewOverride ?? (userPickedBuiltIn ? null : studioOverride);
    applySafeStudioTokens(active);
  }, [previewOverride, studioOverride, userPickedBuiltIn]);

  const setTheme = (nextTheme: string) => {
    setUserPickedBuiltIn(true);
    setThemeState(nextTheme);
    if (user) {
      api('preferences', 'PUT', { theme: nextTheme, mode }).catch(() => {});
    }
  };

  const setMode = (nextMode: AppearanceMode) => {
    setModeState(nextMode);
    if (user) {
      api('preferences', 'PUT', { theme, mode: nextMode }).catch(() => {});
    }
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        mode,
        studioOverride,
        previewOverride,
        setTheme,
        setMode,
        setPreviewOverride,
        refreshPublishedTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
