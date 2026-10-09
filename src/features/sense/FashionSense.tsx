"use client";

import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { apiFetch, lensSearchUrl } from "@/lib/api-local";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { GenesisFace, useGenesisQueryOverride, type GenesisFaceState } from "@/components/genesis/GenesisFace";
import { ModeWordmark } from "@/components/ModeWordmark";
import { Button } from "@/components/ui/button";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { GenesisChips, GenesisGuessHeader } from "@/components/GenesisGuess";
import { fallbackColors, scanImageColors, type ScanColor } from "@/lib/color-scan";
import { GENESIS_LOCKUP, GENESIS_PRIVACY_LINE } from "@/lib/genesis/persona";
import { colorName } from "@/lib/genesis/palette";
import { GENESIS_CATEGORIES, GENESIS_MATERIALS } from "@/lib/genesis/digitize";
import { storeClosetPhoto } from "@/lib/genesis/privacy";
import { getDataLayer, dataMode } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import { compressImage, uid } from "@/lib/utils";

type SenseReading = {
  hex: string;
  category: string;
  material: string;
  confidence?: number;
  alternatives: { itemCategory?: string[]; materialComposition?: string[]; dominantHexCode?: string[] };
};

type SenseHit = {
  label: string;
  hex: string;
  note: string;
  url: string;
};

const HEX_SLOTS = [
  { x: 8, y: 18 },
  { x: 78, y: 16 },
  { x: 4, y: 48 },
  { x: 80, y: 52 },
  { x: 42, y: 86 },
];

