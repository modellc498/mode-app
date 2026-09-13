"use client";

import { Camera, ImagePlus, Sparkles, Users, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { ConflictRadarOverlay } from "@/features/radar/ConflictRadar";
import { STORY_TTL_MS } from "@/lib/constants";
import { dataMode, getDataLayer } from "@/lib/data-layer";
import { publishStory } from "@/lib/story-sync";
import { detectConflicts } from "@/lib/fashion-engine";
import { paths } from "@/lib/paths";
import type { ClosetItem, ConflictRadarResult, DigitizeResult } from "@/lib/types";
import { compressImage, fileToDataUrl, uid } from "@/lib/utils";

export function CreateHub() {
  const { pop, push, replace } = useAppNav();
  return (
    <Full>
      <Top onClose={pop} title="Create" />
      <div className="mt-6 space-y-3 px-5">
        <CreateCard
          icon={<ImagePlus className="h-5 w-5" />}
          title="New Post"
          copy="An editorial for the desk. Attach a digitized piece to shop."
          onClick={() => replace({ type: "create", view: "post" })}
        />
        <CreateCard
          icon={<Sparkles className="h-5 w-5" />}
          title="New Story"
          copy="A 24-hour page. Replies land in your inbox."
          onClick={() => replace({ type: "create", view: "story" })}
        />
        <CreateCard
          icon={<Camera className="h-5 w-5" />}
          title="Digitize Item"
          copy="Fashion Sense AI. Color, cloth, category — then a sourcing URL."
          onClick={() => replace({ type: "create", view: "digitize" })}
        />
        <CreateCard
          icon={<Users className="h-5 w-5" />}
          title="Atelier Sync"
          copy="A two-person live board. Share a code, drag cloth, whisper."
          onClick={() => push({ type: "atelier" })}
        />
      </div>
    </Full>
  );
}

function CreateCard({
  icon,
  title,
  copy,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  copy: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full gap-4 rounded-[24px] border border-[var(--line)] bg-[var(--glass)] p-4 text-left backdrop-blur-xl"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--accent-blue)] to-[var(--accent-magenta)] text-white">
        {icon}
      </span>
      <span>
        <span className="block text-base">{title}</span>
        <span className="mt-1 block text-sm text-[var(--text-muted)]">{copy}</span>
      </span>
    </button>
  );
}

export function DigitizeFlow() {
  const { user } = useAuth();
  const { pop } = useAppNav();
  const { show } = useModal();
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<DigitizeResult | null>(null);
  const [url, setUrl] = useState<string>("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [stub, setStub] = useState(false);

  async function analyze(file: File) {
    setBusy(true);
    setResult(null);
    try {
      const image = await compressImage(file);
      setPreview(image);
      const dig = await fetch("/api/gemini/digitize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: image, mimeType: file.type }),
      }).then((r) => r.json());
      if (dig.error && !dig.dominantHexCode) throw new Error(dig.error);
      const next = {
        dominantHexCode: dig.dominantHexCode,
        materialComposition: dig.materialComposition,
        itemCategory: dig.itemCategory,
      };
      setResult(next);
      setStub(Boolean(dig.stub));
      setName(dig.itemCategory || "Garment");
      const lens = await fetch("/api/lens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemCategory: next.itemCategory,
          dominantHexCode: next.dominantHexCode,
          materialComposition: next.materialComposition,
          imageBase64: image,
        }),
      }).then((r) => r.json());
      setUrl(lens.sourcingUrl);
    } catch (err) {
      await show({
        title: "Digitize failed",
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
        title: "Hex needed",
        message: "dominantHexCode must be a six-digit hex, e.g. #3A3A3C.",
        variant: "error",
      });
      return;
    }
    const hex = result.dominantHexCode.startsWith("#")
      ? result.dominantHexCode
      : `#${result.dominantHexCode}`;
    const id = uid("closet");
    await getDataLayer().setDoc(paths.closetItem(user.uid, id), {
      id,
      userId: user.uid,
      imageUrl: preview,
      name: name || result.itemCategory,
      dominantHexCode: hex,
      materialComposition: result.materialComposition,
      itemCategory: result.itemCategory,
      sourcingUrl: url,
      createdAt: Date.now(),
    });
    await show({
      title: "Filed in the closet",
      message: stub
        ? "Saved with a simulated analysis (no Gemini key). Add GEMINI_API_KEY for live Fashion Sense."
        : "Color, cloth, and sourcing are on the private rack.",
      variant: "success",
    });
    pop();
  }

  return (
    <Full>
      <Top onClose={pop} title="Digitize Item" />
      <div className="px-5 pb-8">
        <p className="text-sm text-[var(--text-muted)]">
          Isolate one garment. Camera or library — then edit the Fashion Sense JSON before it files.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <label className="flex cursor-pointer items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--glass)] py-3 text-sm backdrop-blur-xl">
            Camera
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && void analyze(e.target.files[0])}
            />
          </label>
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
              const res = await fetch("/looks/avery.jpg");
              const blob = await res.blob();
              await analyze(new File([blob], "sample.jpg", { type: blob.type || "image/jpeg" }));
            }}
          >
            Use sample garment
          </button>
        )}
        <div className="mt-5 flex aspect-[3/4] items-center justify-center overflow-hidden rounded-[28px] border border-dashed border-[var(--line)] bg-[var(--bg-elevated)]">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="px-8 text-center text-sm text-[var(--text-muted)]">
              {busy ? "Reading the cloth…" : "No frame yet"}
            </span>
          )}
        </div>
        {busy && (
          <p className="mt-4 text-center text-sm text-[var(--accent-gold)]">
            Fashion Sense is reading hue, hand, and category…
          </p>
        )}
        {result && (
          <div className="mt-5 space-y-3 rounded-[24px] border border-[var(--line)] bg-[var(--glass)] p-4 backdrop-blur-xl">
            <p className="text-[10px] uppercase tracking-[0.24em] text-[var(--text-muted)]">
              Returned JSON · editable
            </p>
            <div className="flex items-center gap-3">
              <span
                className="h-12 w-12 rounded-full border border-white/20 shadow-inner"
                style={{ background: result.dominantHexCode }}
              />
              <div className="flex-1">
                <p className="text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
                  dominantHexCode
                </p>
                <Input
                  value={result.dominantHexCode}
                  onChange={(e) =>
                    setResult({ ...result, dominantHexCode: e.target.value })
                  }
                />
              </div>
            </div>
            <label className="block text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
              materialComposition
              <Input
                className="mt-1"
                value={result.materialComposition}
                onChange={(e) =>
                  setResult({ ...result, materialComposition: e.target.value })
                }
              />
            </label>
            <label className="block text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
              itemCategory
              <Input
                className="mt-1"
                value={result.itemCategory}
                onChange={(e) => setResult({ ...result, itemCategory: e.target.value })}
              />
            </label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name in closet" />
            <p className="break-all text-[11px] text-[var(--accent-teal)]">{url}</p>
            <Button className="w-full" onClick={() => void save()}>
              Save to Digital Closet
            </Button>
          </div>
        )}
      </div>
    </Full>
  );
}

