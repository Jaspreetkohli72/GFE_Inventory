"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { Monitor, Moon, Sun } from "lucide-react";

export type ThemeMode = "system" | "light" | "dark";

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  cycleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "system",
  setTheme: () => {},
  cycleTheme: () => {},
});

const STORAGE_KEY = "gfe-theme";

function applyThemeToDom(mode: ThemeMode) {
  if (typeof window === "undefined") return;
  const root = document.documentElement;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = mode === "dark" || (mode === "system" && prefersDark);
  root.classList.toggle("dark", isDark);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("system");

  useEffect(() => {
    let active = true;
    const saved = localStorage.getItem(STORAGE_KEY) as ThemeMode | null;
    const initial: ThemeMode =
      saved === "light" || saved === "dark" || saved === "system"
        ? saved
        : "system";

    Promise.resolve().then(() => {
      if (!active) return;
      setThemeState(initial);
      applyThemeToDom(initial);
    });

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handleMediaChange = () => {
      const current =
        (localStorage.getItem(STORAGE_KEY) as ThemeMode | null) || "system";
      if (current === "system") {
        applyThemeToDom("system");
      }
    };
    mq.addEventListener("change", handleMediaChange);

    return () => {
      active = false;
      mq.removeEventListener("change", handleMediaChange);
    };
  }, []);

  const setTheme = useCallback((mode: ThemeMode) => {
    localStorage.setItem(STORAGE_KEY, mode);
    setThemeState(mode);
    applyThemeToDom(mode);
  }, []);

  const cycleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: ThemeMode =
        prev === "system" ? "light" : prev === "light" ? "dark" : "system";
      localStorage.setItem(STORAGE_KEY, next);
      applyThemeToDom(next);
      return next;
    });
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, cycleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme, cycleTheme } = useTheme();

  if (compact) {
    const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
    const label =
      theme === "dark" ? "Dark" : theme === "light" ? "Light" : "Auto";
    return (
      <button
        type="button"
        onClick={cycleTheme}
        title={`Theme: ${label} (tap to switch)`}
        aria-label={`Switch theme, current: ${label}`}
        className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 active:scale-95"
      >
        <Icon className="h-3.5 w-3.5 text-amber-400" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-800 p-1">
      {(
        [
          ["system", "Auto", Monitor],
          ["light", "Light", Sun],
          ["dark", "Dark", Moon],
        ] as const
      ).map(([mode, label, Icon]) => {
        const active = theme === mode;
        return (
          <button
            key={mode}
            type="button"
            onClick={() => setTheme(mode)}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition ${
              active
                ? "bg-amber-500 text-slate-950"
                : "text-slate-300 hover:text-white"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        );
      })}
    </div>
  );
}
