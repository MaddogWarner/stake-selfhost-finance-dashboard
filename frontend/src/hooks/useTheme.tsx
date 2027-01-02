import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export type ResolvedTheme = 'light' | 'dark';
export type ThemePreference = 'system' | ResolvedTheme;

const STORAGE_KEY = 'color-scheme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function readStoredPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Storage may be blocked; fall back to system preference.
  }
  return 'system';
}

function readSystemTheme(): ResolvedTheme {
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

function applyThemeToDocument(preference: ThemePreference, resolved: ResolvedTheme): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = preference === 'system' ? 'light dark' : preference;
  }
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.dataset.theme = resolved;
}

/** Apply persisted or OS color scheme synchronously before React renders. */
export function initTheme(): void {
  const preference = readStoredPreference();
  const resolved = preference === 'system' ? readSystemTheme() : preference;
  applyThemeToDocument(preference, resolved);
}

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(readStoredPreference);
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(readSystemTheme);
  const resolved: ResolvedTheme = preference === 'system' ? systemTheme : preference;

  useEffect(() => {
    applyThemeToDocument(preference, resolved);
  }, [preference, resolved]);

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    const onMediaChange = (event: MediaQueryListEvent) => {
      // Never delete a stored override when the OS scheme changes to match it.
      setSystemTheme(event.matches ? 'dark' : 'light');
    };
    media.addEventListener('change', onMediaChange);

    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) {
        setPreference(readStoredPreference());
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      media.removeEventListener('change', onMediaChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    // Two-state toggle: flip the rendered theme; revert to system (remove stored override)
    // when the target matches the current OS preference.
    const currentSystem = readSystemTheme();
    const target: ResolvedTheme = resolved === 'dark' ? 'light' : 'dark';
    const next: ThemePreference = target === currentSystem ? 'system' : target;
    try {
      if (next === 'system') {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
      // Apply in-memory even if persistence is blocked.
    }
    setPreference(next);
  }, [resolved]);

  return (
    <ThemeContext.Provider value={{ preference, resolved, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
