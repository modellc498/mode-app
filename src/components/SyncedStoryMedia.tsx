"use client";

import { useEffect, useRef } from "react";
import { FashionImg } from "@/components/FashionImg";
import { useStoryClock } from "@/hooks/use-story-clock";
import { clockOffset, reportClockDuration } from "@/lib/story-sync";
import { cn } from "@/lib/utils";

export function SyncedStoryMedia({
  userId,
  className,
  fallback,
  muted = true,
  theater = false,
}: {
  userId: string;
  className?: string;
  fallback?: string | null;
  muted?: boolean;
  theater?: boolean;
}) {
  const { clock, current } = useStoryClock(userId);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const node = videoRef.current;
    if (!node || !current || current.mediaType !== "video" || !clock) return;

    const apply = () => {
      const dur = (node.duration || 0) * 1000;
      if (dur > 400) void reportClockDuration(clock, dur);
      const { offsetMs: ms } = clockOffset({
        ...clock,
        durationMs: clock.durationMs > 200 ? clock.durationMs : dur,
      });
      const sec = ms / 1000;
      if (Number.isFinite(node.duration) && node.duration > 0) {
        const target = Math.min(Math.max(0, sec), Math.max(0, node.duration - 0.05));
        if (Math.abs(node.currentTime - target) > 0.28) {
          node.currentTime = target;
        }
      }
      node.muted = muted;
      void node.play().catch(() => undefined);
    };

    apply();
    node.addEventListener("loadedmetadata", apply);
    const drift = window.setInterval(apply, 900);
    return () => {
      node.removeEventListener("loadedmetadata", apply);
      window.clearInterval(drift);
    };
  }, [clock, current?.id, current?.mediaUrl, muted]);

  if (!current) {
    if (!fallback) return null;
    return (
      <FashionImg
        src={fallback}
        alt=""
        className={cn("h-full w-full object-cover", className)}
      />
    );
  }

  if (current.mediaType === "video") {
    return (
      <video
        ref={videoRef}
        key={current.id}
        src={current.mediaUrl}
        className={cn("h-full w-full object-cover", className)}
        muted={muted}
        playsInline
        preload="auto"
        data-story-sync={userId}
        data-story-id={current.id}
        data-profile-header-video={theater ? "1" : undefined}
      />
    );
  }

  return (
    <FashionImg
      src={current.mediaUrl}
      alt=""
      className={cn("h-full w-full object-cover", className)}
    />
  );
}
