"use client";

import { ChevronLeft, Compass, Gem, MessageCircle, SquarePlus, User, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type SVGProps } from "react";
import { type TabId } from "@/contexts/app-nav-context";
import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { shiftHaptic } from "@/lib/haptics";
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

/** Alexander's gold M: thin stems, a V, and the small angled notch under the centre. Tile home only. */
export function ModeLineM({ size = 34 }: { size?: number }) {
  return (
    <svg className="tile-m" role="img" aria-label="MODE" viewBox="0 0 100 100" width={size} height={size} fill="#e9c98b">
      <path d="M5.5 2 50 45 94.5 2V96H87.5V24.6L50 61.5 12.5 24.6V96H5.5Z" />
      <path d="M42 65.5 37 62.5 21 81Z" />
      <path d="M58 65.5 63 62.5 79 78Z" />
    </svg>
  );
}

type Tile = { id: TabId; label: string; Icon: (p: { strokeWidth?: number }) => React.ReactNode; video: string; bg: string; glow: string };

const ALL_TILES: Tile[] = [
  { id: "feed", label: "Feed", Icon: CardsIcon, video: "/tiles/feed.mp4", bg: "/looks/post-demo-1.jpg", glow: "rgba(232,196,106,.30)" },
  { id: "explore", label: "Explore", Icon: Compass, video: "/tiles/explore.mp4", bg: "/looks/chrome.jpg", glow: "rgba(46,214,196,.28)" },
  { id: "genesis", label: "Genesis AI", Icon: Gem, video: "/tiles/genesis.mp4", bg: "/genesis/genesis-face.jpg", glow: "rgba(140,80,230,.34)" },
  { id: "create", label: "Create", Icon: SquarePlus, video: "/tiles/create.mp4", bg: "/splash-nebula.jpg", glow: "rgba(232,196,106,.28)" },
  { id: "inbox", label: "Inbox", Icon: MessageCircle, video: "/tiles/inbox.mp4", bg: "/splash-stars.jpg", glow: "rgba(46,214,196,.26)" },
  { id: "profile", label: "Profile", Icon: User, video: "/tiles/profile.mp4", bg: "/looks/avery.jpg", glow: "rgba(140,80,230,.30)" },
];
export const TILES = GENESIS_UI_ENABLED ? ALL_TILES : ALL_TILES.filter((t) => t.id !== "genesis");
const PER_PAGE = 3;
const PAGES = Math.ceil(TILES.length / PER_PAGE);
export const TILE_LABEL: Record<string, string> = Object.fromEntries(ALL_TILES.map((t) => [t.id, t.label]));

function useClock() {
  const [now, setNow] = useState<string>("");
  useEffect(() => {
    const tick = () => setNow(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
    tick();
    const id = window.setInterval(tick, 15000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/**
 * Concept D home: giant tiles that ARE the tabs. Stays mounted (hidden) while a tab is open so the
 * page you left on is remembered. Pages scroll sideways with scroll-snap (compositor, 60fps).
 */
export function TileHome({ visible, unread, onOpen }: { visible: boolean; unread: number; onOpen: (id: TabId) => void }) {
  const clock = useClock();
  const [page, setPage] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const downAt = useRef(0);
  const [reduced, setReduced] = useState(false);
  useEffect(() => setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    const next = Math.round(el.scrollLeft / el.clientWidth);
    if (next !== page) setPage(next);
  }
  function goPage(i: number) {
    scroller.current?.scrollTo({ left: i * (scroller.current?.clientWidth ?? 0), behavior: "smooth" });
  }

  return (
    <div className={cn("tile-home", !visible && "is-away")} data-tile-home="" aria-hidden={!visible} inert={visible ? undefined : true}>
      <header className="tile-head">
        <ModeLineM />
        <span className="tile-clock">{clock}</span>
      </header>
      <div className="tile-pages" ref={scroller} onScroll={onScroll}>
        {Array.from({ length: PAGES }, (_, pi) => (
          <div className="tile-page" key={pi}>
            {TILES.slice(pi * PER_PAGE, pi * PER_PAGE + PER_PAGE).map(({ id, label, Icon, bg, video, glow }) => (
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
                <span className="tile-bg" style={{ backgroundImage: `url(${bg})` }} aria-hidden />
                <TileVideo src={video} play={visible && page === pi && !reduced} />
                <span className="tile-shade" aria-hidden />
                <span className="tile-body">
                  <Icon strokeWidth={0.9} />
                  <b>{label}</b>
                </span>
                {id === "inbox" && unread > 0 ? <i className="tile-badge">{unread > 9 ? "9+" : unread}</i> : null}
              </button>
            ))}
          </div>
        ))}
      </div>
      <nav className="tile-dots" aria-label="Pages">
        {Array.from({ length: PAGES }, (_, i) => (
          <button key={i} type="button" aria-label={`Page ${i + 1}`} aria-current={page === i} className={cn(page === i && "on")} onClick={() => goPage(i)} />
        ))}
      </nav>
    </div>
  );
}

/** Gold thin-line back button + the open screen's name. Sits in its own strip so it never covers a header. */
export function TileBack({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <>
      <button type="button" className="tile-back" data-tile-back="" aria-label="Back to home" onClick={() => { shiftHaptic(); onBack(); }}>
        <ChevronLeft strokeWidth={1.2} />
      </button>
      <span className="tile-title" aria-hidden>{label}</span>
    </>
  );
}

/** Muted looping scrim. Pre-blurred and dimmed in the file itself (about 20-65 KB each), so no runtime filter. Paused unless on screen. */
function TileVideo({ src, play }: { src: string; play: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    if (play) void v.play().catch(() => undefined);
    else v.pause();
  }, [play]);
  return <video ref={ref} className="tile-video" src={src} muted playsInline autoPlay loop preload="auto" disablePictureInPicture aria-hidden tabIndex={-1} />;
}
