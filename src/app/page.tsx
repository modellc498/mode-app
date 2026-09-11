"use client";

import dynamic from "next/dynamic";

const ModeApp = dynamic(
  () => import("@/components/ModeApp").then((m) => m.ModeApp),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0B0B0C] text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/mode-logo.png" alt="MODE" className="h-20 w-20 object-contain" />
      </div>
    ),
  },
);

export default function Home() {
  return <ModeApp />;
}
