"use client";

import { useEffect, useRef } from "react";
import { FashionImg } from "@/components/FashionImg";
import { useResolvedSrc } from "@/hooks/use-resolved-src";
import { useStoryClock } from "@/hooks/use-story-clock";
import { advanceClock, clockOffset, reportClockDuration } from "@/lib/story-sync";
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
  /** Compact card and profile header stay silent. Fullscreen and banner pass false. */
  muted?: boolean;
  theater?: boolean;
}) {
  const { clock, current, live } = useStoryClock(userId);
  const src = useResolvedSrc(current?.mediaType === "video" ? current.mediaUrl : null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLSpanElement>(null);
  const solo = live.length < 2;

  useEffect(() => {
    const node = videoRef.current;
    const canvas = canvasRef.current;
    const frame = frameRef.current;
    if (!node || !src || !current || current.mediaType !== "video" || !clock) return;
    let raf = 0;

    const paint = () => {
      if (canvas && node.readyState >= 2 && node.videoWidth > 2) {
        const w = Math.max(1, canvas.clientWidth || frame?.clientWidth || 0);
        const h = Math.max(1, canvas.clientHeight || frame?.clientHeight || 0);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const scale = Math.max(w / node.videoWidth, h / node.videoHeight);
          const dw = node.videoWidth * scale;
          const dh = node.videoHeight * scale;
          ctx.drawImage(node, (w - dw) / 2, (h - dh) / 2, dw, dh);
        }
      }
      raf = window.requestAnimationFrame(paint);
    };

    const apply = () => {
      const dur = (node.duration || 0) * 1000;
      if (dur > 400 && clock.storyId === current.id) void reportClockDuration(clock, dur);
      const reported = clock.durationMs > 200 ? clock.durationMs : dur;
      const elapsed = Math.max(0, Date.now() - clock.epoch);
      if (!solo && reported > 200 && elapsed >= reported) {
        void advanceClock(clock.userId, live, clock);
        return;
      }
      const { offsetMs: ms } = clockOffset({
        ...clock,
        durationMs: reported,
      });
      const sec = ms / 1000;
      if (Number.isFinite(node.duration) && node.duration > 0) {
        const target = Math.min(Math.max(0, sec), Math.max(0, node.duration - 0.05));
        if (Math.abs(node.currentTime - target) > 0.28) node.currentTime = target;
      }
      node.loop = solo;
      node.muted = muted;
      node.defaultMuted = muted;
      node.volume = muted ? 0 : 1;
      void node.play().catch(() => undefined);
    };

    let resume = 0;
    const onPause = () => {
      if (frame) frame.dataset.storyPlaying = "0";
      if (!muted || node.ended) return;
      window.clearTimeout(resume);
      resume = window.setTimeout(() => {
        if (node.ended) return;
        void node.play().catch(() => undefined);
      }, 40);
    };
    const onPlaying = () => {
      if (frame) frame.dataset.storyPlaying = "1";
    };
    const onEnded = () => {
      window.clearTimeout(resume);
      if (solo) {
        node.currentTime = 0;
        void node.play().catch(() => undefined);
        return;
      }
      void advanceClock(clock.userId, live, clock);
    };

    apply();
    node.addEventListener("loadedmetadata", apply);
    node.addEventListener("pause", onPause);
    node.addEventListener("playing", onPlaying);
    node.addEventListener("ended", onEnded);
    const drift = window.setInterval(apply, 700);
    const eyes = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) apply();
    });
    if (frame) eyes.observe(frame);
    raf = window.requestAnimationFrame(paint);
    return () => {
      node.removeEventListener("loadedmetadata", apply);
      node.removeEventListener("pause", onPause);
      node.removeEventListener("playing", onPlaying);
      node.removeEventListener("ended", onEnded);
      window.clearTimeout(resume);
      window.clearInterval(drift);
      eyes.disconnect();
      window.cancelAnimationFrame(raf);
    };
  }, [clock, current?.id, current?.mediaUrl, live, muted, solo, src]);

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
      <span
        key={current.id}
        ref={frameRef}
        className={cn("story-sync-frame", className)}
        data-story-sync={userId}
        data-story-id={current.id}
        data-story-url={current.mediaUrl}
        data-story-type="video"
        data-story-muted={muted ? "yes" : "no"}
        data-story-loop={solo ? "clip" : "playlist"}
        data-story-expires={String(current.expiresAt)}
        data-story-playing="1"
        data-profile-header-video={theater ? "1" : undefined}
      >
        <video
          ref={videoRef}
          className="story-sync-source"
          src={src || undefined}
          muted={muted}
          loop={solo}
          playsInline
          autoPlay
          preload="auto"
        />
        <canvas ref={canvasRef} className="story-sync-canvas" />
      </span>
    );
  }

  return (
    <span
      className={cn("story-sync-frame", className)}
      data-story-sync={userId}
      data-story-id={current.id}
      data-story-url={current.mediaUrl}
      data-story-type="image"
      data-story-muted="yes"
      data-story-loop={solo ? "clip" : "playlist"}
      data-story-expires={String(current.expiresAt)}
      data-story-playing="1"
    >
      <FashionImg src={current.mediaUrl} alt="" className="h-full w-full object-cover" />
    </span>
  );
}
