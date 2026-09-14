"use client";

import {
  Eye,
  GripVertical,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Type,
  X,
} from "lucide-react";
import { useMemo, useRef, useState, type CSSProperties, type DragEvent } from "react";
import { FashionImg } from "@/components/FashionImg";
import { PhotoSlot } from "@/components/PhotoSlot";
import { Button } from "@/components/ui/button";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useLiveCollection } from "@/hooks/use-collection";
import {
  PAGE_ACCENTS,
  PAGE_BLOCK_KINDS,
  accentHex,
  newPageBlock,
  pageBlocksOf,
  pageStyleOf,
} from "@/lib/atelier";
import { getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import { liveStoriesFor } from "@/lib/story-sync";
import type { ClosetItem, PageAccent, PageBlock, PageBlockKind, Post, Story, UserProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND_ICON = {
  imageHero: ImageIcon,
  productGrid: LayoutGrid,
  storyStack: Layers,
  textEditor: Type,
} as const;

export function PageStudio({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { profile } = useAppNav();
  const page = pageStyleOf(profile);
  const [blocks, setBlocks] = useState<PageBlock[]>(() => pageBlocksOf(profile));
  const [accent, setAccent] = useState<PageAccent>(page.accent);
  const [preview, setPreview] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const dragKind = useRef<PageBlockKind | null>(null);

  const { docs: posts } = useLiveCollection<Post>(paths.posts(), [
    { type: "orderBy", field: "createdAt", dir: "desc" },
  ]);
  const { docs: stories } = useLiveCollection<Story>(paths.stories());
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const mine = posts.filter((p) => p.userId === user?.uid);
  const myStories = user ? liveStoriesFor(stories, user.uid) : [];

  function addBlock(kind: PageBlockKind) {
    setBlocks((cur) => [...cur, newPageBlock(kind)]);
  }

  function removeBlock(id: string) {
    setBlocks((cur) => cur.filter((b) => b.id !== id));
  }

  function moveBlock(fromId: string, toId: string) {
    if (fromId === toId) return;
    setBlocks((cur) => {
      const from = cur.findIndex((b) => b.id === fromId);
      const to = cur.findIndex((b) => b.id === toId);
      if (from < 0 || to < 0) return cur;
      const next = [...cur];
      const [row] = next.splice(from, 1);
      next.splice(to, 0, row);
      return next;
    });
  }

  function patchBlock(id: string, partial: Partial<PageBlock>) {
    setBlocks((cur) => cur.map((b) => (b.id === id ? { ...b, ...partial } : b)));
  }

  async function persist() {
    if (!user) return;
    const layer = getDataLayer();
    const payload = { pageBlocks: blocks, pageAccent: accent };
    await layer.setDoc(paths.profile(user.uid), payload);
    await layer.setDoc(paths.creator(user.uid), payload);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1600);
  }

  function onPaletteDragStart(kind: PageBlockKind) {
    dragKind.current = kind;
  }

  function onCanvasDragOver(e: DragEvent) {
    e.preventDefault();
  }

  function onCanvasDrop(e: DragEvent) {
    e.preventDefault();
    if (dragKind.current) {
      addBlock(dragKind.current);
      dragKind.current = null;
    }
  }

  return (
    <div className="page-studio" style={{ "--page-accent": accentHex(accent) } as CSSProperties}>
      <header className="page-studio-bar">
        <div>
          <p className="page-studio-kicker">Unique feature · 03</p>
          <h2>Page Customize</h2>
        </div>
        <div className="page-studio-bar-tools">
          <button
            type="button"
            className={cn("studio-preview-toggle", preview && "is-on")}
            onClick={() => setPreview((v) => !v)}
            aria-pressed={preview}
          >
            <Eye />
            Preview mode
          </button>
          <button type="button" onClick={onClose} aria-label="Close studio" className="rounded-full p-2">
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>
      <p className="page-studio-lede">
        Drag layout blocks to build your page. Live preview updates in real time. Accent colors persist with the demo house.
      </p>

      {!preview && (
        <>
          <p className="page-studio-label">Layout blocks</p>
          <div className="studio-palette">
            {PAGE_BLOCK_KINDS.map((k) => {
              const Icon = KIND_ICON[k.id];
              return (
                <button
                  key={k.id}
                  type="button"
                  draggable
                  onDragStart={() => onPaletteDragStart(k.id)}
                  onClick={() => addBlock(k.id)}
                  className="studio-palette-chip"
                >
                  <Icon />
                  <span>
                    {k.label}
                    <i>{k.hint}</i>
                  </span>
                </button>
              );
            })}
          </div>

          <p className="page-studio-label">Page stack · drag to reorder</p>
          <div
            className="studio-stack"
            onDragOver={onCanvasDragOver}
            onDrop={onCanvasDrop}
          >
            {blocks.length === 0 && (
              <p className="studio-empty">Drop a block here, or tap one from the palette.</p>
            )}
            {blocks.map((block) => {
              const Icon = KIND_ICON[block.kind];
              return (
                <div
                  key={block.id}
                  className={cn("studio-block", dragId === block.id && "is-dragging")}
                  draggable
                  onDragStart={() => setDragId(block.id)}
                  onDragEnd={() => setDragId(null)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragId) moveBlock(dragId, block.id);
                  }}
                >
                  <span className="studio-block-grip" aria-hidden>
                    <GripVertical />
                  </span>
                  <Icon />
                  <div className="min-w-0 flex-1">
                    <p>{block.title || PAGE_BLOCK_KINDS.find((k) => k.id === block.kind)?.label}</p>
                    {block.kind === "textEditor" ? (
                      <textarea
                        className="studio-note"
                        rows={3}
                        value={block.body ?? ""}
                        onChange={(e) => patchBlock(block.id, { body: e.target.value })}
                        aria-label="Editor’s note"
                      />
                    ) : (
                      <span>{PAGE_BLOCK_KINDS.find((k) => k.id === block.kind)?.hint}</span>
                    )}
                  </div>
                  <button type="button" onClick={() => removeBlock(block.id)} aria-label="Remove block">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      <p className="page-studio-label">Accent colors</p>
      <div className="profile-swatches px-5">
        {PAGE_ACCENTS.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-label={a.label}
            className={cn("profile-swatch", accent === a.id && "is-on")}
            style={{ background: a.hex }}
            onClick={() => setAccent(a.id)}
          />
        ))}
      </div>

      <p className="page-studio-label">Live preview</p>
      <div className="studio-preview">
        <PageCanvas
          blocks={blocks}
          accent={accent}
          person={profile}
          posts={mine}
          stories={myStories}
          closet={closet}
          preview
        />
      </div>

      <div className="px-5 pb-10 pt-4">
        <Button className="w-full" variant="accent" onClick={() => void persist()}>
          {saved ? "Page saved" : "Save page"}
        </Button>
        <p className="profile-saved">
          {saved ? "Customization stored on this demo house." : "Saves to the local atelier store."}
        </p>
      </div>
    </div>
  );
}

export function PageCanvas({
  blocks,
  accent,
  person,
  posts,
  stories,
  closet,
  preview,
  onOpenPost,
  onOpenStory,
}: {
  blocks: PageBlock[];
  accent: PageAccent;
  person?: UserProfile | null;
  posts: Post[];
  stories: Story[];
  closet?: ClosetItem[];
  preview?: boolean;
  onOpenPost?: (post: Post) => void;
  onOpenStory?: () => void;
}) {
  const hero = person?.headerMediaUrl || posts[0]?.imageUrl || person?.photoURL || "/looks/avery.jpg";
  const heroVideo = person?.headerMediaType === "video" && Boolean(person.headerMediaUrl);
  const tiles = useMemo(() => {
    if (posts.length) return posts.slice(0, 6);
    return (closet ?? []).slice(0, 6).map((c) => ({
      id: c.id,
      imageUrl: c.imageUrl,
      caption: c.name,
    }));
  }, [posts, closet]);

  return (
    <div className="page-canvas" style={{ "--page-accent": accentHex(accent) } as CSSProperties}>
      {blocks.length === 0 && (
        <p className="studio-empty">No blocks yet — add Image Hero, Product Grid, Story Stack, or Text Editor.</p>
      )}
      {blocks.map((block) => {
        if (block.kind === "imageHero") {
          return (
            <figure key={block.id} className="page-block-hero">
              {heroVideo && !preview ? (
                <video src={person?.headerMediaUrl} muted playsInline autoPlay loop />
              ) : heroVideo ? (
                <video src={person?.headerMediaUrl} muted playsInline preload="metadata" />
              ) : (
                <FashionImg src={hero} alt="" />
              )}
              <figcaption>{block.title || "Image Hero"}</figcaption>
            </figure>
          );
        }
        if (block.kind === "productGrid") {
          return (
            <section key={block.id} className="page-block-grid-wrap">
              <p className="page-block-kicker">{block.title || "Product Grid"}</p>
              {tiles.length === 0 ? (
                <p className="studio-empty">No editorials on this house yet.</p>
              ) : (
                <div className="page-block-grid">
                  {tiles.map((p) => {
                    const editorial = posts.find((x) => x.id === p.id);
                    if (editorial) {
                      return (
                        <PhotoSlot key={p.id} post={editorial} className="page-block-tile">
                          <FashionImg src={p.imageUrl} alt={p.caption || ""} />
                        </PhotoSlot>
                      );
                    }
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onOpenPost?.(p as Post)}
                      >
                        <FashionImg src={p.imageUrl} alt={p.caption || ""} />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          );
        }
        if (block.kind === "storyStack") {
          const covers = stories.slice(0, 4);
          return (
            <section key={block.id} className="page-block-stack-wrap">
              <p className="page-block-kicker">{block.title || "Story Stack"}</p>
              {covers.length === 0 ? (
                <p className="studio-empty">No live stories on this house.</p>
              ) : (
                <button
                  type="button"
                  className="page-block-stack"
                  onClick={onOpenStory}
                  aria-label="Open story stack"
                >
                  {covers.map((s, i) => (
                    <span key={s.id} style={{ zIndex: covers.length - i }} data-depth={i}>
                      {s.mediaType === "video" ? (
                        <video src={s.mediaUrl} muted playsInline preload="metadata" />
                      ) : (
                        <FashionImg src={s.mediaUrl} alt="" />
                      )}
                    </span>
                  ))}
                </button>
              )}
            </section>
          );
        }
        return (
          <blockquote key={block.id} className="page-block-note">
            <p className="page-block-kicker">{block.title || "Editor’s note"}</p>
            <p>{block.body || "Write the house note in Page Studio."}</p>
          </blockquote>
        );
      })}
    </div>
  );
}
