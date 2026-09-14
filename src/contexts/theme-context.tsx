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

function computeAuto(): Resolved {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPref] = useState<ThemePreference>("auto");
  const [resolved, setResolved] = useState<Resolved>("dark");

  useEffect(() => {
    const saved = localStorage.getItem(LS) as ThemePreference | null;
    if (saved === "dark" || saved === "light" || saved === "auto") setPref(saved);
  }, []);

  useEffect(() => {
    const apply = () => {
      const r = preference === "auto" ? computeAuto() : preference;
      setResolved(r);
      document.documentElement.dataset.theme = r;
      document.documentElement.style.colorScheme = r;
    };
    apply();
    if (preference !== "auto") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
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
