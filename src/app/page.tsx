"use client";

import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { SplashScreen, splashAlreadyDone } from "@/components/SplashScreen";
import { signalNativeReadyAfterPaint } from "@/lib/native-ready";
import { getAuthLayer } from "@/lib/auth-layer";

const modeAppPromise = import("@/components/ModeApp").then((m) => ({ default: m.ModeApp }));
const ModeApp = lazy(() => modeAppPromise);

export default function Home() {
  const [stage, setStage] = useState<"boot" | "splash" | "handoff" | "app">("boot");
  const [preview, setPreview] = useState<string | null>(null);
  const [leave, setLeave] = useState(false);
  const [surface, setSurface] = useState<string | null>(null);
  const onHandoff = useCallback(() => setLeave(true), []);
  const onDone = useCallback(() => {
    setStage("app");
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        delete document.documentElement.dataset.splashLock;
        window.dispatchEvent(new Event("mode-theme-release"));
      });
    });
  }, []);
  const onSurface = useCallback((kind: "login" | "verify" | "onboarding" | "app") => {
    setSurface(kind);
  }, []);

  // Launch fix: when the splash is skipped, release the native launch screen once the first surface has painted.
  useEffect(() => {
    if (stage === "app" && surface) signalNativeReadyAfterPaint("app");
  }, [stage, surface]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextPreview = params.get("preview");
    setPreview(nextPreview);
    const enterApp = () => {
      delete document.documentElement.dataset.splashLock;
      window.dispatchEvent(new Event("mode-theme-release"));
      setStage("app");
    };
    if ((nextPreview && nextPreview !== "splash") || splashAlreadyDone()) {
      enterApp();
      return;
    }
    // The splash is only for new / signed-out people. A remembered session skips straight in.
    let settled = false;
    let unsub: (() => void) | null = null;
    const decide = (signedIn: boolean) => {
      if (settled) return;
      settled = true;
      unsub?.();
      if (signedIn && nextPreview !== "splash") {
        enterApp();
        return;
      }
      document.documentElement.dataset.splashLock = "1";
      document.documentElement.dataset.theme = "dark";
      setStage("splash");
    };
    unsub = getAuthLayer().subscribe((u) => decide(Boolean(u)));
    if (settled) unsub();
    const fallback = window.setTimeout(() => decide(false), 1500);
    return () => {
      window.clearTimeout(fallback);
      unsub?.();
    };
  }, []);

  useEffect(() => {
    if (stage === "splash" && leave && surface) setStage("handoff");
  }, [stage, leave, surface]);

  if (stage === "boot") return <div className="splash-boot" />;

  const revealed =
    stage === "app" ? "app-reveal is-settled" : leave ? "app-reveal is-portal" : "app-reveal";

  return (
    <>
      <div className={revealed} data-surface={surface ?? "pending"} inert={stage === "splash" && !leave ? true : undefined}>
        <Suspense fallback={<div className="splash-boot" />}>
          <ModeApp skipSplash preview={preview} onSurface={onSurface} />
        </Suspense>
      </div>
      {stage === "splash" || stage === "handoff" ? (
        <SplashScreen release={stage === "handoff"} onHandoff={onHandoff} onDone={onDone} />
      ) : null}
    </>
  );
}
