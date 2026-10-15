"use client";

import { Bookmark, Heart, MessageCircle, Share2, ShoppingBag } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FashionImg } from "@/components/FashionImg";
import { fallbackColors, scanImageColors, type ScanColor } from "@/lib/color-scan";
import { shiftHaptic } from "@/lib/haptics";
import type { Post } from "@/lib/types";

const SAVED = "mode-saved-posts";
function loadSaved(): string[] {
  try {
    return JSON.parse(localStorage.getItem(SAVED) || "[]") as string[];
  } catch {
    return [];
  }
}

function fmt(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n);
}

function usePalette(post: Post, active: boolean) {
  const [colors, setColors] = useState<ScanColor[]>(() => fallbackColors(post.scanHexes, post.lookHex).slice(0, 3));
  useEffect(() => {
    if (!active) return;
    let live = true;
    void scanImageColors(post.imageUrl, 3).then((c) => {
      if (live && c.length) setColors(c.slice(0, 3));
    });
    return () => {
      live = false;
    };
  }, [active, post.imageUrl]);
  return colors;
}

/**
 * Post actions drawer: a slim glowing glass crescent on the photo's right edge. Tap or drag it
 * left to slide out the curved glass panel (Like, Comment, Share, Color Palette, Shop the Look, Save).
 * Drag it back right (or tap outside) to close. Marked data-no-swipe so tab swipes leave it alone.
 */
