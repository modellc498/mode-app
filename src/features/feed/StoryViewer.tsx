"use client";

import { Bookmark, ChevronDown, Heart, Maximize2, MessageCircle, Send, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { FashionImg } from "@/components/FashionImg";
import { VerifiedMark } from "@/components/VerifiedMark";
import { entitledBadge } from "@/lib/verification";
import { Input } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { useResolvedSrc } from "@/hooks/use-resolved-src";
import { useStoryClock } from "@/hooks/use-story-clock";
import { getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import { IMAGE_DWELL_MS, clockOffset, reportClockDuration, startClock } from "@/lib/story-sync";
import { storyLook } from "@/lib/editorial";
import { threadIdFor, uid } from "@/lib/utils";
import type { Story, UserProfile } from "@/lib/types";

const PAGE_TURN_MS = 620;
/** Press this long without moving to pause; keep holding and slide sideways to skim. */
const HOLD_MS = 180;
const TAP_SLOP = 10;
const SKIM_START = 8;

type Gesture = {
  id: number;
  x: number;
  y: number;
  left: number;
  width: number;
  timer: number;
  held: boolean;
  moved: boolean;
  skim: { anchorX: number; anchorMs: number } | null;
};

function isControl(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el?.closest) return false;
  return Boolean(el.closest("button:not(.story-half), a, input, textarea, select, form, [data-story-control]"));
}

function useBannerSlot(active: boolean) {
  const { tab } = useAppNav();
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!active) {
      setSlot(null);
      return;
    }
    const find = () => document.getElementById("story-banner-slot");
    const node = find();
    if (node) {
      setSlot(node);
      return;
    }
    const id = window.setInterval(() => {
      const next = find();
      if (next) {
        setSlot(next);
        window.clearInterval(id);
      }
    }, 16);
    return () => window.clearInterval(id);
  }, [active, tab]);

  return slot;
}

