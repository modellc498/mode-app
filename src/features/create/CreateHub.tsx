"use client";
import { ProductTagEditor } from "@/features/affiliate/ProductTagEditor";
import { AutoTagPanel } from "@/features/affiliate/AutoTagPanel";
import type { ProductTag } from "@/lib/types";

import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { GENESIS_NAME } from "@/lib/genesis/persona";
import { apiFetch, lensSearchUrl } from "@/lib/api-local";
import { scanImageColors } from "@/lib/color-scan";
import { colorName, dominantOf } from "@/lib/genesis/palette";
import { GENESIS_CATEGORIES, GENESIS_MATERIALS } from "@/lib/genesis/digitize";
import { storeClosetPhoto } from "@/lib/genesis/privacy";

import { Box, Layers, Lightbulb, Menu, Sparkles, SunMedium, X } from "lucide-react";
import { useMemo, useState } from "react";
import { FashionImg } from "@/components/FashionImg";
import { GenesisBadge, GenesisChips, GenesisGuessHeader } from "@/components/GenesisGuess";
import { GenesisFace, useGenesisQueryOverride, type GenesisFaceState } from "@/components/genesis/GenesisFace";
import { useLabsPrefs } from "@/components/LabsOrb";
import { ModeWordmark } from "@/components/ModeWordmark";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { ConflictRadarOverlay } from "@/features/radar/ConflictRadar";
import { dataMode, getDataLayer } from "@/lib/data-layer";
import { ModeCamera, StoryCamera } from "@/features/create/StoryCamera";
import { detectConflicts } from "@/lib/fashion-engine";
import { paths } from "@/lib/paths";
import type { ClosetItem, ConflictRadarResult, DigitizeResult } from "@/lib/types";
import { compressImage, uid } from "@/lib/utils";

