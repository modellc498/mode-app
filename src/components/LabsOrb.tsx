"use client";

import { Bookmark, Compass, Fan, FlaskConical, Lock, Palette, Star } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { useTheme } from "@/contexts/theme-context";
import { ACCENTS, CONTROL_DEFAULTS, loadControls, saveControls, type AccentId, type GridDensity } from "@/lib/controls";
import { playShiftWhoosh } from "@/lib/haptics";
import { cn } from "@/lib/utils";

export type LabsPrefs = {
  hiddenFeatures: boolean;
  labs: boolean;
  bannerControls: boolean;
  newFeatures: boolean;
  radialFan: boolean;
  rotaryDial: boolean;
};

const DEFAULTS: LabsPrefs = {
  hiddenFeatures: true,
  labs: true,
  bannerControls: true,
  newFeatures: true,
  radialFan: false,
  rotaryDial: false,
};

const LS = "mode-labs-prefs";

export function loadLabsPrefs(): LabsPrefs {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    const raw = localStorage.getItem(LS);
    if (!raw) return DEFAULTS;
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return DEFAULTS;
  }
}

function saveLabsPrefs(next: LabsPrefs) {
  localStorage.setItem(LS, JSON.stringify(next));
  window.dispatchEvent(new Event("mode-labs"));
}

