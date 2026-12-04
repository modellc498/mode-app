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
  const frameRef = useRef<HTMLSpanElement>(null);
  const solo = live.length < 2;

  useEffect(() => {
    const node = videoRef.current;
    const frame = frameRef.current;
    if (!node || !src || !current || current.mediaType !== "video" || !clock) return;
    node.playsInline = true;
    node.setAttribute("playsinline", "true");
    node.setAttribute("webkit-playsinline", "true");
    const apply = () => {
      const dur = (node.duration || 0) * 1000;
      if (dur > 400 && clock.storyId === current.id) void reportClockDuration(clock, dur);
      const reported = clock.durationMs > 200 ? clock.durationMs : dur;
      const elapsed = Math.max(0, Date.now() - clock.epoch);
      // Several clips: hand over to the next one. If the clock cannot move (offline, rules), keep
      // looping this clip instead of freezing on its last frame.
      if (!solo && reported > 200 && elapsed >= reported) void advanceClock(clock.userId, live, clock);
      const { offsetMs: ms } = clockOffset({
        ...clock,
        durationMs: reported,
      });
      const sec = ms / 1000;
      if (Number.isFinite(node.duration) && node.duration > 0) {
        const target = Math.min(Math.max(0, sec), Math.max(0, node.duration - 0.05));
        const drift = Math.abs(node.currentTime - target);
        // Avoid frequent seeks, which freeze the first frame in WKWebView.
        if (drift > 0.55) node.currentTime = target;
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
      if (!solo) void advanceClock(clock.userId, live, clock);
      node.currentTime = 0;
      void node.play().catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") apply();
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
    const panel = (frame ?? node).closest(".mode-face, [data-panel]");
    const mo = panel
      ? new MutationObserver(() => {
          if (panel.classList.contains("is-on")) apply();
        })
      : null;
    if (panel) mo?.observe(panel, { attributes: true, attributeFilter: ["class", "inert"] });
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
      mo?.disconnect();
      node.removeEventListener("loadedmetadata", apply);
      node.removeEventListener("pause", onPause);
      node.removeEventListener("playing", onPlaying);
      node.removeEventListener("ended", onEnded);
      window.clearTimeout(resume);
      window.clearInterval(drift);
      eyes.disconnect();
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
          className="story-sync-video"
          src={src || undefined}
          muted={muted}
          loop={solo}
          playsInline
          autoPlay
          preload="auto"
          disablePictureInPicture
          disableRemotePlayback
        />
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
