"use client";

import { useEffect, useState } from "react";
import { GenesisFace, useGenesisQueryOverride, type GenesisFaceState } from "@/components/genesis/GenesisFace";
import { useAppNav } from "@/contexts/app-nav-context";
import { GENESIS_LOCKUP, GENESIS_NAME } from "@/lib/genesis/persona";
import { cn } from "@/lib/utils";

const STATES: { id: GenesisFaceState; label: string }[] = [
  { id: "idle", label: "Present" },
  { id: "listening", label: "Listening" },
  { id: "thinking", label: "Thinking" },
  { id: "speaking", label: "Speaking" },
  { id: "success", label: "Done" },
];

/** Genesis' own tab: the live singularity face (states + pointer lean), with Fashion Sense one tap away. */
export function GenesisTab() {
  const { push, tab } = useAppNav();
  const override = useGenesisQueryOverride();
  const [state, setState] = useState<GenesisFaceState>("idle");

  useEffect(() => {
    if (override) setState(override);
  }, [override]);

  return (
    <div className="genesis-page" data-screen="genesis">
      <header className="genesis-mast">
        <h1>{GENESIS_NAME}</h1>
        <p>{GENESIS_LOCKUP}</p>
      </header>
      <div className="genesis-stage">
        {/* Only paint the warp while this tab is on screen. */}
        {tab === "genesis" && <GenesisFace state={state} />}
      </div>
      <p className="genesis-hint">Touch her face — she leans toward you.</p>
      <div className="genesis-states" role="radiogroup" aria-label="Genesis presence">
        {STATES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={state === s.id}
            className={cn("genesis-state", state === s.id && "is-on")}
            onClick={() => setState(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>
      <button type="button" className="genesis-open-sense" onClick={() => push({ type: "fashionSense" })}>
        Open Fashion Sense
      </button>
    </div>
  );
}