export function PostDrawer({
  post,
  liked,
  onLike,
  onComments,
  onShare,
  onShop,
}: {
  post: Post;
  liked: boolean;
  onLike: () => Promise<void> | void;
  onComments: () => void;
  onShare: () => void;
  onShop: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  const start = useRef<{ x: number; open: boolean; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const colors = usePalette(post, open);
  const W = 196;

  useEffect(() => setSaved(loadSaved().includes(post.id)), [post.id]);

  const shown = drag ?? (open ? 1 : 0);
  const style = { "--drawer-p": shown, "--drawer-w": `${W}px` } as CSSProperties;

  function down(e: React.PointerEvent) {
    e.stopPropagation();
    start.current = { x: e.clientX, open, moved: false };
  }
  function move(e: React.PointerEvent) {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (!s.moved && Math.abs(dx) > 6) {
      s.moved = true;
      // Capture only once it is a drag, so plain taps still reach the row buttons.
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    if (!s.moved) return;
    const base = s.open ? 1 : 0;
    setDrag(Math.max(0, Math.min(1, base - dx / W)));
  }
  function up(fromTab = false) {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (s.moved) suppressClick.current = true;
    const fromPanel = !fromTab && s.open && !s.moved;
    if (fromPanel) return; // a tap inside the open panel is a button tap, not a toggle
    const next = s.moved ? (drag ?? 0) > 0.4 : !s.open;
    setDrag(null);
    if (next !== open) shiftHaptic();
    setOpen(next);
  }

  const total = colors.reduce((a, c) => a + (c.share || 1), 0);
  let acc = 0;
  const ring = colors
    .map((c) => {
      const from = (acc / total) * 360;
      acc += c.share || 1;
      return `${c.hex} ${from}deg ${(acc / total) * 360}deg`;
    })
    .join(",");
  const shopThumbs = (post.productTags ?? []).slice(0, 3);
  const hasShop = !!post.productTags?.length || !!post.shoppable;
  const toggleSave = () => {
    const list = loadSaved();
    const next = list.includes(post.id) ? list.filter((x) => x !== post.id) : [...list, post.id];
    localStorage.setItem(SAVED, JSON.stringify(next));
    setSaved(next.includes(post.id));
    shiftHaptic();
  };

  return (
    <div className="post-drawer" data-no-swipe="" data-open={open ? "" : undefined} style={style}>
      {(open || drag != null) && <button type="button" aria-label="Close actions" className="post-drawer-scrim" onPointerDown={(e) => { e.stopPropagation(); setOpen(false); }} onClick={(e) => e.stopPropagation()} />}
      <div
        className="post-drawer-panel"
        aria-hidden={!open}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => up()}
        onPointerCancel={() => up()}
        onClickCapture={(e) => {
          if (!suppressClick.current) return;
          suppressClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div className="post-drawer-inner">
          <button type="button" className="pd-row" onClick={() => void onLike()} aria-label="Like">
            <Heart fill={liked ? "currentColor" : "none"} />
            <span>Like</span>
            <b>{fmt(post.likes?.length ?? 0)}</b>
          </button>
          <button type="button" className="pd-row" onClick={onComments} aria-label="Comment">
            <MessageCircle />
            <span>Comment</span>
            <b>{fmt(post.comments?.length ?? 0)}</b>
          </button>
          <button type="button" className="pd-row" onClick={onShare} aria-label="Share">
            <Share2 />
            <span>Share</span>
          </button>
          <i className="pd-div" />
          <p className="pd-label">Color palette</p>
          <div className="pd-palette">
            <span className="pd-ring" style={{ background: `conic-gradient(${ring})` }} />
            <ul>
              {colors.map((c) => (
                <li key={c.hex}>
                  <i style={{ background: c.hex }} />
                  {c.name}
                </li>
              ))}
            </ul>
          </div>
          {hasShop && (
            <>
              <p className="pd-label">Shop the look</p>
              <button type="button" className="pd-shop" onClick={onShop} aria-label="Shop the look">
                {(shopThumbs.length ? shopThumbs : [null, null, null]).map((t, i) => (
                  <span key={t?.id ?? i} className="pd-thumb">
                    <FashionImg src={t?.imageUrl || post.imageUrl} alt={t?.name ?? ""} className="h-full w-full" />
                  </span>
                ))}
                <ShoppingBag />
              </button>
            </>
          )}
          <button type="button" className="pd-row pd-save" onClick={toggleSave} aria-label="Save">
            <Bookmark fill={saved ? "currentColor" : "none"} />
            <span>{saved ? "Saved" : "Save"}</span>
          </button>
        </div>
      </div>
      <button
        type="button"
        className="post-drawer-tab"
        aria-label="Post actions"
        aria-expanded={open}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => up(true)}
        onPointerCancel={() => {
          start.current = null;
          setDrag(null);
        }}
      >
        <span><Heart />{fmt(post.likes?.length ?? 0)}</span>
        <span><MessageCircle />{fmt(post.comments?.length ?? 0)}</span>
        <span><Share2 /></span>
      </button>
    </div>
  );
}

/**
 * Comments roll upward like end credits (gold USERNAME, then the line), looping. Touch pauses;
 * a tap opens the full comments. Pure CSS transform animation, so it stays on the compositor.
 */
export function CreditsRoll({ post, onOpen }: { post: Post; onOpen: () => void }) {
  const [paused, setPaused] = useState(false);
  const list = post.comments ?? [];
  if (!list.length) return null;
  const loop = [...list, ...list];
  const dur = Math.max(8, list.length * 3.2);
  return (
    <button
      type="button"
      className="credits-roll"
      data-paused={paused ? "" : undefined}
      aria-label={`Comments (${list.length}). Tap to open`}
      onPointerDown={() => setPaused(true)}
      onPointerUp={() => setPaused(false)}
      onPointerLeave={() => setPaused(false)}
      onPointerCancel={() => setPaused(false)}
      onClick={onOpen}
    >
      <span className="credits-rail" aria-hidden>
        <i /><i /><i />
      </span>
      <span className="credits-window">
        <span className="credits-track" style={{ animationDuration: `${dur}s` }}>
          {loop.map((c, i) => (
            <span key={`${c.id}-${i}`} className="credits-line">
              <b>{c.userName || "Guest"}</b>
              <span>{c.text}</span>
            </span>
          ))}
        </span>
      </span>
      <span className="credits-hint" aria-hidden>Scrolling ↑</span>
    </button>
  );
}
