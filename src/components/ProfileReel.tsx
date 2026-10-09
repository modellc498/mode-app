"use client";

import { useEffect, useRef } from "react";
import { FashionImg } from "@/components/FashionImg";
import { SyncedStoryMedia } from "@/components/SyncedStoryMedia";
import { useResolvedSrc } from "@/hooks/use-resolved-src";
import { useStoryClock } from "@/hooks/use-story-clock";
import { isMediaRef } from "@/lib/media-store";
import type { UserProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

export type HeaderSource = NonNullable<UserProfile["headerSource"]>;

export type HeaderReel =
  | { kind: "story" }
  | { kind: "header"; url: string; type: "video" | "image"; anchor: number }
  | { kind: "none" };

/** The one permanent header a house has: the picked header, else a seeded/legacy header clip. */
export function permanentHeader(person: Partial<UserProfile> | null | undefined) {
  if (!person) return null;
  if (person.headerVideoUrl) {
    return {
      url: person.headerVideoUrl,
      type: person.headerVideoType === "image" ? ("image" as const) : ("video" as const),
      anchor: person.headerVideoAt ?? 0,
    };
  }
  // Seeded/legacy header clips are static files. A "mode-media:" header was a story copy that the
  // 24h sweep deletes, so it is not a permanent header.
  const legacy = person.headerMediaUrl;
  if (legacy && person.headerMediaType === "video" && !isMediaRef(legacy)) {
    return { url: legacy, type: "video" as const, anchor: 0 };
  }
  return null;
}

/**
 * What the profile header and the feed "Your story" card both show. They call this with the same
 * profile, so they always pick the same media; stories ride the shared story clock and the header
 * loop rides wall time, so both copies sit on the same frame.
 */
export function resolveHeaderReel(person: Partial<UserProfile> | null | undefined, hasLiveStory: boolean): HeaderReel {
  const source: HeaderSource = person?.headerSource ?? "both";
  const header = permanentHeader(person);
  if (source === "header") return header ? { kind: "header", ...header } : hasLiveStory ? { kind: "story" } : { kind: "none" };
  if (hasLiveStory) return { kind: "story" };
  if (source === "story") return { kind: "none" };
  return header ? { kind: "header", ...header } : { kind: "none" };
}

/** A muted, looping header clip locked to wall time: (now - anchor) mod duration. */
export function HeaderLoop({
  url,
  type,
  anchor,
  className,
  theater,
}: {
  url: string;
  type: "video" | "image";
  anchor: number;
  className?: string;
  theater?: boolean;
}) {
  const src = useResolvedSrc(url);
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || !src || type !== "video") return;
    const sync = () => {
      node.muted = true;
      node.defaultMuted = true;
      node.volume = 0;
      node.loop = true;
      const d = node.duration;
      if (Number.isFinite(d) && d > 0.3) {
        const target = ((((Date.now() - anchor) / 1000) % d) + d) % d;
        const drift = Math.abs(node.currentTime - target);
        // Ignore the wrap-around seam; only correct real drift.
        if (drift > 0.3 && drift < d - 0.3) node.currentTime = target;
      }
      if (node.paused) void node.play().catch(() => undefined);
    };
    let resume = 0;
    const onPause = () => {
      window.clearTimeout(resume);
      resume = window.setTimeout(sync, 60);
    };
    const onEnded = () => {
      node.currentTime = 0;
      void node.play().catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    sync();
    node.addEventListener("loadedmetadata", sync);
    node.addEventListener("pause", onPause);
    node.addEventListener("ended", onEnded);
    document.addEventListener("visibilitychange", onVisible);
    const drift = window.setInterval(sync, 1000);
    return () => {
      window.clearTimeout(resume);
      window.clearInterval(drift);
      node.removeEventListener("loadedmetadata", sync);
      node.removeEventListener("pause", onPause);
      node.removeEventListener("ended", onEnded);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [src, type, anchor]);

  return (
    <span
      className={cn("profile-reel-frame", className)}
      data-header-reel="header"
      data-header-url={url}
      data-header-type={type}
      data-profile-header-video={theater && type === "video" ? "1" : undefined}
    >
      {type === "video" ? (
        <video
          ref={ref}
          className="profile-reel-video"
          src={src || undefined}
          muted
          loop
          playsInline
          autoPlay
          preload="auto"
          disablePictureInPicture
          disableRemotePlayback
        />
      ) : (
        <FashionImg src={src || url} alt="" className="h-full w-full object-cover" />
      )}
    </span>
  );
}

/** Profile header / Your Story card media. */
export function ProfileReel({
  userId,
  person,
  className,
  theater,
  fallback,
}: {
  userId: string;
  person: Partial<UserProfile> | null | undefined;
  className?: string;
  theater?: boolean;
  /** Still shown when there is neither a live story nor a header. */
  fallback?: string | null;
}) {
  const { live } = useStoryClock(userId);
  const reel = resolveHeaderReel(person, live.length > 0);
  if (reel.kind === "story") {
    // Build 30: the profile header and the feed "Your story" card loop the NEWEST live story (muted, locked to
    // wall time from its upload, so both copies show the same frame) until it expires after 24 h. Build 29 rode
    // the shared playlist clock instead, so a just-posted clip was often hidden behind older (seeded) stories.
    const newest = live[live.length - 1];
    if (newest) {
      return (
        <span className="contents" data-story-id={newest.id} data-story-latest="1">
          <HeaderLoop url={newest.mediaUrl} type={newest.mediaType} anchor={newest.createdAt} className={className} theater={theater} />
        </span>
      );
    }
    return <SyncedStoryMedia userId={userId} theater={theater} className={className} />;
  }
  if (reel.kind === "header") {
    return <HeaderLoop url={reel.url} type={reel.type} anchor={reel.anchor} className={className} theater={theater} />;
  }
  if (!fallback) return null;
  return <FashionImg src={fallback} alt="" className={cn("h-full w-full object-cover", className)} />;
}
