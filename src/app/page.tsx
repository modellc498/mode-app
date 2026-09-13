"use client";

import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  SplashScreen,
  splashAlreadyDone,
} from "@/components/SplashScreen";

const ModeApp = lazy(() =>
  import("@/components/ModeApp").then((m) => ({ default: m.ModeApp })),
);

export default function Home() {
  const [enter, setEnter] = useState(false);
  const onDone = useCallback(() => setEnter(true), []);

  useEffect(() => {
    const go = () => setEnter(true);
    if (splashAlreadyDone()) {
      go();
      return;
    }
    window.addEventListener("mode-splash-done", go);
    return () => window.removeEventListener("mode-splash-done", go);
  }, []);

  if (!enter) {
    return <SplashScreen onDone={onDone} />;
  }

  return (
    <Suspense
      fallback={
        <div className="login-atelier">
          <div className="velvet-shift pointer-events-none absolute inset-0" />
          <div className="login-atelier-glow pointer-events-none absolute inset-0" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/mode-mark.png"
            alt="MODE"
            className="relative z-10 h-20 w-20 bg-transparent object-contain"
          />
        </div>
      }
    >
      <ModeApp skipSplash />
    </Suspense>
  );
}
