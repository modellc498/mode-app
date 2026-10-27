"use client";

import { ChevronLeft, ChevronRight, Compass, Gem, MessageCircle, SquarePlus, User, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type SVGProps } from "react";
import { type TabId } from "@/contexts/app-nav-context";
import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { shiftHaptic } from "@/lib/haptics";
import { SWIPE_TAB_EVENT } from "@/lib/ui-gestures";
import { TILE_POSTER } from "@/lib/tile-posters";
import { cn } from "@/lib/utils";

/** Three vertical cards, the Feed icon from the concept mock (same thin line style as lucide). */
function CardsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <rect x="2.5" y="6.5" width="5.5" height="11" rx="1.4" />
      <rect x="9.25" y="3.5" width="5.5" height="17" rx="1.4" />
      <rect x="16" y="6.5" width="5.5" height="11" rx="1.4" />
    </svg>
  );
}

type Tile = { id: TabId; label: string; Icon: (p: { strokeWidth?: number }) => React.ReactNode; video: string; glow: string };

const ALL_TILES: Tile[] = [
  { id: "feed", label: "Feed", Icon: CardsIcon, video: "/tiles/feed.mp4", glow: "rgba(232,196,106,.30)" },
  { id: "explore", label: "Explore", Icon: Compass, video: "/tiles/explore.mp4", glow: "rgba(46,214,196,.28)" },
  { id: "genesis", label: "Genesis AI", Icon: Gem, video: "/tiles/genesis.mp4", glow: "rgba(140,80,230,.34)" },
  { id: "create", label: "Create", Icon: SquarePlus, video: "/tiles/create.mp4", glow: "rgba(232,196,106,.28)" },
  { id: "inbox", label: "Inbox", Icon: MessageCircle, video: "/tiles/inbox.mp4", glow: "rgba(46,214,196,.26)" },
  { id: "profile", label: "Profile", Icon: User, video: "/tiles/profile.mp4", glow: "rgba(140,80,230,.30)" },
];
export const TILES = GENESIS_UI_ENABLED ? ALL_TILES : ALL_TILES.filter((t) => t.id !== "genesis");
export const TILE_LABEL: Record<string, string> = Object.fromEntries(ALL_TILES.map((t) => [t.id, t.label]));

/**
 * Concept D home: giant tiles that ARE the tabs. Stays mounted (hidden) while a tab is open so the
 * page you left on is remembered. One vertical-scrolling column: every tile is reachable by scrolling up/down only, never sideways.
 */
export function TileHome({ visible, unread, onOpen }: { visible: boolean; unread: number; onOpen: (id: TabId) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const downAt = useRef(0);
  const [reduced, setReduced] = useState(false);
  useEffect(() => setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);

  return (
    <div className={cn("tile-home", !visible && "is-away")} data-tile-home="" aria-hidden={!visible} inert={visible ? undefined : true}>
      <header className="tile-head">
        <h1 className="tile-wordmark">MODE</h1>
      </header>
      <div className="tile-pages" ref={scroller}>
        {TILES.map(({ id, label, Icon, video, glow }) => (
          <button
            key={id}
            type="button"
            className="tile"
            data-tile={id}
            aria-label={label}
            style={{ ["--tile-glow" as string]: glow }}
            onPointerDown={() => { downAt.current = performance.now(); }}
            onClick={() => {
              // A long press on the home does nothing (no hold menu here, and it must not open a tab by accident).
              if (performance.now() - downAt.current > 550) return;
              shiftHaptic();
              onOpen(id);
            }}
          >
            <span className="tile-bg" style={{ backgroundImage: `url(${TILE_POSTER[id]})` }} aria-hidden />
            <TileVideo src={video} poster={TILE_POSTER[id]} play={visible && !reduced} root={scroller} />
            <span className="tile-shade" aria-hidden />
            <span className="tile-body">
              <Icon strokeWidth={0.9} />
              <b>{label}</b>
            </span>
            {id === "inbox" && unread > 0 ? <i className="tile-badge">{unread > 9 ? "9+" : unread}</i> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The tab that follows `id` in tile order (the last one wraps to the first). */
export function nextTileId(id: TabId, dir: 1 | -1 = 1): TabId {
  const i = TILES.findIndex((t) => t.id === id);
  const at = i < 0 ? 0 : i;
  return TILES[(at + dir + TILES.length) % TILES.length].id;
}

/** Inside an opened tab, a horizontal swipe (fired by HoldAndSwipe, which already ignores vertical scrolls and inner carousels) turns to the next / previous tab. */
export function TileSwipeBridge({ enabled, openedId, onGo }: { enabled: boolean; openedId: TabId; onGo: (id: TabId) => void }) {
  const live = useRef({ enabled, openedId, onGo });
  live.current = { enabled, openedId, onGo };
  useEffect(() => {
    const on = (e: Event) => {
      const { enabled: ok, openedId: id, onGo: go } = live.current;
      if (!ok) return;
      const sign = (e as CustomEvent<{ sign: number }>).detail?.sign === -1 ? -1 : 1;
      shiftHaptic();
      go(nextTileId(id, sign));
    };
    window.addEventListener(SWIPE_TAB_EVENT, on);
    return () => window.removeEventListener(SWIPE_TAB_EVENT, on);
  }, []);
  return null;
}

/** Gold thin-line back button, the open screen's name, and (top right) a small "NEXT TAB >" link. Own strip, never covers a header. */
export function TileBack({ label, openedId, onBack, onNext }: { label: string; openedId: TabId; onBack: () => void; onNext: (id: TabId) => void }) {
  const nextId = nextTileId(openedId, 1);
  const next = TILES.find((t) => t.id === nextId)!;
  const NextIcon = next.Icon;
  return (
    <>
      <button type="button" className="tile-back" data-tile-back="" aria-label="Back to home" onClick={() => { shiftHaptic(); onBack(); }}>
        <ChevronLeft strokeWidth={1.2} />
      </button>
      <span className="tile-title" aria-hidden>{label}</span>
      <button type="button" className="tile-next" data-tile-next={nextId} data-no-swipe="" aria-label={`Next: ${next.label}`} onClick={() => { shiftHaptic(); onNext(nextId); }}>
        <NextIcon strokeWidth={1.1} />
        <b>{next.label}</b>
        <ChevronRight strokeWidth={1.2} />
      </button>
    </>
  );
}

/** Muted looping scrim. Pre-blurred and dimmed in the file itself (about 20-65 KB each), so no runtime filter. Plays only while its tile is on screen. */
function TileVideo({ src, poster, play, root }: { src: string; poster: string; play: boolean; root: React.RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    const v = ref.current;
    if (!v || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { root: root.current, threshold: 0.05 });
    io.observe(v);
    return () => io.disconnect();
  }, [root]);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    if (play && onScreen) void v.play().catch(() => undefined);
    else v.pause();
  }, [play, onScreen]);
  return <video ref={ref} className="tile-video" src={src} poster={poster} muted playsInline autoPlay loop preload="auto" disablePictureInPicture aria-hidden tabIndex={-1} />;
}
