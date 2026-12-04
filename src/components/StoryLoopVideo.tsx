"use client";

import { useEffect, useRef } from "react";
import { useResolvedSrc } from "@/hooks/use-resolved-src";
import { attachLoopingVideo } from "@/lib/loop-video";
import { cn } from "@/lib/utils";

/** Muted, looping story/header preview. Restarts on end and after tab or visibility changes. */
export function StoryLoopVideo({
  url,
  className,
}: {
  url: string;
  className?: string;
}) {
  const src = useResolvedSrc(url);
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || !src) return;
    const handle = attachLoopingVideo(node);
    return () => handle.disconnect();
  }, [src]);

  return (
    <video
      ref={ref}
      className={cn("story-loop-video", className)}
      src={src || undefined}
      muted
      loop
      playsInline
      autoPlay
      preload="auto"
      disablePictureInPicture
      disableRemotePlayback
      data-story-loop="continuous"
    />
  );
}
