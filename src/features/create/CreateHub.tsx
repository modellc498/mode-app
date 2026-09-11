"use client";

import { Camera, ImagePlus, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { STORY_TTL_MS } from "@/lib/constants";
import { getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import type { ClosetItem, DigitizeResult } from "@/lib/types";
import { compressImage, fileToDataUrl, uid } from "@/lib/utils";

export function CreateHub() {
  const { pop, replace } = useAppNav();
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
    try {
      const image = await compressImage(file);
      setPreview(image);
      const dig = await fetch("/api/gemini/digitize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: image, mimeType: file.type }),
      }).then((r) => r.json());
      if (dig.error && !dig.dominantHexCode) throw new Error(dig.error);
      setResult({
        dominantHexCode: dig.dominantHexCode,
        materialComposition: dig.materialComposition,
        itemCategory: dig.itemCategory,
      });
      setStub(Boolean(dig.stub));
      setName(dig.itemCategory || "Garment");
      const lens = await fetch("/api/lens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemCategory: dig.itemCategory,
          dominantHexCode: dig.dominantHexCode,
          materialComposition: dig.materialComposition,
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
    const id = uid("closet");
    await getDataLayer().setDoc(paths.closetItem(user.uid, id), {
      id,
      userId: user.uid,
      imageUrl: preview,
      name: name || result.itemCategory,
      ...result,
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
      <div className="px-5">
        <p className="text-sm text-[var(--text-muted)]">
          Photograph one garment, isolated. Gemini reads hue, hand, and category.
        </p>
        <label className="mt-5 flex aspect-[3/4] cursor-pointer items-center justify-center overflow-hidden rounded-[28px] border border-dashed border-[var(--line)] bg-[var(--bg-elevated)]">
          {preview ? (
             
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="px-8 text-center text-sm text-[var(--text-muted)]">
              Tap to shoot or upload
            </span>
          )}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && void analyze(e.target.files[0])}
          />
        </label>
        {busy && <p className="mt-4 text-center text-sm text-[var(--accent-gold)]">Reading the cloth…</p>}
        {result && (
          <div className="mt-5 space-y-3 rounded-[24px] border border-[var(--line)] p-4">
            <div className="flex items-center gap-3">
              <span
                className="h-10 w-10 rounded-full border border-white/20"
                style={{ background: result.dominantHexCode }}
              />
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-[var(--text-muted)]">
                  dominantHexCode
                </p>
                <p>{result.dominantHexCode}</p>
              </div>
            </div>
            <p className="text-sm">
              <span className="text-[var(--text-muted)]">Material · </span>
              {result.materialComposition}
            </p>
            <p className="text-sm">
              <span className="text-[var(--text-muted)]">Category · </span>
              {result.itemCategory}
            </p>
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
  const { profile, pop } = useAppNav();
  const { show } = useModal();
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const [image, setImage] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [itemId, setItemId] = useState<string>("");
  const [busy, setBusy] = useState(false);

  async function publish() {
    if (!user || !image) {
      await show({
        title: "Need a frame",
        message: "Upload a photograph before publishing.",
        variant: "error",
      });
      return;
    }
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
    await show({
      title: "Published",
      message: "Your editorial is on the desk for everyone who follows you.",
      variant: "success",
    });
    pop();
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
    </Full>
  );
}

export function NewStoryFlow() {
  const { user } = useAuth();
  const { pop } = useAppNav();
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
    const id = uid("story");
    const now = Date.now();
    await getDataLayer().setDoc(paths.story(id), {
      id,
      userId: user.uid,
      mediaUrl: media.url,
      mediaType: media.type,
      createdAt: now,
      expiresAt: now + STORY_TTL_MS,
      viewedBy: [user.uid],
    });
    await show({
      title: "Story live",
      message: "It expires in 24 hours and syncs with Your Story on Profile.",
      variant: "success",
    });
    pop();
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
        <Button className="mt-5 w-full" onClick={() => void publish()}>
          Share story
        </Button>
      </div>
    </Full>
  );
}

function Full({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[var(--bg)] pb-10 pt-4">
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
