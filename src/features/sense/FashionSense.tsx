"use client";

import { apiFetch } from "@/lib/api-local";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { ModeWordmark } from "@/components/ModeWordmark";
import { Button } from "@/components/ui/button";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { extractPaletteFromImage, uniqueHexes } from "@/lib/color-scan";
import { getDataLayer, dataMode } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import { compressImage, uid } from "@/lib/utils";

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
  const [hexes, setHexes] = useState<string[]>([]);
  const [hits, setHits] = useState<SenseHit[]>([]);
  const [status, setStatus] = useState("Ready the shutter");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => stopLive();
  }, []);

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
    setStatus("Fashion Sense · scanning fabric intelligence…");
    setHits([]);
    try {
      const found = await extractPaletteFromImage(image);
      let palette = uniqueHexes(found, 5);
      const dig = await apiFetch("/api/gemini/digitize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: image, mimeType: "image/jpeg" }),
      })
        .then((r) => r.json())
        .catch(() => ({}));
      if (dig.dominantHexCode) {
        palette = uniqueHexes([dig.dominantHexCode, ...palette], 5);
      }
      if (palette.length < 3) {
        palette = uniqueHexes(["#1C1C1E", "#C4A574", "#F4EFE6", "#8A8070", ...palette], 5);
      }
      setHexes(palette);

      const lens = await apiFetch("/api/lens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemCategory: dig.itemCategory || "knit",
          dominantHexCode: palette[0],
          materialComposition: dig.materialComposition || "wool blend",
          imageBase64: image,
        }),
      })
        .then((r) => r.json())
        .catch(() => ({}));

      const category = dig.itemCategory || "Editorial knit";
      const material = dig.materialComposition || "Wool blend";
      setHits([
        {
          label: category,
          hex: palette[0] || "#1C1C1E",
          note: material,
          url: lens.sourcingUrl || "https://www.matchesfashion.com",
        },
        {
          label: "Near match",
          hex: palette[1] || "#C4A574",
          note: "Tone-adjacent piece on the rack",
          url: "https://www.net-a-porter.com",
        },
      ]);
      setStatus(dig.stub ? "Demo reading · file or shop the sense" : "Reading complete");
    } catch {
      setStatus("Could not read this frame");
    } finally {
      setBusy(false);
    }
  }

  async function fileToCloset() {
    if (!user || !frame || !hexes[0]) return;
    const id = uid("closet");
    await getDataLayer().setDoc(paths.closetItem(user.uid, id), {
      id,
      userId: user.uid,
      imageUrl: frame,
      name: hits[0]?.label || "Sensed piece",
      dominantHexCode: hexes[0],
      materialComposition: hits[0]?.note || "Sensed cloth",
      itemCategory: hits[0]?.label || "Garment",
      sourcingUrl: hits[0]?.url,
      createdAt: Date.now(),
    });
    await show({
      title: "Filed in the closet",
      message: "Fashion Sense parked this reading on your rack.",
      variant: "success",
    });
    pop();
  }

  return (
    <div className="sense-shell">
      <header className="sense-top">
        <button type="button" className="sense-close" onClick={pop} aria-label="Close Fashion Sense">
          <X className="h-5 w-5" />
        </button>
        <div className="sense-brand">
          <ModeWordmark size="lg" variant="type" />
          <p>Fashion Sense AI</p>
        </div>
        <span />
      </header>

      <div className="sense-stage">
        <span className="sense-corner is-tl" />
        <span className="sense-corner is-tr" />
        <span className="sense-corner is-bl" />
        <span className="sense-corner is-br" />
        {live ? (
          <video ref={videoRef} className="sense-frame" playsInline muted autoPlay />
        ) : frame ? (
          <img src={frame} alt="" className="sense-frame" />
        ) : (
          <div className="sense-empty">
            <span className="sense-shutter-idle" aria-hidden />
            <p>Engage the iris. Photograph a garment.</p>
          </div>
        )}
        {hexes.map((hex, i) => {
          const slot = HEX_SLOTS[i] ?? HEX_SLOTS[HEX_SLOTS.length - 1];
          return (
            <span
              key={`${hex}-${i}`}
              className="sense-hex"
              style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
            >
              <i style={{ background: hex }} />
              {hex}
            </span>
          );
        })}
        {busy && <p className="sense-scan-copy">Fashion Sense scanning…</p>}
      </div>

      <p className="sense-status">{status}</p>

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
                Shop sense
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
