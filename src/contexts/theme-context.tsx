"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { ThemePreference } from "@/lib/types";

type Resolved = "dark" | "light";

type ThemeCtx = {
  preference: ThemePreference;
  resolved: Resolved;
  setPreference: (p: ThemePreference) => void;
};

const ThemeContext = createContext<ThemeCtx | null>(null);
const LS = "mode-theme-preference";

export function readSavedTheme(): ThemePreference | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = localStorage.getItem(LS);
    return saved === "dark" || saved === "light" || saved === "auto" ? saved : null;
  } catch {
    return null;
  }
}

function computeAuto(): Resolved {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Read the saved choice synchronously so the first apply already uses it (no light/dark flash).
  const [preference, setPref] = useState<ThemePreference>(() => readSavedTheme() ?? "auto");
  const [resolved, setResolved] = useState<Resolved>("dark");

  useEffect(() => {
    const apply = () => {
      const locked = document.documentElement.dataset.splashLock === "1";
      const r = locked ? "dark" : preference === "auto" ? computeAuto() : preference;
      setResolved(r);
      document.documentElement.dataset.theme = r;
      document.documentElement.style.colorScheme = "dark";
      document.documentElement.style.backgroundColor = "#050308";
    };
    apply();
    window.addEventListener("mode-theme-release", apply);
    if (preference !== "auto") {
      return () => window.removeEventListener("mode-theme-release", apply);
    }
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener("change", apply);
    return () => {
      mq.removeEventListener("change", apply);
      window.removeEventListener("mode-theme-release", apply);
    };
  }, [preference]);

  const setPreference = useCallback((p: ThemePreference) => {
    setPref(p);
    localStorage.setItem(LS, p);
  }, []);

  const value = useMemo(
    () => ({ preference, resolved, setPreference }),
    [preference, resolved, setPreference],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme outside provider");
  return ctx;
}