export function useLabsPrefs() {
  const [prefs, setPrefs] = useState<LabsPrefs>(DEFAULTS);
  useEffect(() => {
    const read = () => setPrefs(loadLabsPrefs());
    read();
    window.addEventListener("mode-labs", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("mode-labs", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return prefs;
}

type Deploy = "down-right" | "down-left" | "up-right" | "up-left" | "radial";

function placeMenu(x: number, y: number): Deploy {
  if (typeof window === "undefined") return "up-left";
  const cx = x + 32;
  const cy = y + 32;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const nx = cx / w;
  const ny = cy / h;
  if (nx > 0.32 && nx < 0.68 && ny > 0.32 && ny < 0.68) return "radial";
  const vertical = ny < 0.5 ? "down" : "up";
  const horizontal = nx < 0.5 ? "right" : "left";
  return `${vertical}-${horizontal}` as Deploy;
}

export function LabsOrb() {
  const { resolved, setPreference } = useTheme();
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<string | null>(null);
  const [controls, setControls] = useState(CONTROL_DEFAULTS);
  const [prefs, setPrefs] = useState<LabsPrefs>(DEFAULTS);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [ready, setReady] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);

  useEffect(() => {
    setPrefs(loadLabsPrefs());
    setControls(loadControls());
    const onControls = () => setControls(loadControls());
    window.addEventListener("mode-controls", onControls);
    const margin = 22;
    const size = 64;
    setPos({
      x: Math.max(margin, window.innerWidth - size - margin),
      y: Math.max(120, window.innerHeight - size - 128),
    });
    setReady(true);
    const openPanel = () => setOpen(true);
    window.addEventListener("mode-labs-open", openPanel);
    return () => {
      window.removeEventListener("mode-labs-open", openPanel);
      window.removeEventListener("mode-controls", onControls);
    };
  }, []);

  function patch(partial: Partial<LabsPrefs>) {
    setPrefs((prev) => {
      const next = { ...prev, ...partial };
      saveLabsPrefs(next);
      return next;
    });
  }

  function onPointerDown(e: PointerEvent<HTMLButtonElement>) {
    drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y, moved: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already released */
    }
  }

  function onPointerMove(e: PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 6) d.moved = true;
    const size = 64;
    const maxX = window.innerWidth - size - 8;
    const maxY = window.innerHeight - size - 8;
    setPos({
      x: Math.min(maxX, Math.max(8, d.px + dx)),
      y: Math.min(maxY, Math.max(8, d.py + dy)),
    });
  }

  function onPointerUp() {
    const moved = drag.current?.moved;
    drag.current = null;
    if (!moved) setOpen((v) => !v);
  }

  const themeLabel = resolved === "light" ? "Ivory" : "Obsidian";
  const deploy = useMemo(() => placeMenu(pos.x, pos.y), [pos]);

  const rows: {
    key: string;
    icon: ReactNode;
    label: string;
    on: boolean;
    onClick: () => void;
  }[] = [
    {
      key: "hidden",
      icon: <FlaskConical />,
      label: "Hidden",
      on: prefs.hiddenFeatures,
      onClick: () => setSheet("hidden"),
    },
    {
      key: "labs",
      icon: <FlaskConical />,
      label: "Labs",
      on: prefs.labs,
      onClick: () => setSheet("labs"),
    },
    {
      key: "banner",
      icon: <Bookmark />,
      label: "Banner",
      on: prefs.bannerControls,
      onClick: () => setSheet("banner"),
    },
    {
      key: "new",
      icon: <Star />,
      label: "New",
      on: prefs.newFeatures,
      onClick: () => setSheet("new"),
    },
    {
      key: "fan",
      icon: <Fan />,
      label: "Radial",
      on: prefs.radialFan,
      onClick: () => setSheet("radial"),
    },
    {
      key: "rotary",
      icon: <Compass />,
      label: "Rotary",
      on: prefs.rotaryDial,
      onClick: () => setSheet("rotary"),
    },
    {
      key: "theme",
      icon: <Palette />,
      label: themeLabel,
      on: resolved === "dark",
      onClick: () => setSheet("theme"),
    },
  ];

  return (
    <div
      className={cn("labs-anchor", open && "is-open", deploy === "radial" && open && "is-radial")}
      style={{ left: pos.x, top: pos.y, opacity: ready ? 1 : 0 }}
      data-screen="labs"
      data-deploy={deploy}
    >
      {open && deploy === "radial" && (
        <div className="labs-fan" role="dialog" aria-label="Labs radial fan">
          {rows.map((row, i) => (
            <button
              key={row.key}
              type="button"
              className={cn("labs-fan-item", row.on && "is-on")}
              style={{ "--a": `${-90 + (360 * i) / rows.length}deg` } as CSSProperties}
              onClick={row.onClick}
            >
              {row.icon}
              <span>{row.label}</span>
            </button>
          ))}
        </div>
      )}
      {open && deploy !== "radial" && (
        <div className={cn("labs-panel", `deploy-${deploy}`)} role="dialog" aria-label="Labs">
          <span className="labs-panel-mark" aria-hidden>
            M
          </span>
          <ul>
            {rows.map((row) => (
              <LabsRow key={row.key} icon={row.icon} label={row.label} on={row.on} onClick={row.onClick} />
            ))}
          </ul>
          <p className="labs-foot">
            <Lock />
            Opens toward the open edge. Radial fan is the mid-screen option.
          </p>
          <span className="labs-drag-hint" aria-hidden>
            drag anywhere
          </span>
        </div>
      )}
      {sheet && (
        <LabsSheet
          id={sheet}
          prefs={prefs}
          controls={controls}
          resolved={resolved}
          onPatch={patch}
          onTheme={(next) => setPreference(next)}
          onClose={() => setSheet(null)}
        />
      )}
      <button
        type="button"
        className="labs-orb"
        aria-label="Labs"
        aria-expanded={open ? "true" : "false"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null;
        }}
      >
        <span>M</span>
      </button>
    </div>
  );
}