export function FashionSense() {
  const { user } = useAuth();
  const { pop } = useAppNav();
  const { show } = useModal();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [live, setLive] = useState(false);
  const [frame, setFrame] = useState<string | null>(null);
  const [hexes, setHexes] = useState<ScanColor[]>([]);
  const [reading, setReading] = useState<SenseReading | null>(null);
  const [hits, setHits] = useState<SenseHit[]>([]);
  const [status, setStatus] = useState("Ready the shutter");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<"success" | "speaking" | null>(null);
  const genesisOverride = useGenesisQueryOverride();

  useEffect(() => {
    return () => stopLive();
  }, []);

  // Genesis presence: bloom on a fresh reading, then settle into speaking.
  useEffect(() => {
    if (busy || !frame || !reading) {
      setPhase(null);
      return;
    }
    setPhase("success");
    const id = window.setTimeout(() => setPhase("speaking"), 1700);
    return () => window.clearTimeout(id);
  }, [busy, frame, reading]);

  const presence: GenesisFaceState =
    genesisOverride ??
    (busy ? "thinking" : live ? "listening" : phase === "success" ? "success" : phase === "speaking" ? "speaking" : "idle");

  function stopLive() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLive(false);
  }

  async function startLive() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setLive(true);
      setFrame(null);
      setStatus("Hold a garment in frame");
    } catch {
      fileRef.current?.click();
    }
  }

  async function snapLive() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    const url = canvas.toDataURL("image/jpeg", 0.86);
    stopLive();
    await analyzeUrl(url);
  }

  async function onFile(file: File) {
    const image = await compressImage(file);
    await analyzeUrl(image);
  }

  async function analyzeUrl(image: string) {
    setBusy(true);
    setFrame(image);
    setStatus("Fashion Sense is reading the cloth…");
    setHits([]);
    setReading(null);
    try {
      // Both reads run in this page on the photo's pixels — nothing is uploaded.
      const [colors, dig] = await Promise.all([
        scanImageColors(image, 5),
        apiFetch("/api/gemini/digitize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64: image, mimeType: "image/jpeg" }),
        })
          .then((r) => r.json())
          .catch(() => ({})),
      ]);
      let palette = colors;
      if (dig.dominantHexCode && !palette.some((c) => c.hex === dig.dominantHexCode)) {
        palette = [
          { hex: dig.dominantHexCode, name: colorName(dig.dominantHexCode), share: 0, x: 50, y: 50 },
          ...palette,
        ].slice(0, 5);
      }
      if (palette.length < 3) palette = fallbackColors(palette.map((c) => c.hex));
      setHexes(palette);
      const next: SenseReading = {
        hex: dig.dominantHexCode || palette[0]?.hex || "#3A3A3C",
        category: dig.itemCategory || "Top",
        material: dig.materialComposition || "Cotton jersey",
        confidence: typeof dig.confidence === "number" ? dig.confidence : undefined,
        alternatives: dig.alternatives ?? {},
      };
      setReading(next);
      await refreshHits(next, palette);
      setStatus(`Reading complete · tap to fix anything ${GENESIS_UI_ENABLED ? "Genesis" : "it"} got wrong`);
    } catch {
      setStatus("Could not read this frame");
    } finally {
      setBusy(false);
    }
  }

  async function refreshHits(r: SenseReading, palette: ScanColor[] = hexes) {
    // Text-only shop lookup: colour name, fabric and category. No image.
    const lens = await apiFetch("/api/lens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        itemCategory: r.category,
        dominantHexCode: r.hex,
        materialComposition: r.material,
      }),
    })
      .then((res) => res.json())
      .catch(() => ({}));
    const second = palette.find((c) => c.hex !== r.hex);
    setHits([
      {
        label: r.category,
        hex: r.hex,
        note: `${colorName(r.hex)} · ${r.material}`,
        url: lens.sourcingUrl || lensSearchUrl(r.category, r.hex, r.material),
      },
      ...(second
        ? [
            {
              label: "Near match",
              hex: second.hex,
              note: `${second.name} — the second colour in this frame`,
              url: lensSearchUrl(r.category, second.hex, r.material),
            },
          ]
        : []),
    ]);
  }

  function fix(patch: Partial<SenseReading>) {
    if (!reading) return;
    const next = { ...reading, ...patch };
    setReading(next);
    void refreshHits(next);
  }

  async function fileToCloset() {
    if (!user || !frame || !reading) return;
    const id = uid("closet");
    // Bundled app: photo kept in on-device storage; only a ref is written.
    const imageUrl = await storeClosetPhoto(frame);
    await getDataLayer().setDoc(paths.closetItem(user.uid, id), {
      id,
      userId: user.uid,
      imageUrl,
      name: `${colorName(reading.hex)} ${reading.category.toLowerCase()}`,
      dominantHexCode: reading.hex,
      materialComposition: reading.material,
      itemCategory: reading.category,
      sourcingUrl: hits[0]?.url || lensSearchUrl(reading.category, reading.hex, reading.material),
      createdAt: Date.now(),
    });
    await show({
      title: "Filed in the closet",
      message: "Fashion Sense parked this reading on your rack. The photo stays on this phone.",
      variant: "success",
    });
    pop();
  }

  return (
    <div className="sense-shell" data-genesis-state={presence}>
      <header className={GENESIS_UI_ENABLED && (live || frame) ? "sense-top has-genesis" : "sense-top"}>
        <button type="button" className="sense-close" onClick={pop} aria-label={GENESIS_UI_ENABLED ? "Close Genesis Fashion Sense" : "Close Fashion Sense"}>
          <X className="h-5 w-5" />
        </button>
        <div className="sense-brand">
          <ModeWordmark size="lg" variant="type" />
          <p>{GENESIS_LOCKUP}</p>
        </div>
        {GENESIS_UI_ENABLED ? (
          <div className="sense-genesis-slot">
            {(live || frame) && <GenesisFace state={presence} size="badge" />}
          </div>
        ) : (
          <span />
        )}
      </header>

      <div className={presence === "thinking" ? "sense-stage is-thinking" : "sense-stage"}>
        <span className="sense-corner is-tl" />
        <span className="sense-corner is-tr" />
        <span className="sense-corner is-bl" />
        <span className="sense-corner is-br" />
        {live ? (
          <video ref={videoRef} className="sense-frame" playsInline muted autoPlay />
        ) : frame ? (
          <img src={frame} alt="" className="sense-frame" />
        ) : (
          GENESIS_UI_ENABLED ? (
            <div className="sense-empty">
              <GenesisFace state={presence} />
              <p className="sense-empty-copy">Engage the iris. Photograph a garment.</p>
            </div>
          ) : (
            <div className="sense-empty is-plain">
              <span className="sense-shutter-idle" aria-hidden />
              <p>Engage the iris. Photograph a garment.</p>
            </div>
          )
        )}
        {hexes.map((c, i) => {
          // Pin each colour where Genesis found it; preset slots only for fallbacks.
          const slot = c.share > 0 ? { x: clampPct(c.x - 8), y: clampPct(c.y) } : HEX_SLOTS[i] ?? HEX_SLOTS[HEX_SLOTS.length - 1];
          return (
            <span
              key={`${c.hex}-${i}`}
              className="sense-hex"
              style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
            >
              <i style={{ background: c.hex }} />
              {c.name}
            </span>
          );
        })}
        {busy && <p className="sense-scan-copy">Fashion Sense is reading the cloth…</p>}
      </div>

      <p className="sense-status">{status}</p>
      <p className="sense-status" style={{ opacity: 0.6, fontSize: 11 }}>
        {GENESIS_PRIVACY_LINE}
      </p>

      {reading && !live && (
        <div className="glass-pane mt-3 space-y-3 rounded-[22px] p-4">
          <GenesisGuessHeader confidence={reading.confidence} />
          <GenesisChips
            label="Colour"
            swatch
            value={reading.hex}
            options={[...(reading.alternatives.dominantHexCode ?? []), ...hexes.map((c) => c.hex)]}
            onPick={(v) => fix({ hex: v })}
          />
          <GenesisChips
            label="Category"
            value={reading.category}
            options={[...(reading.alternatives.itemCategory ?? []), ...GENESIS_CATEGORIES]}
            onPick={(v) => fix({ category: v })}
          />
          <GenesisChips
            label="Fabric"
            value={reading.material}
            options={[...(reading.alternatives.materialComposition ?? []), ...GENESIS_MATERIALS]}
            onPick={(v) => fix({ material: v })}
          />
        </div>
      )}

      <div className="sense-actions">
        {!live && !frame && (
          <>
            <Button className="flex-1" onClick={() => void startLive()}>
              Open camera
            </Button>
            <Button className="flex-1" variant="outline" onClick={() => fileRef.current?.click()}>
              Library
            </Button>
          </>
        )}
        {live && (
          <Button className="flex-1" onClick={() => void snapLive()}>
            Capture
          </Button>
        )}
        {frame && !live && (
          <>
            <Button className="flex-1" variant="outline" onClick={() => void startLive()}>
              Reshoot
            </Button>
            <Button className="flex-1" onClick={() => void fileToCloset()}>
              File to closet
            </Button>
          </>
        )}
      </div>
      {dataMode() === "demo" && !frame && !live && (
        <button
          type="button"
          className="sense-sample"
          onClick={async () => {
            const res = await fetch("/looks/avery.jpg");
            const blob = await res.blob();
            await onFile(new File([blob], "sample.jpg", { type: blob.type || "image/jpeg" }));
          }}
        >
          Use sample garment
        </button>
      )}

      {hits.length > 0 && (
        <ul className="sense-hits">
          {hits.map((hit) => (
            <li key={hit.label}>
              <span className="sense-hits-swatch" style={{ background: hit.hex }} />
              <div>
                <p>{hit.label}</p>
                <p>{hit.note}</p>
              </div>
              <a href={hit.url} target="_blank" rel="noreferrer">
                Shop similar
              </a>
            </li>
          ))}
        </ul>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void onFile(file);
        }}
      />
    </div>
  );
}

function clampPct(n: number) {
  return Math.max(4, Math.min(82, n));
}
