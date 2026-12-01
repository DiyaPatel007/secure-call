"use client";

import { createContext, useContext, useEffect, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

export type ThemeMode = "light" | "dark" | "system";

type ThemeContextValue = {
  theme: ThemeMode;
  resolvedTheme: "light" | "dark";
  setTheme: (mode: ThemeMode) => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  theme: "system",
  resolvedTheme: "dark",
  setTheme: () => {},
});

const STORAGE_KEY = "lms-theme";
const THEME_EVENT = "lms-theme-change";
const LIGHT_QUERY = "(prefers-color-scheme: light)";

function readStoredTheme(): ThemeMode | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" || stored === "system" ? stored : null;
  } catch {
    return null;
  }
}

// Fires when this tab calls setTheme, or another tab changes localStorage.
function subscribeToStoredTheme(onChange: () => void) {
  window.addEventListener(THEME_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(THEME_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function subscribeToSystemTheme(onChange: () => void) {
  const mq = window.matchMedia(LIGHT_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

export function ThemeProvider({
  children,
  defaultTheme = "light", // like the college ERP
}: {
  children: React.ReactNode;
  defaultTheme?: ThemeMode;
}) {
  // The chosen theme lives in localStorage and the OS preference in a media query:
  // both are outside React, so read them with useSyncExternalStore. The server
  // snapshot (defaultTheme / dark) is used for the first render, so hydration matches.
  const theme = useSyncExternalStore(
    subscribeToStoredTheme,
    () => readStoredTheme() ?? defaultTheme,
    () => defaultTheme,
  );
  const prefersLight = useSyncExternalStore(
    subscribeToSystemTheme,
    () => window.matchMedia(LIGHT_QUERY).matches,
    () => false,
  );
  const resolvedTheme: "light" | "dark" =
    theme === "system" ? (prefersLight ? "light" : "dark") : theme;

  // Apply it to the page (this effect only updates the DOM, it sets no React state).
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);

  const setTheme = (mode: ThemeMode) => {
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {}
    window.dispatchEvent(new Event(THEME_EVENT)); // re-read the store in this tab

    // Persist asynchronously if user is logged in (ignore errors when anonymous)
    fetch("/api/me/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ themePreference: mode }),
    }).catch(() => {});
  };

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

// One icon button: a moon in light mode (switch to dark), a sun in dark mode (switch to light).
// "onDark" styles it for the charcoal header bar.
export function ThemeToggle({ onDark = false }: { onDark?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";
  const Icon = isDark ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={label}
      title={label}
      className={`grid size-9 place-items-center rounded-sm transition-colors ${
        onDark
          ? "text-nav-ink/90 hover:bg-white/10 hover:text-nav-ink"
          : "border border-line bg-surface text-ink hover:border-brand hover:text-brand-ink"
      }`}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}