function StoryMedia({
  story,
  muted,
  seekMs,
  clock,
  onEnded,
  fit = "cover",
}: {
  story: Story;
  muted?: boolean;
  seekMs?: number;
  clock?: { userId: string; storyId: string; epoch: number; durationMs: number } | null;
  onEnded?: () => void;
  fit?: "cover" | "contain";
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const src = useResolvedSrc(story.mediaType === "video" ? story.mediaUrl : story.mediaUrl);
  useEffect(() => {
    const node = ref.current;
    if (!node || !src || story.mediaType !== "video") return;
    const apply = () => {
      if (clock) void reportClockDuration(clock, (node.duration || 0) * 1000);
      if (seekMs != null && node.duration > 0) {
        const t = Math.min(seekMs / 1000, Math.max(0, node.duration - 0.05));
        if (Math.abs(node.currentTime - t) > 0.25) node.currentTime = t;
      }
      node.muted = Boolean(muted);
      void node.play().catch(() => undefined);
    };
    apply();
    node.addEventListener("loadedmetadata", apply);
    return () => node.removeEventListener("loadedmetadata", apply);
  }, [story.id, seekMs, clock, story.mediaType, muted, src]);

  if (story.mediaType === "video") {
    return (
      <video
        ref={ref}
        key={story.id}
        src={src}
        className={fit === "contain" ? "h-full w-full object-contain" : "h-full w-full object-cover"}
        autoPlay
        playsInline
        muted={muted}
        onEnded={onEnded}
      />
    );
  }
  return (
    <FashionImg
      src={src}
      alt=""
      className={fit === "contain" ? "h-full w-full object-contain" : "h-full w-full"}
    />
  );
}

/** Full-screen story media. The viewer owns playback here (pause, skim), not the shared clock. */
function ViewerMedia({
  story,
  muted,
  startFor,
  clock,
  videoRef,
  isPaused,
  onDuration,
  onEnded,
}: {
  story: Story;
  muted: boolean;
  /** Where to start: ms into the clip, or Infinity for "the last frame" (skimming backwards). */
  startFor: (id: string) => number;
  clock: { userId: string; storyId: string; epoch: number; durationMs: number } | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  isPaused: () => boolean;
  onDuration: (id: string, ms: number) => void;
  onEnded: () => void;
}) {
  const local = useRef<HTMLVideoElement | null>(null);
  const src = useResolvedSrc(story.mediaUrl);
  const startRef = useRef(startFor);
  startRef.current = startFor;
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const pausedRef = useRef(isPaused);
  pausedRef.current = isPaused;
  const durationRef = useRef(onDuration);
  durationRef.current = onDuration;

  useEffect(() => {
    const node = local.current;
    if (!node || !src || story.mediaType !== "video") return;
    videoRef.current = node;
    let seeded = false;
    const apply = () => {
      const dur = node.duration;
      if (!Number.isFinite(dur) || dur <= 0) return;
      durationRef.current(story.id, dur * 1000);
      const live = clockRef.current;
      if (live && live.storyId === story.id) void reportClockDuration(live, dur * 1000);
      if (!seeded) {
        seeded = true;
        const from = startRef.current(story.id);
        const want = from === Infinity ? dur - 0.15 : from / 1000;
        const t = Math.max(0, Math.min(want, dur - 0.08));
        if (t > 0.05 && Math.abs(node.currentTime - t) > 0.12) node.currentTime = t;
      }
      if (pausedRef.current()) node.pause();
      else void node.play().catch(() => undefined);
    };
    apply();
    node.addEventListener("loadedmetadata", apply);
    return () => {
      node.removeEventListener("loadedmetadata", apply);
      if (videoRef.current === node) videoRef.current = null;
    };
  }, [story.id, story.mediaType, src, videoRef]);

  useEffect(() => {
    const node = local.current;
    if (node) node.muted = muted;
  }, [muted, src]);

  if (story.mediaType === "video") {
    return (
      <video
        ref={local}
        key={story.id}
        src={src || undefined}
        className="story-viewer-media h-full w-full object-cover"
        autoPlay
        playsInline
        muted={muted}
        preload="auto"
        disablePictureInPicture
        onEnded={onEnded}
      />
    );
  }
  return <FashionImg src={src} alt="" className="story-viewer-media h-full w-full" />;
}

export function StoryViewer({
  userIds,
  index,
  onClose,
  presentation = "full",
  onCollapse,
  onExpand,
  startLatest = false,
}: {
  userIds: string[];
  index: number;
  /** Build 30: "Your story" opens on the newest clip (what the card and the profile header loop). */
  startLatest?: boolean;
  onClose: () => void;
  presentation?: "full" | "banner";
  onCollapse?: () => void;
  onExpand?: () => void;
}) {
  const { user } = useAuth();
  const { profile, push, pop } = useAppNav();
  const banner = presentation === "banner";
  const bannerSlot = useBannerSlot(banner);
  const { show } = useModal();
  const { docs: stories } = useLiveCollection<Story>(paths.stories());
  const { docs: creators } = useLiveCollection<UserProfile>(paths.creators());
  const [userIndex, setUserIndex] = useState(index);
  const [storyIndex, setStoryIndex] = useState(0);
  const [flip, setFlip] = useState<"idle" | "next" | "prev">("idle");
  const [reply, setReply] = useState("");
  const [replyOpen, setReplyOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [liked, setLiked] = useState(false);
  const [muted, setMuted] = useState(false);
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const flipping = useRef(false);
  const bannerRef = useRef(banner);
  bannerRef.current = banner;

  const groups = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, Story[]>();
    for (const st of stories.filter((s) => s.expiresAt > now)) {
      const arr = map.get(st.userId) ?? [];
      arr.push(st);
      map.set(st.userId, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.createdAt - b.createdAt);
    return map;
  }, [stories]);

  const uidAt = userIds[userIndex];
  const { clock } = useStoryClock(uidAt);
  const list = useMemo(() => groups.get(uidAt) ?? [], [groups, uidAt]);
  const current = list[storyIndex];
  // Banner follows the shared clock frame by frame. Full screen joins it once, then owns playback.
  const seekMs = banner && clock && current && clock.storyId === current.id
    ? clockOffset(clock).offsetMs
    : 0;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const tickRef = useRef<HTMLElement | null>(null);
  const pausedRef = useRef(false);
  const imageElapsed = useRef(0);
  const durations = useRef(new Map<string, number>());
  const startAt = useRef<{ id: string; ms: number } | null>(null);
  const joinedFor = useRef<string | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const [held, setHeld] = useState(false);
  const [skimming, setSkimming] = useState(false);

  useEffect(() => {
    if (!bannerRef.current) return;
    if (!clock) return;
    const i = list.findIndex((s) => s.id === clock.storyId);
    if (i >= 0 && i !== storyIndex) setStoryIndex(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock?.storyId, uidAt]);

  // Full screen: on open, pick up where the feed card / profile header is, exactly once per person.
  const shownAt = useRef({ id: "", at: 0 });
  useEffect(() => {
    if (banner || !uidAt || joinedFor.current === uidAt || list.length === 0) return;
    if (startLatest && uidAt === userIds[index]) {
      joinedFor.current = uidAt;
      const last = list.length - 1;
      startAt.current = { id: list[last].id, ms: 0 };
      if (last !== storyIndex) setStoryIndex(last);
      else if (list[last].mediaType === "image") imageElapsed.current = 0;
      else seekTo(list[last], 0);
      return;
    }
    if (shownAt.current.id !== uidAt) shownAt.current = { id: uidAt, at: Date.now() };
    if (!clock) return;
    joinedFor.current = uidAt;
    // A clock that shows up late must not yank the viewer to another slide mid-watch.
    if (Date.now() - shownAt.current.at > 1500) return;
    const i = list.findIndex((s) => s.id === clock.storyId);
    if (i < 0) return;
    const ms = clockOffset(clock).offsetMs;
    startAt.current = { id: clock.storyId, ms };
    if (i !== storyIndex) {
      setStoryIndex(i);
      return;
    }
    if (list[i].mediaType === "image") imageElapsed.current = Math.min(ms, IMAGE_DWELL_MS - 120);
    else seekTo(list[i], ms);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [banner, uidAt, list, clock, storyIndex]);
  const author =
    creators.find((c) => c.userId === uidAt) ??
    (uidAt === user?.uid ? profile : null);

  const incomingId =
    flip === "prev"
      ? userIds[userIndex - 1]
      : userIds[Math.min(userIds.length - 1, userIndex + 1)];
  const incoming = (groups.get(incomingId) ?? [])[0];

  const go = (dir: 1 | -1) => {
    if (flipping.current) return;
    if (dir === 1) {
      if (storyIndex + 1 < list.length) {
        const next = list[storyIndex + 1];
        if (next) startAt.current = { id: next.id, ms: 0 };
        setStoryIndex((n) => n + 1);
        if (next && uidAt) void startClock(uidAt, next.id, next.mediaType === "image" ? 5500 : 0);
        return;
      }
      if (userIndex + 1 < userIds.length) {
        flipping.current = true;
        setFlip("next");
        const nextId = userIds[userIndex + 1];
        window.setTimeout(() => {
          if (!bannerRef.current && nextId) {
            joinedFor.current = nextId;
            const first = (groups.get(nextId) ?? [])[0];
            if (first) {
              startAt.current = { id: first.id, ms: 0 };
              void startClock(nextId, first.id, first.mediaType === "image" ? IMAGE_DWELL_MS : 0);
            }
          }
          setUserIndex((n) => n + 1);
          setStoryIndex(0);
          setFlip("idle");
          flipping.current = false;
        }, PAGE_TURN_MS);
      } else if (bannerRef.current) {
        setUserIndex(0);
        setStoryIndex(0);
        const firstId = userIds[0];
        const first = (groups.get(firstId) ?? [])[0];
        if (first && firstId) {
          void startClock(firstId, first.id, first.mediaType === "image" ? 5500 : 0);
        }
      } else onClose();
    } else {
      if (storyIndex > 0) {
        const prev = list[storyIndex - 1];
        if (prev) startAt.current = { id: prev.id, ms: 0 };
        setStoryIndex((n) => n - 1);
        if (prev && uidAt) void startClock(uidAt, prev.id, prev.mediaType === "image" ? 5500 : 0);
        return;
      }
      if (userIndex > 0) {
        flipping.current = true;
        setFlip("prev");
        const prevId = userIds[userIndex - 1];
        window.setTimeout(() => {
          if (!bannerRef.current && prevId) {
            joinedFor.current = prevId;
            const first = (groups.get(prevId) ?? [])[0];
            if (first) {
              startAt.current = { id: first.id, ms: 0 };
              void startClock(prevId, first.id, first.mediaType === "image" ? IMAGE_DWELL_MS : 0);
            }
          }
          setUserIndex((n) => n - 1);
          setStoryIndex(0);
          setFlip("idle");
          flipping.current = false;
        }, PAGE_TURN_MS);
      } else if (!bannerRef.current) onClose();
    }
  };

  useEffect(() => {
    if (!current || !user) return;
    if (!current.viewedBy?.includes(user.uid)) {
      void getDataLayer().setDoc(paths.story(current.id), {
        viewedBy: [...(current.viewedBy ?? []), user.uid],
      });
    }
  }, [current, user]);

  useEffect(() => {
    if (banner) setMuted(true);
  }, [banner]);

  useEffect(() => {
    setLiked(false);
    setReplyOpen(false);
    setReply("");
  }, [current?.id]);

  const goRef = useRef(go);
  goRef.current = go;
  const currentRef = useRef(current);
  currentRef.current = current;
  const listRef = useRef(list);
  listRef.current = list;
  const indexRef = useRef(storyIndex);
  indexRef.current = storyIndex;

  // Banner keeps the old dwell. Full screen runs its own clock so a hold can pause it.
  useEffect(() => {
    if (!banner || !current || current.mediaType === "video") return;
    const t = setTimeout(() => goRef.current(1), IMAGE_DWELL_MS);
    return () => clearTimeout(t);
  }, [banner, current?.id, current?.mediaType]);

  useEffect(() => {
    if (banner || !current) return;
    const plan = startAt.current;
    imageElapsed.current =
      current.mediaType === "image" && plan?.id === current.id && plan.ms !== Infinity
        ? Math.min(plan.ms, IMAGE_DWELL_MS - 120)
        : current.mediaType === "image" && plan?.id === current.id
          ? IMAGE_DWELL_MS - 120
          : 0;
    let raf = 0;
    let last = performance.now();
    let fired = false;
    const frame = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      let progress = 0;
      if (current.mediaType === "image") {
        if (!pausedRef.current && !flipping.current) imageElapsed.current += dt;
        progress = imageElapsed.current / IMAGE_DWELL_MS;
        if (!fired && !pausedRef.current && imageElapsed.current >= IMAGE_DWELL_MS) {
          fired = true;
          goRef.current(1);
        }
      } else {
        const v = videoRef.current;
        if (v && Number.isFinite(v.duration) && v.duration > 0) progress = v.currentTime / v.duration;
      }
      const tick = tickRef.current;
      if (tick) tick.style.width = `${Math.max(0, Math.min(100, progress * 100)).toFixed(2)}%`;
      raf = window.requestAnimationFrame(frame);
    };
    raf = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(raf);
  }, [banner, current?.id, current?.mediaType]);

  // Leaving the viewer must never leave a held story paused.
  useEffect(() => {
    return () => {
      const g = gesture.current;
      if (g) window.clearTimeout(g.timer);
    };
  }, []);

  function durationOf(story: Story | undefined) {
    if (!story) return IMAGE_DWELL_MS;
    if (story.mediaType === "image") return IMAGE_DWELL_MS;
    const known = durations.current.get(story.id);
    if (known) return known;
    const v = videoRef.current;
    if (story.id === currentRef.current?.id && v && Number.isFinite(v.duration) && v.duration > 0) return v.duration * 1000;
    return 6000;
  }

  function positionMs() {
    const st = currentRef.current;
    if (!st) return 0;
    if (st.mediaType === "image") return imageElapsed.current;
    return (videoRef.current?.currentTime ?? 0) * 1000;
  }

  function setPaused(on: boolean) {
    pausedRef.current = on;
    setHeld(on);
    const v = videoRef.current;
    if (!v) return;
    if (on) v.pause();
    else void v.play().catch(() => undefined);
  }

  /** Your own reel drives the profile header and the feed card: keep them on the frame you are watching. */
  function reanchor() {
    const st = currentRef.current;
    if (!st || !user || st.userId !== user.uid) return;
    const dur = st.mediaType === "image" ? IMAGE_DWELL_MS : durations.current.get(st.id) ?? 0;
    void startClock(st.userId, st.id, dur, positionMs());
  }

  function seekTo(st: Story, ms: number) {
    if (st.mediaType === "image") {
      imageElapsed.current = Math.max(0, Math.min(ms, IMAGE_DWELL_MS - 120));
      return;
    }
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    const t = Math.max(0, Math.min(ms / 1000, v.duration - 0.08));
    const fast = (v as HTMLVideoElement & { fastSeek?: (time: number) => void }).fastSeek;
    if (typeof fast === "function") fast.call(v, t);
    else v.currentTime = t;
  }

  function skim(g: Gesture, x: number) {
    const s = g.skim;
    const st = currentRef.current;
    if (!s || !st) return;
    const dur = durationOf(st);
    // One full screen width skims one whole slide.
    const t = s.anchorMs + ((x - s.anchorX) / Math.max(1, g.width)) * dur;
    const idx = indexRef.current;
    const reel = listRef.current;
    if (t > dur) {
      const next = reel[idx + 1];
      if (next) {
        startAt.current = { id: next.id, ms: 0 };
        s.anchorX = x;
        s.anchorMs = 0;
        setStoryIndex(idx + 1);
        return;
      }
      seekTo(st, dur - 120);
      return;
    }
    if (t < 0) {
      const prev = reel[idx - 1];
      if (prev) {
        const end = durationOf(prev) - 120;
        startAt.current = { id: prev.id, ms: durations.current.has(prev.id) || prev.mediaType === "image" ? end : Infinity };
        s.anchorX = x;
        s.anchorMs = end;
        setStoryIndex(idx - 1);
        return;
      }
      seekTo(st, 0);
      return;
    }
    seekTo(st, t);
  }

  function onStageDown(e: React.PointerEvent<HTMLDivElement>) {
    if (isControl(e.target)) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (gesture.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
    const g: Gesture = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      left: rect.left,
      width: rect.width,
      timer: 0,
      held: false,
      moved: false,
      skim: null,
    };
    g.timer = window.setTimeout(() => {
      if (gesture.current !== g || g.moved) return;
      g.held = true;
      setPaused(true);
    }, HOLD_MS);
    gesture.current = g;
  }

  function onStageMove(e: React.PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.held) {
      if (Math.hypot(dx, dy) > TAP_SLOP) {
        g.moved = true;
        window.clearTimeout(g.timer);
      }
      return;
    }
    if (!g.skim) {
      if (Math.abs(dx) < SKIM_START || Math.abs(dx) < Math.abs(dy)) return;
      g.skim = { anchorX: e.clientX, anchorMs: positionMs() };
      setSkimming(true);
    }
    skim(g, e.clientX);
  }

  function onStageUp(e: React.PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    window.clearTimeout(g.timer);
    if (g.held) {
      setSkimming(false);
      setPaused(false);
      reanchor();
      return;
    }
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (dy > 70 && dy > Math.abs(dx)) {
      onCollapse?.();
      return;
    }
    if (dx < -50 && Math.abs(dx) > Math.abs(dy)) {
      go(1);
      return;
    }
    if (dx > 50 && Math.abs(dx) > Math.abs(dy)) {
      go(-1);
      return;
    }
    if (!g.moved) go(e.clientX - g.left < g.width / 2 ? -1 : 1);
  }

  function onStageCancel(e: React.PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    window.clearTimeout(g.timer);
    if (g.held) {
      setSkimming(false);
      setPaused(false);
      reanchor();
    }
  }

  async function sendReply() {
    if (!user || !current || !reply.trim()) return;
    const peer = current.userId;
    if (peer === user.uid) {
      setReply("");
      return;
    }
    const tid = threadIdFor(user.uid, peer);
    const layer = getDataLayer();
    const msg = {
      id: uid("m"),
      threadId: tid,
      fromUserId: user.uid,
      text: reply.trim(),
      storyId: current.id,
      createdAt: Date.now(),
    };
    await layer.setDoc(paths.messageItem(user.uid, tid, msg.id), msg);
    await layer.setDoc(paths.messageItem(peer, tid, msg.id), msg);
    await layer.setDoc(paths.thread(user.uid, tid), {
      peerId: peer,
      peerName: author?.displayName,
      peerPhoto: author?.photoURL,
      lastText: msg.text,
      lastAt: msg.createdAt,
      unread: 0,
    });
    await layer.setDoc(paths.thread(peer, tid), {
      peerId: user.uid,
      peerName: profile?.displayName,
      peerPhoto: profile?.photoURL,
      lastText: msg.text,
      lastAt: msg.createdAt,
      unread: 1,
    });
    setReply("");
    await show({
      title: "Sent to inbox",
      message: "Your reply is a whisper in their DMs.",
      variant: "success",
    });
    pop();
    push({ type: "chat", threadId: tid, peerId: peer });
  }

  async function heart() {
    if (!user || !current || liked) return;
    setLiked(true);
    if (current.userId === user.uid) return;
    await getDataLayer().addDoc(paths.notifications(current.userId), {
      type: "story_reaction",
      fromUserId: user.uid,
      fromName: profile?.displayName || "Someone",
      fromPhoto: profile?.photoURL || "/mode-mark.png",
      text: "liked your story",
      storyId: current.id,
      createdAt: Date.now(),
      read: false,
    });
  }

  if (!current) {
    if (banner) {
      return null;
    }
    return (
      <div className="story-watch-shell flex flex-col items-center justify-center text-white">
        <p className="mb-4 text-sm text-white/70">This story has left the issue.</p>
        <button type="button" onClick={onClose} className="rounded-full border border-white/30 px-4 py-2">
          Close
        </button>
      </div>
    );
  }

  if (banner) {
    const bannerNode = (
      <div
        className="story-banner-shell"
        data-story-id={current.id}
        data-presentation="banner"
        onPointerDown={(e) => {
          startX.current = e.clientX;
          startY.current = e.clientY;
        }}
        onPointerUp={(e) => {
          if ((e.target as HTMLElement).closest("button, form, input")) return;
          if (startX.current == null || startY.current == null) return;
          const dx = e.clientX - startX.current;
          const dy = e.clientY - startY.current;
          startX.current = null;
          startY.current = null;
          const absX = Math.abs(dx);
          const absY = Math.abs(dy);
          if (absX > 50 && absX > absY) {
            go(dx < 0 ? 1 : -1);
            return;
          }
          if (absX < 14 && absY < 14) {
            const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
            go(e.clientX - rect.left < rect.width / 2 ? -1 : 1);
            return;
          }
          const scroller = document.querySelector(".mode-face.is-on") || document.querySelector(".mode-scroll");
          const top = scroller instanceof HTMLElement ? scroller.scrollTop : 0;
          const atTop = top <= 8;
          if (atTop && dy > 56) onClose();
          else if (atTop && dy < -56) onExpand?.();
        }}
      >
        <div className="story-banner-ticks" aria-hidden>
          {list.map((s, i) => (
            <span key={s.id}>
              <i style={{ width: i < storyIndex ? "100%" : i === storyIndex ? "70%" : "0%" }} />
            </span>
          ))}
        </div>
        <div className="story-banner-stage">
          <StoryMedia
            story={current}
            muted={false}
            seekMs={seekMs}
            clock={clock}
            onEnded={() => go(1)}
            fit="cover"
          />
        </div>
        <button
          type="button"
          className="story-half is-left"
          aria-label="Previous story"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            go(-1);
          }}
        />
        <button
          type="button"
          className="story-half is-right"
          aria-label="Next story"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            go(1);
          }}
        />
        {replyOpen && (
          <form
            className="story-banner-reply"
            onPointerDown={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void sendReply();
            }}
          >
            <Input
              aria-label="Comment"
              className="border-white/20 bg-black/50 text-white placeholder:text-white/50"
              placeholder="Comment…"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
            />
            <button type="submit" aria-label="Send comment">
              <Send />
            </button>
          </form>
        )}
        <div className="story-banner-chrome">
          <div className="story-banner-copy">
            <strong className="name-with-mark">
              <span className="name-with-mark-text">{author?.displayName || "House"}</span>
              <VerifiedMark badge={entitledBadge(author)} />
            </strong>
            <em>Story playing · tap to expand</em>
          </div>
          <button
            type="button"
            aria-label="Like story"
            aria-pressed={liked}
            className={liked ? "is-on" : undefined}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              void heart();
            }}
          >
            <Heart fill={liked ? "currentColor" : "none"} />
          </button>
          <button
            type="button"
            aria-label="Comment"
            aria-pressed={replyOpen}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setReplyOpen((v) => !v);
            }}
          >
            <MessageCircle />
          </button>
          <button
            type="button"
            aria-label="Expand story"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onExpand?.();
            }}
          >
            <Maximize2 />
          </button>
          <button
            type="button"
            aria-label="Close banner"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          >
            <X />
          </button>
        </div>
        <button type="button" className="sr-only" onClick={onExpand}>
          Expand story
        </button>
        <button type="button" className="sr-only" onClick={onClose}>
          Close banner
        </button>
      </div>
    );
    if (bannerSlot) return createPortal(bannerNode, bannerSlot);
    return <div className="story-banner-pin story-banner-fallback">{bannerNode}</div>;
  }

  return (
    <div
      className="story-watch-shell"
      data-story-id={current.id}
      data-presentation="full"
      data-story-held={held ? "1" : "0"}
      data-story-skim={skimming ? "1" : "0"}
      data-story-index={storyIndex}
      data-story-user={uidAt}
    >
      <div
        className={`magazine-stage story-gesture-stage relative h-full w-full ${
          flip === "next" ? "flip-next" : flip === "prev" ? "flip-prev" : ""
        }`}
        onPointerDown={onStageDown}
        onPointerMove={onStageMove}
        onPointerUp={onStageUp}
        onPointerCancel={onStageCancel}
        onContextMenu={(e) => e.preventDefault()}
      >
        {incoming && flip !== "idle" && (
          <div className="magazine-under overflow-hidden bg-black">
            <StoryMedia story={incoming} muted />
          </div>
        )}
        <div className="magazine-page relative h-full w-full overflow-hidden bg-black">
          <ViewerMedia
            story={current}
            muted={muted}
            startFor={(id) => (startAt.current?.id === id ? startAt.current.ms : 0)}
            clock={clock}
            videoRef={videoRef}
            isPaused={() => pausedRef.current}
            onDuration={(id, ms) => durations.current.set(id, ms)}
            onEnded={() => {
              if (!pausedRef.current) go(1);
            }}
          />
          <div className="page-veil" />
          <div className="page-chroma" />
          <div className="page-ink" />
          <div className="page-curl" />
          <div className="page-spine" />
          <div className="page-corner" />
          <div className="look-scrim" />
          <div className="look-ticks">
            {list.map((s, i) => (
              <span key={s.id} className="look-tick">
                <i
                  ref={i === storyIndex ? (node) => void (tickRef.current = node) : undefined}
                  style={i === storyIndex ? undefined : { width: i < storyIndex ? "100%" : "0%" }}
                />
              </span>
            ))}
          </div>
          <div className="look-top-tools">
            {current.mediaType === "video" && (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? "Unmute" : "Mute"}
              >
                {muted ? <VolumeX /> : <Volume2 />}
              </button>
            )}
            <button
              type="button"
              aria-label="Banner mode"
              onClick={(e) => {
                e.stopPropagation();
                onCollapse?.();
              }}
            >
              <ChevronDown strokeWidth={1.6} />
            </button>
            <button type="button" className="look-exit" onClick={onClose}>
              <X strokeWidth={1.6} /> Exit
            </button>
          </div>
          {/* Taps are read by the stage (so hold and skim work); these stay for keyboard and screen readers. */}
          <button
            type="button"
            className="story-half is-left"
            aria-label="Previous story"
            onClick={(e) => {
              if (e.detail === 0) go(-1);
            }}
          />
          <button
            type="button"
            className="story-half is-right"
            aria-label="Next story"
            onClick={(e) => {
              if (e.detail === 0) go(1);
            }}
          />
          {skimming ? <div className="story-skim-hint" aria-hidden>Skimming</div> : null}
          <div className="look-dock">
            <div className="look-actions">
              <button
                type="button"
                aria-label="Like story"
                aria-pressed={liked}
                className={liked ? "is-on" : undefined}
                onClick={() => void heart()}
              >
                <Heart fill={liked ? "currentColor" : "none"} />
                Like
              </button>
              <button
                type="button"
                aria-label="Comment"
                aria-pressed={replyOpen}
                onClick={() => setReplyOpen((v) => !v)}
              >
                <MessageCircle />
                Comment
              </button>
            </div>
            {replyOpen && (
              <form
                className="look-reply"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendReply();
                }}
              >
                <Input
                  className="border-white/20 bg-white/10 text-white placeholder:text-white/50"
                  placeholder="Reply…"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                />
                <button type="submit" aria-label="Send reply">
                  <Send />
                </button>
                <button type="button" aria-label="Heart" onClick={() => void heart()}>
                  <Heart />
                </button>
              </form>
            )}
            <div className="look-caption">
              <span className="look-kicker">LOOK</span>
              <span className="look-num">
                {storyLook(current.id, storyIndex, author?.displayName || "Look").num}
              </span>
              <button type="button" className="look-titles" onClick={() => setReplyOpen((v) => !v)}>
                <strong>{storyLook(current.id, storyIndex, author?.displayName || "Look").title}</strong>
                <em>{storyLook(current.id, storyIndex, author?.displayName || "Look").dek}</em>
              </button>
              <button
                type="button"
                className={saved ? "look-save is-on" : "look-save"}
                aria-label="Save look"
                onClick={() => setSaved((v) => !v)}
              >
                <Bookmark fill={saved ? "currentColor" : "none"} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