function LabsSheet({
  id,
  prefs,
  controls,
  resolved,
  onPatch,
  onTheme,
  onClose,
}: {
  id: string;
  prefs: LabsPrefs;
  controls: ReturnType<typeof loadControls>;
  resolved: "dark" | "light";
  onPatch: (partial: Partial<LabsPrefs>) => void;
  onTheme: (next: "dark" | "light") => void;
  onClose: () => void;
}) {
  const title =
    id === "hidden" ? "Hidden rack" :
    id === "labs" ? "Motion" :
    id === "banner" ? "Banner" :
    id === "new" ? "Sound" :
    id === "radial" ? "Radial fan" :
    id === "rotary" ? "Gear dial" :
    "Accent";
  return (
    <div className="labs-sheet" role="dialog" aria-label={title} data-labs-sheet={id}>
      <header>
        <h2>{title}</h2>
        <button type="button" onClick={onClose}>Close</button>
      </header>
      {id === "hidden" && (
        <>
          <p>Shows a private rack on Explore. Turning it off removes that row.</p>
          <button type="button" className="labs-sheet-toggle" onClick={() => onPatch({ hiddenFeatures: !prefs.hiddenFeatures })}>
            Hidden rack {prefs.hiddenFeatures ? "on" : "off"}
          </button>
        </>
      )}
      {id === "labs" && (
        <>
          <p>Motion intensity scales snaps, pulses, and the shifter seat.</p>
          <label>
            Intensity {controls.motion.toFixed(2)}
            <input
              type="range"
              min={0.45}
              max={1.6}
              step={0.05}
              value={controls.motion}
              onChange={(event) => saveControls({ motion: Number(event.target.value) })}
            />
          </label>
          <i className="labs-motion-bar" aria-hidden />
        </>
      )}
      {id === "banner" && (
        <>
          <p>Banner mode parks a story in the rail slot. Off keeps stories full screen.</p>
          <button type="button" className="labs-sheet-toggle" onClick={() => onPatch({ bannerControls: !prefs.bannerControls })}>
            Banner mode {prefs.bannerControls ? "on" : "off"}
          </button>
        </>
      )}
      {id === "new" && (
        <>
          <p>Sound covers the shift whoosh and the splash ambient bed.</p>
          <button type="button" className="labs-sheet-toggle" onClick={() => saveControls({ sound: !controls.sound })}>
            Sound {controls.sound ? "on" : "off"}
          </button>
          <button type="button" className="labs-sheet-toggle" onClick={() => playShiftWhoosh()}>
            Play shift whoosh
          </button>
        </>
      )}
      {id === "radial" && (
        <>
          <p>Drag the M to the middle of the screen. The menu opens as a full fan.</p>
          <button type="button" className="labs-sheet-toggle" onClick={() => onPatch({ radialFan: !prefs.radialFan })}>
            Radial fan {prefs.radialFan ? "on" : "off"}
          </button>
        </>
      )}
      {id === "rotary" && (
        <>
          <p>The bottom-left MODE pill opens the gear shifter. Haptics tick each detent.</p>
          <button type="button" className="labs-sheet-toggle" onClick={() => onPatch({ rotaryDial: !prefs.rotaryDial })}>
            Gear dial {prefs.rotaryDial ? "on" : "off"}
          </button>
          <button type="button" className="labs-sheet-toggle" onClick={() => saveControls({ haptics: !controls.haptics })}>
            Haptics {controls.haptics ? "on" : "off"}
          </button>
        </>
      )}
      {id === "theme" && (
        <>
          <div className="labs-swatches">
            {(Object.keys(ACCENTS) as AccentId[]).map((accent) => (
              <button
                key={accent}
                type="button"
                aria-label={accent}
                className={controls.accent === accent ? "is-on" : undefined}
                style={{ background: ACCENTS[accent] }}
                onClick={() => saveControls({ accent })}
              />
            ))}
          </div>
          <button type="button" className="labs-sheet-toggle" onClick={() => onTheme(resolved === "dark" ? "light" : "dark")}>
            {resolved === "dark" ? "Obsidian" : "Ivory"} field
          </button>
          <div className="labs-density">
            {(["tight", "regular", "airy"] as GridDensity[]).map((grid) => (
              <button
                key={grid}
                type="button"
                className={controls.grid === grid ? "is-on" : undefined}
                onClick={() => saveControls({ grid })}
              >
                {grid}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function LabsRow({
  icon,
  label,
  on,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button type="button" className="labs-row" onClick={onClick} role="switch" aria-checked={on}>
        {icon}
        <span>{label}</span>
        <i className={cn("labs-switch", on && "is-on")} aria-hidden />
      </button>
    </li>
  );
}
