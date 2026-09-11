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
        <div className="flex min-h-[100dvh] items-center justify-center bg-[#0B0B0C]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mode-mark.png" alt="MODE" className="h-24 w-24 bg-transparent object-contain" />
        </div>
      }
    >
      <ModeApp skipSplash />
    </Suspense>
  );
}