export function NewPostFlow() {
  const { user } = useAuth();
  const { profile, pop, setTab } = useAppNav();
  const { show } = useModal();
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const [image, setImage] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [itemId, setItemId] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [radar, setRadar] = useState<ConflictRadarResult | null>(null);

  async function commitPublish() {
    if (!user || !image) return;
    setBusy(true);
    const item = closet.find((c) => c.id === itemId);
    const hashtags = [...caption.matchAll(/#(\w+)/g)].map((m) => m[1].toLowerCase());
    const id = uid("post");
    await getDataLayer().setDoc(paths.post(id), {
      id,
      userId: user.uid,
      imageUrl: image,
      caption,
      hashtags,
      likes: [],
      comments: [],
      createdAt: Date.now(),
      lookHex: item?.dominantHexCode,
      lookMaterial: item?.materialComposition,
      lookCategory: item?.itemCategory,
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
        {dataMode() === "demo" && (
          <button
            type="button"
            className="w-full rounded-2xl border border-dashed border-[var(--line)] py-2.5 text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]"
            onClick={() => setImage("/looks/post-demo-1.jpg")}
          >
            Use sample editorial
          </button>
        )}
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
              { }
              <img src={c.imageUrl} alt={c.name} className="aspect-square w-full object-cover" />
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
  const { user } = useAuth();
  const { pop, setTab } = useAppNav();
  const { show } = useModal();
  const [media, setMedia] = useState<{ url: string; type: "image" | "video" } | null>(
    null,
  );

  async function publish() {
    if (!user || !media) {
      await show({
        title: "Nothing to air",
        message: "Choose an image or a short video.",
        variant: "error",
      });
      return;
    }
    await publishStory(user.uid, media, STORY_TTL_MS);
    await show({
      title: "Story live",
      message: "Your story is on the desk — left tile — and looping on your profile theater.",
      variant: "success",
    });
    setTab("feed");
  }

  return (
    <Full>
      <Top onClose={pop} title="New Story" />
      <div className="px-5">
        <label className="flex aspect-[9/16] max-h-[55vh] cursor-pointer items-center justify-center overflow-hidden rounded-[28px] border border-dashed border-[var(--line)]">
          {media ? (
            media.type === "video" ? (
              <video src={media.url} className="h-full w-full object-cover" controls />
            ) : (
               
              <img src={media.url} alt="" className="h-full w-full object-cover" />
            )
          ) : (
            <span className="text-sm text-[var(--text-muted)]">Image or video</span>
          )}
          <input
            type="file"
            accept="image/*,video/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.type.startsWith("video")) {
                setMedia({ url: await fileToDataUrl(f), type: "video" });
              } else {
                setMedia({ url: await compressImage(f), type: "image" });
              }
            }}
          />
        </label>
        {dataMode() === "demo" && (
          <button
            type="button"
            className="mt-3 w-full rounded-2xl border border-dashed border-[var(--line)] py-2.5 text-xs uppercase tracking-[0.18em] text-[var(--text-muted)]"
            onClick={() => setMedia({ url: "/looks/avery.jpg", type: "image" })}
          >
            Use sample frame
          </button>
        )}
        <Button className="mt-5 w-full" onClick={() => void publish()}>
          Share story
        </Button>
      </div>
    </Full>
  );
}

function Full({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-[60] overflow-y-auto bg-[var(--bg)] pb-28 pt-4">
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
