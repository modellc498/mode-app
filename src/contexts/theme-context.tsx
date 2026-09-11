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
import { getTimes } from "suncalc";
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
  const now = new Date();
  try {
    const lat = Number(localStorage.getItem("mode-lat"));
    const lng = Number(localStorage.getItem("mode-lng"));
    if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
      const times = getTimes(now, lat, lng);
      if (times.sunrise && times.sunset && now >= times.sunrise && now < times.sunset) return "light";
      return "dark";
    }
  } catch {
    /* ignore */
  }
  const h = now.getHours() + now.getMinutes() / 60;
  return h >= 6.5 && h < 19.25 ? "light" : "dark";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPref] = useState<ThemePreference>("auto");
  const [resolved, setResolved] = useState<Resolved>("dark");

  useEffect(() => {
    const saved = localStorage.getItem(LS) as ThemePreference | null;
    if (saved === "dark" || saved === "light" || saved === "auto") setPref(saved);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          localStorage.setItem("mode-lat", String(pos.coords.latitude));
          localStorage.setItem("mode-lng", String(pos.coords.longitude));
          if ((localStorage.getItem(LS) || "auto") === "auto") {
            setResolved(computeAuto());
          }
        },
        () => undefined,
        { maximumAge: 86400000, timeout: 4000 },
      );
    }
  }, []);

  useEffect(() => {
    const apply = () => {
      const r = preference === "auto" ? computeAuto() : preference;
      setResolved(r);
      document.documentElement.dataset.theme = r;
      document.documentElement.style.colorScheme = r;
    };
    apply();
    const id = window.setInterval(apply, 60_000);
    return () => window.clearInterval(id);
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