export function CreateHub() {
  const { push, replace } = useAppNav();
  const labs = useLabsPrefs();
  const [menu, setMenu] = useState(false);
  return (
    <div className="create-stage" data-screen="create">
      <header className="create-mast">
        <ModeWordmark size="sm" variant="type" />
        <h1>Create</h1>
        <div className="create-tools">
          <button type="button" aria-label="Closet alchemy" onClick={() => push({ type: "alchemy" })}>
            <Sparkles strokeWidth={1.4} />
          </button>
          <button type="button" aria-label="Focus" className="create-focus" onClick={() => push({ type: "settings" })}>
            <span />
          </button>
          <button type="button" aria-label="More create tools" onClick={() => setMenu((v) => !v)}>
            <Menu strokeWidth={1.4} />
          </button>
        </div>
      </header>

      {menu && (
        <div className="create-menu">
          <button type="button" onClick={() => push({ type: "atelier" })}>
            Atelier Sync
          </button>
          <button type="button" onClick={() => replace({ type: "create", view: "post" })}>
            New Look
          </button>
          {labs.newFeatures && (
            <button type="button" onClick={() => replace({ type: "create", view: "story" })}>
              Signal story
            </button>
          )}
          <button type="button" onClick={() => replace({ type: "create", view: "digitize" })}>
            Closet Scan
          </button>
        </div>
      )}

      <div className="create-orbit">
        <button
          type="button"
          className="create-tile is-look"
          onClick={() => replace({ type: "create", view: "post" })}
        >
          <TileIcon kind="diamond" />
          <img src="/looks/post-noir-1.jpg" alt="" />
          <span className="create-tile-copy">
            <strong>New Look</strong>
            <em>Design a new moment</em>
          </span>
        </button>

        <div className="create-orb" aria-hidden>
          <div className="create-orb-glow" />
          <div className="create-orb-glass">
            <svg viewBox="0 0 200 200">
              <g fill="none" stroke="#e8d7a2" strokeWidth="1.15">
                <polygon points="100,22 170,100 100,178 30,100" />
                <polygon points="100,22 136,100 100,178 64,100" />
                <polygon points="64,62 136,62 170,100 136,138 64,138 30,100" />
                <line x1="30" y1="100" x2="170" y2="100" />
                <line x1="100" y1="22" x2="100" y2="178" />
                <line x1="64" y1="62" x2="136" y2="138" />
                <line x1="136" y1="62" x2="64" y2="138" />
              </g>
            </svg>
          </div>
        </div>

        <button
          type="button"
          className="create-tile is-story"
          onClick={() => replace({ type: "create", view: "story" })}
        >
          <TileIcon kind="spiral" />
          <img src="/looks/post-noir-2.jpg" alt="" />
          <span className="create-tile-copy">
            <strong>Story</strong>
            <em>Share your narrative</em>
          </span>
        </button>

        <button
          type="button"
          className="create-tile is-scan"
          onClick={() => replace({ type: "create", view: "digitize" })}
        >
          <TileIcon kind="box" />
          <span className="create-scan-field" />
          <img src="/looks/post-silk-2.jpg" alt="" />
          <span className="create-tile-copy">
            <strong>Closet Scan</strong>
            <em>Fashion Sense · Google Gemini</em>
          </span>
        </button>

        <p className="create-cap is-look">
          <i />
          <b>NEW LOOK</b>
          <span>Envision. Style. Create.</span>
        </p>
        <p className="create-cap is-story">
          <i />
          <b>STORY</b>
          <span>Moments. Mood. Movement.</span>
        </p>
        <p className="create-cap is-scan">
          <i />
          <b>SCAN</b>
          <span>See it. Know it. Style it.</span>
        </p>
      </div>

      <section className="create-depth" aria-label="Template depth">
        <button type="button" className="create-vision" onClick={() => replace({ type: "create", view: "post" })}>
          <small>Create</small>
          <strong>Your vision</strong>
          <em>Design. Style. Influence.</em>
          <span>New project +</span>
        </button>
        <div className="create-template-stack">
          <button type="button" onClick={() => replace({ type: "create", view: "post" })}>
            <span>
              <small>Templates</small>
              <b>Fashion · Editorial · Luxury</b>
            </span>
            <img src="/looks/post-noir-1.jpg" alt="" />
          </button>
          <button type="button" onClick={() => push({ type: "studio" })}>
            <Layers />
            <span>
              <small>3D layers</small>
              <b>Depth · Volume · Dimension</b>
            </span>
          </button>
          <button type="button" onClick={() => replace({ type: "create", view: "digitize" })}>
            <Box />
            <span>
              <small>Materials</small>
              <b>Silk · Leather · Metal · Glass</b>
            </span>
          </button>
          <button type="button" onClick={() => push({ type: "atelier" })}>
            <SunMedium />
            <span>
              <small>Lighting</small>
              <b>Studio · Golden · Dramatic</b>
            </span>
          </button>
        </div>
        <div className="create-mood">
          <p>
            <Lightbulb /> Inspiration
          </p>
          <div>
            {["/looks/post-silk-2.jpg", "/looks/post-coast-1.jpg", "/looks/post-neon-1.jpg"].map((src) => (
              <button key={src} type="button" onClick={() => push({ type: "alchemy" })}>
                <img src={src} alt="" />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => push({ type: "atelier" })}>
            Explore moodboard →
          </button>
        </div>
      </section>
    </div>
  );
}

function TileIcon({ kind }: { kind: "diamond" | "spiral" | "box" }) {
  if (kind === "diamond") {
    return (
      <svg className="create-tile-icon" viewBox="0 0 24 24" aria-hidden>
        <path d="M12 3.2 20 12 12 20.8 4 12Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  if (kind === "box") {
    return (
      <svg className="create-tile-icon" viewBox="0 0 24 24" aria-hidden>
        <path d="M12 3.5 20 8v8l-8 4.5L4 16V8Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <path d="M12 12.2 20 8M12 12.2 4 8M12 12.2V20.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  return (
    <svg className="create-tile-icon" viewBox="0 0 24 24" aria-hidden>
      <path d="M12 5.5a6.5 6.5 0 1 1-4.2 11.4" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="12" cy="12" r="2.1" fill="none" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

type DigitizeReading = DigitizeResult & {
  colorName?: string;
  confidence?: number;
  alternatives?: { itemCategory?: string[]; materialComposition?: string[]; dominantHexCode?: string[] };
};

export function DigitizeFlow() {
  const { user } = useAuth();
  const { pop } = useAppNav();
  const { show } = useModal();
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<DigitizeReading | null>(null);
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState(false);
  const [cam, setCam] = useState(false);
  const genesisOverride = useGenesisQueryOverride();
  const presence: GenesisFaceState = genesisOverride ?? (busy ? "thinking" : result ? "speaking" : "idle");
  // Text-only shop link (colour name + fabric + category). No image involved.
  const url = useMemo(
    () => (result ? lensSearchUrl(result.itemCategory, result.dominantHexCode, result.materialComposition) : ""),
    [result],
  );

  function patch(next: Partial<DigitizeReading>) {
    if (!result) return;
    const merged = { ...result, ...next };
    setResult(merged);
    if (!nameTouched) setName(defaultName(merged));
  }

  async function analyze(file: File) {
    await analyzeImage(await compressImage(file), file.type);
  }

  async function analyzeImage(image: string, mimeType: string) {
    setBusy(true);
    setResult(null);
    setCustom(false);
    setNameTouched(false);
    try {
      setPreview(image);
      // Fashion Sense Digitize: the photo goes to Google Gemini (on-device fallback offline).
      const dig = await apiFetch("/api/gemini/digitize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: image, mimeType }),
      }).then((r) => r.json());
      if (dig.error && !dig.dominantHexCode) throw new Error(dig.error);
      const next: DigitizeReading = {
        dominantHexCode: dig.dominantHexCode,
        materialComposition: dig.materialComposition,
        itemCategory: dig.itemCategory,
        colorName: dig.colorName,
        confidence: dig.confidence,
        alternatives: dig.alternatives,
      };
      setResult(next);
      setName(defaultName(next));
    } catch (err) {
      await show({
        title: "Fashion Sense couldn't read that",
        message: err instanceof Error ? err.message : "Try another photograph of a single garment.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!user || !preview || !result) return;
    if (!/^#?[0-9a-fA-F]{6}$/.test(result.dominantHexCode.trim())) {
      await show({
        title: "Colour needed",
        message: "Pick a colour chip, or type a six-digit hex like #3A3A3C.",
        variant: "error",
      });
      return;
    }
    const hex = (result.dominantHexCode.startsWith("#")
      ? result.dominantHexCode
      : `#${result.dominantHexCode}`
    ).toUpperCase();
    const id = uid("closet");
    // Bundled app: the photo goes to on-device storage; only a ref is saved.
    const imageUrl = await storeClosetPhoto(preview);
    await getDataLayer().setDoc(paths.closetItem(user.uid, id), {
      id,
      userId: user.uid,
      imageUrl,
      name: name || result.itemCategory,
      dominantHexCode: hex,
      materialComposition: result.materialComposition,
      itemCategory: result.itemCategory,
      sourcingUrl: url,
      createdAt: Date.now(),
    });
    await show({
      title: "Filed in the closet",
      message: "Colour, cloth and a shop search are on your private rack. The photo stays on this phone.",
      variant: "success",
    });
    pop();
  }

  const alts = result?.alternatives ?? {};

  return (
    <Full>
      <Top onClose={pop} title="Digitize Item" />
      {cam && (
        <ModeCamera
          context="digitize"
          onClose={() => setCam(false)}
          onCapture={async (shot) => {
            setCam(false);
            if (shot.type === "image") await analyzeImage(shot.dataUrl, "image/jpeg");
          }}
        />
      )}
      <div className="px-5 pb-8">
        <GenesisBadge />
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Isolate one garment on a plain backdrop. {GENESIS_NAME} reads the colour from the photo, guesses the cloth and
          category — tap to fix anything before it files.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            className="flex cursor-pointer items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--glass)] py-3 text-sm backdrop-blur-xl"
            onClick={() => setCam(true)}
          >
            Camera
          </button>
          <label className="flex cursor-pointer items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--glass)] py-3 text-sm backdrop-blur-xl">
            Library
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && void analyze(e.target.files[0])}
            />
          </label>
        </div>
        {dataMode() === "demo" && (
          <button
            type="button"
            className="mt-2 w-full rounded-2xl border border-dashed border-[var(--line)] py-2.5 text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]"
            onClick={async () => {
              // bundled sample asset, served from the app itself
              const res = await fetch("/looks/closet-tee.jpg");
              const blob = await res.blob();
              await analyze(new File([blob], "sample.jpg", { type: blob.type || "image/jpeg" }));
            }}
          >
            Use sample garment
          </button>
        )}
        <div className="digitize-frame mt-5 flex aspect-[3/4] items-center justify-center overflow-hidden rounded-[28px] border border-dashed border-[var(--line)] bg-[var(--bg-elevated)]">
          {preview ? (
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : GENESIS_UI_ENABLED ? (
            <GenesisFace state={presence} />
          ) : (
            <span className="px-8 text-center text-sm text-[var(--text-muted)]">
              {busy ? "Reading the cloth…" : "No frame yet"}
            </span>
          )}
          {preview && GENESIS_UI_ENABLED && (
            <div className="digitize-genesis-chip">
              <GenesisFace state={presence} size="badge" />
            </div>
          )}
        </div>
        {busy && (
          <p className="mt-4 text-center text-sm text-[var(--accent-gold)]">
            Fashion Sense is reading the cloth…
          </p>
        )}
        {result && (
          <div className="glass-pane mt-5 space-y-4 rounded-[24px] p-4">
            <GenesisGuessHeader confidence={result.confidence} />
            <div className="flex items-center gap-3">
              <span
                className="h-12 w-12 shrink-0 rounded-full border border-white/20 shadow-inner"
                style={{ background: result.dominantHexCode }}
              />
              <div className="min-w-0">
                <p className="text-base">
                  {colorName(result.dominantHexCode)} {result.materialComposition.toLowerCase()}{" "}
                  {result.itemCategory.toLowerCase()}
                </p>
                <p className="font-mono text-[11px] text-[var(--text-muted)]">{result.dominantHexCode}</p>
              </div>
            </div>
            <GenesisChips
              label="Colour"
              swatch
              value={result.dominantHexCode}
              options={alts.dominantHexCode ?? []}
              onPick={(v) => patch({ dominantHexCode: v })}
            />
            <GenesisChips
              label="Category"
              value={result.itemCategory}
              options={[...(alts.itemCategory ?? []), ...GENESIS_CATEGORIES]}
              onPick={(v) => patch({ itemCategory: v })}
            />
            <GenesisChips
              label="Fabric"
              value={result.materialComposition}
              options={[...(alts.materialComposition ?? []), ...GENESIS_MATERIALS]}
              onPick={(v) => patch({ materialComposition: v })}
            />
            <button
              type="button"
              className="text-[11px] uppercase tracking-[0.18em] text-[var(--text-muted)] underline-offset-4 hover:underline"
              onClick={() => setCustom((v) => !v)}
            >
              {custom ? "Hide custom fields" : "Not listed? Type it"}
            </button>
            {custom && (
              <div className="space-y-2">
                <Input
                  aria-label="Hex colour"
                  value={result.dominantHexCode}
                  onChange={(e) => patch({ dominantHexCode: e.target.value })}
                />
                <Input
                  aria-label="Category"
                  value={result.itemCategory}
                  onChange={(e) => patch({ itemCategory: e.target.value })}
                />
                <Input
                  aria-label="Fabric"
                  value={result.materialComposition}
                  onChange={(e) => patch({ materialComposition: e.target.value })}
                />
              </div>
            )}
            <Input
              value={name}
              onChange={(e) => {
                setNameTouched(true);
                setName(e.target.value);
              }}
              placeholder="Name in closet"
            />
            {url && (
              <p className="break-all text-[11px] text-[var(--accent-teal)]">
                Shop similar (text search): {url}
              </p>
            )}
            <Button className="w-full" onClick={() => void save()}>
              Save to Digital Closet
            </Button>
          </div>
        )}
      </div>
    </Full>
  );
}

function defaultName(r: DigitizeResult) {
  if (!/^#?[0-9a-fA-F]{6}$/.test(r.dominantHexCode.trim())) return r.itemCategory || "Garment";
  return `${colorName(r.dominantHexCode)} ${(r.itemCategory || "garment").toLowerCase()}`;
}

export function NewPostFlow() {
  const { user } = useAuth();
  const { profile, pop, setTab } = useAppNav();
  const { show } = useModal();
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const [image, setImage] = useState<string | null>(null);
  const [cam, setCam] = useState(false);
  const [caption, setCaption] = useState("");
  const [itemId, setItemId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [radar, setRadar] = useState<ConflictRadarResult | null>(null);
  const [productTags, setProductTags] = useState<ProductTag[]>([]);

  async function commitPublish() {
    if (!user || !image) return;
    setBusy(true);
    const item = closet.find((c) => c.id === itemId);
    const hashtags = [...caption.matchAll(/#(\w+)/g)].map((m) => m[1].toLowerCase());
    const id = uid("post");
    // Fashion Sense reads the look's colours on-device so Aura / Alchemy have
    // a real lookHex even when no closet piece is tagged.
    const scan = item ? [] : await scanImageColors(image, 5).catch(() => []);
    const scanDominant = dominantOf(scan);
    await getDataLayer().setDoc(paths.post(id), {
      id,
      userId: user.uid,
      imageUrl: image,
      caption,
      hashtags,
      likes: [],
      comments: [],
      createdAt: Date.now(),
      lookHex: item?.dominantHexCode ?? scanDominant?.hex,
      ...(scan.length ? { scanHexes: scan.map((c) => c.hex) } : {}),
      lookMaterial: item?.materialComposition,
      lookCategory: item?.itemCategory,
      ...(productTags.length ? { productTags } : {}),
      ...(item
        ? {
            shoppable: {
              closetItemId: item.id,
              label: item.name,
              sourcingUrl: item.sourcingUrl,
              priceLabel: "Shop",
              x: 50,
              y: 58,
            },
          }
        : {}),
    });
    void profile;
    setBusy(false);
    setRadar(null);
    await show({
      title: "Published",
      message: "Your editorial is on your page and on the desk for everyone who follows you.",
      variant: "success",
    });
    setTab("profile");
  }

  async function publish() {
    if (!user || !image) {
      await show({
        title: "Need a frame",
        message: "Upload a photograph before publishing.",
        variant: "error",
      });
      return;
    }
    const item = closet.find((c) => c.id === itemId);
    const scan = detectConflicts(item ? [item] : [], caption);
    if (scan.findings.length) {
      setRadar(scan);
      return;
    }
    await commitPublish();
  }

  return (
    <Full>
      <Top onClose={pop} title="New Post" />
      {cam && (
        <ModeCamera
          context="post"
          onClose={() => setCam(false)}
          onCapture={(shot) => {
            setCam(false);
            if (shot.type === "image") setImage(shot.dataUrl);
          }}
        />
      )}
      <div className="space-y-4 px-5">
        <label className="flex aspect-[4/5] cursor-pointer items-center justify-center overflow-hidden rounded-[28px] border border-dashed border-[var(--line)]">
          {image ? (
             
            <img src={image} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="text-sm text-[var(--text-muted)]">Photograph</span>
          )}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setImage(await compressImage(f));
            }}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="rounded-2xl border border-[var(--line)] bg-[var(--glass)] py-3 text-sm backdrop-blur-xl"
            onClick={() => setCam(true)}
          >
            Camera
          </button>
          <label className="flex cursor-pointer items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--glass)] py-3 text-sm backdrop-blur-xl">
            Library
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setImage(await compressImage(f));
                e.target.value = "";
              }}
            />
          </label>
        </div>
        {dataMode() === "demo" && (
          <button
            type="button"
            className="w-full rounded-2xl border border-dashed border-[var(--line)] py-2.5 text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]"
            onClick={() => setImage("/looks/post-demo-1.jpg")}
          >
            Use sample editorial
          </button>
        )}
        {image && <AutoTagPanel key={image} image={image} used={productTags.length} onAdd={(t) => setProductTags((cur) => [...cur, ...t])} />}
        {image && <ProductTagEditor image={image} tags={productTags} onChange={setProductTags} />}
        <Textarea
          placeholder="Caption — use #tags for Explore"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
        <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
          Attach closet item
        </p>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setItemId("")}
            className={`rounded-2xl border px-3 py-2 text-xs ${itemId === "" ? "border-[var(--accent-gold)]" : "border-[var(--line)]"}`}
          >
            None
          </button>
          {closet.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setItemId(c.id)}
              className={`w-20 shrink-0 overflow-hidden rounded-2xl border ${itemId === c.id ? "border-[var(--accent-gold)]" : "border-[var(--line)]"}`}
            >
              <FashionImg src={c.imageUrl} alt={c.name} className="aspect-square w-full" />
            </button>
          ))}
        </div>
        <Button className="w-full" disabled={busy} onClick={() => void publish()}>
          Publish editorial
        </Button>
      </div>
      {radar && (
        <ConflictRadarOverlay
          radar={radar}
          onClose={() => setRadar(null)}
          onProceed={() => void commitPublish()}
          proceedLabel="Publish anyway"
        />
      )}
    </Full>
  );
}

export function NewStoryFlow() {
  return <StoryCamera />;
}

function Full({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-[60] overflow-y-auto bg-[var(--bg)] pb-28 pt-[calc(var(--safe-top)+1rem)]">
      {children}
    </div>
  );
}

function Top({ onClose, title }: { onClose: () => void; title: string }) {
  return (
    <div className="mb-2 flex items-center justify-between px-4">
      <h2 className="text-lg tracking-tight">{title}</h2>
      <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2">
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}
