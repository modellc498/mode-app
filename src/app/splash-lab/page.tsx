"use client";

import { useState } from "react";
import { SplashScreen } from "@/components/SplashScreen";

export default function SplashLabPage() {
  const [run, setRun] = useState(0);
  const [live, setLive] = useState(true);

  return (
    <div className="splash-boot">
      {live ? (
        <SplashScreen
          key={run}
          lab
          onHandoff={() => undefined}
          onDone={() => setLive(false)}
        />
      ) : null}
      <div className="splash-lab-bar">
        <button
          type="button"
          onClick={() => {
            setLive(true);
            setRun((value) => value + 1);
          }}
        >
          Replay
        </button>
      </div>
    </div>
  );
}
