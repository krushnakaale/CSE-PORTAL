import React, { createContext, useContext, useEffect, useState } from 'react';
import { AppearanceMode, User } from '../types';
import { api } from '../services/api';

interface ThemeContextValue {
  mode: AppearanceMode;
  setMode: (mode: AppearanceMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ user, children }: { user: User | null; children: React.ReactNode }) {
  const [mode, setModeState] = useState<AppearanceMode>(() => {
    const initialMode = document.documentElement.dataset.mode;
    return initialMode === 'light' || initialMode === 'dark' ? initialMode : 'system';
  });
  const username = user?.username;

  useEffect(() => {
    if (!username) return;
    let current = true;
    api<{ mode: AppearanceMode }>('preferences')
      .then(({ mode: savedMode }) => {
        if (current && (savedMode === 'light' || savedMode === 'dark' || savedMode === 'system')) {
          setModeState(savedMode);
        }
      })
      .catch(() => {});
    return () => { current = false; };
  }, [username]);

  useEffect(() => {
    document.documentElement.dataset.mode = mode;
    try {
      localStorage.setItem('mode', mode);
    } catch {
      // Apply the preference for this page even when browser storage is unavailable.
    }
  }, [mode]);

  function setMode(nextMode: AppearanceMode) {
    setModeState(nextMode);
    if (username) api('preferences', 'PUT', { mode: nextMode }).catch(() => {});
  }

  return <ThemeContext.Provider value={{ mode, setMode }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
