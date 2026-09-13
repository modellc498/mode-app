"use client";

import { Heart, Minimize2, Send, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "@/components/Avatar";
import { FashionImg } from "@/components/FashionImg";
import { Input } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { useStoryClock } from "@/hooks/use-story-clock";
import { getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import { clockOffset, reportClockDuration, startClock } from "@/lib/story-sync";
import { threadIdFor, uid } from "@/lib/utils";
import type { Story, UserProfile } from "@/lib/types";

const PAGE_TURN_MS = 620;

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
  useEffect(() => {
    const node = ref.current;
    if (!node || story.mediaType !== "video") return;
    const apply = () => {
      if (clock) void reportClockDuration(clock, (node.duration || 0) * 1000);
      if (seekMs != null && node.duration > 0) {
        const t = Math.min(seekMs / 1000, Math.max(0, node.duration - 0.05));
        if (Math.abs(node.currentTime - t) > 0.25) node.currentTime = t;
      }
      void node.play().catch(() => undefined);
    };
    apply();
    node.addEventListener("loadedmetadata", apply);
    return () => node.removeEventListener("loadedmetadata", apply);
  }, [story.id, seekMs, clock, story.mediaType]);

  if (story.mediaType === "video") {
    return (
      <video
        ref={ref}
        key={story.id}
        src={story.mediaUrl}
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
      src={story.mediaUrl}
      alt=""
      className={fit === "contain" ? "h-full w-full object-contain" : "h-full w-full"}
    />
  );
}

export function StoryViewer({
  userIds,
  index,
  onClose,
  presentation = "full",
  onCollapse,
  onExpand,
}: {
  userIds: string[];
  index: number;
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
  const [muted, setMuted] = useState(true);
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
  const list = groups.get(uidAt) ?? [];
  const current = list[storyIndex];
  const seekMs = clock && current && clock.storyId === current.id
    ? clockOffset(clock).offsetMs
    : 0;

  useEffect(() => {
    if (!clock) return;
    const i = list.findIndex((s) => s.id === clock.storyId);
    if (i >= 0 && i !== storyIndex) setStoryIndex(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock?.storyId, uidAt]);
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
        setStoryIndex((n) => n + 1);
        if (next && uidAt) void startClock(uidAt, next.id, next.mediaType === "image" ? 5500 : 0);
        return;
      }
      if (userIndex + 1 < userIds.length) {
        flipping.current = true;
        setFlip("next");
        window.setTimeout(() => {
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
        setStoryIndex((n) => n - 1);
        if (prev && uidAt) void startClock(uidAt, prev.id, prev.mediaType === "image" ? 5500 : 0);
        return;
      }
      if (userIndex > 0) {
        flipping.current = true;
        setFlip("prev");
        window.setTimeout(() => {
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
    if (!current || current.mediaType === "video") return;
    const t = setTimeout(() => go(1), 4200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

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
    if (!user || !current || current.userId === user.uid) return;
    await getDataLayer().addDoc(paths.notifications(current.userId), {
      type: "story_reaction",
      fromUserId: user.uid,
      fromName: profile?.displayName || "Someone",
      fromPhoto: profile?.photoURL || "/mode-mark.png",
      text: "reacted ♥ to your story",
      storyId: current.id,
      createdAt: Date.now(),
      read: false,
    });
    await show({
      title: "Heart sent",
      message: "They’ll see it in notifications — not as a public like.",
      variant: "success",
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
        onPointerDown={(e) => {
          startX.current = e.clientX;
          startY.current = e.clientY;
        }}
        onPointerUp={(e) => {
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
            onExpand?.();
            return;
          }
          const scroller = document.querySelector(".mode-scroll");
          const top = scroller instanceof HTMLElement ? scroller.scrollTop : 0;
          const atTop = top <= 8;
          if (atTop && dy > 56) onClose();
          else if (atTop && dy < -56) onExpand?.();
        }}
      >
        <div className="story-banner-stage">
          <StoryMedia
            story={current}
            muted
            seekMs={seekMs}
            clock={clock}
            onEnded={() => go(1)}
            fit="cover"
          />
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
    <div className="story-watch-shell">
      <div
        className={`magazine-stage relative h-full w-full ${
          flip === "next" ? "flip-next" : flip === "prev" ? "flip-prev" : ""
        }`}
        onPointerDown={(e) => {
          startX.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (startX.current == null) return;
          const dx = e.clientX - startX.current;
          startX.current = null;
          if (dx < -50) go(1);
          else if (dx > 50) go(-1);
        }}
      >
        {incoming && flip !== "idle" && (
          <div className="magazine-under overflow-hidden bg-black">
            <StoryMedia story={incoming} muted />
          </div>
        )}
        <div className="magazine-page relative h-full w-full overflow-hidden bg-black">
          <StoryMedia
            story={current}
            muted={muted}
            seekMs={seekMs}
            clock={clock}
            onEnded={() => go(1)}
          />
          <div className="page-veil" />
          <div className="page-chroma" />
          <div className="page-ink" />
          <div className="page-curl" />
          <div className="page-spine" />
          <div className="page-corner" />
          <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 to-transparent" />
          <div className="absolute left-0 right-0 top-0 flex gap-1 px-3 pt-3">
            {list.map((s, i) => (
              <span
                key={s.id}
                className="h-[2px] flex-1 overflow-hidden rounded-full bg-white/30"
              >
                <span
                  className="block h-full bg-white"
                  style={{ width: i < storyIndex ? "100%" : i === storyIndex ? "70%" : "0%" }}
                />
              </span>
            ))}
          </div>
          <div className="absolute left-3 right-3 top-7 flex items-center gap-2 text-white">
            <Avatar src={author?.photoURL} name={author?.displayName || ""} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{author?.displayName}</p>
              <p className="text-[10px] uppercase tracking-[0.16em] text-white/50">
                Watch mode
              </p>
            </div>
            {current.mediaType === "video" && (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="rounded-full p-1"
                aria-label={muted ? "Unmute" : "Mute"}
              >
                {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCollapse?.();
              }}
              aria-label="Banner mode"
              className="relative z-20 rounded-full p-2"
            >
              <Minimize2 className="h-5 w-5" />
            </button>
            <button type="button" onClick={onClose} aria-label="Close">
              <X />
            </button>
          </div>
          <button
            type="button"
            className="absolute inset-y-24 left-0 w-1/3"
            onClick={() => go(-1)}
            aria-label="Previous"
          />
          <button
            type="button"
            className="absolute inset-y-24 right-0 w-1/3"
            onClick={() => go(1)}
            aria-label="Next"
          />
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/80 to-transparent p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
            <Input
              className="border-white/20 bg-white/10 text-white placeholder:text-white/50"
              placeholder="Reply…"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void sendReply()}
            />
            <button type="button" onClick={() => void sendReply()} className="text-white" aria-label="Send reply">
              <Send className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => void heart()} className="text-white" aria-label="Heart">
              <Heart className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
