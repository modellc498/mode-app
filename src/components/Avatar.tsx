"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** Old app-icon art is never shown in the app; treat it as "no photo" so the gold initial shows. */
function realPhoto(src?: string | null) {
  return src && !/\/(mode-logo|mode-mark|mode-logo-color|logo|icon|apple-touch-icon)[\w-]*\.png/.test(src) ? src : null;
}

export function ProfileHalo({
  src,
  name,
  live = false,
  size = 88,
  className,
}: {
  src?: string | null;
  name: string;
  live?: boolean;
  size?: number;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      className={cn(
        "profile-halo",
        live ? "is-live" : "is-idle",
        size < 40 && "is-compact",
        className,
      )}
      style={{ width: size, height: size, boxSizing: "border-box" }}
    >
      <span className="profile-halo-ring" aria-hidden />
      <span className="profile-halo-spin" aria-hidden />
      {realPhoto(src) && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={realPhoto(src) ?? undefined}
          alt={name}
          className="profile-halo-photo"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="profile-halo-photo profile-halo-fallback">
          <i className="profile-halo-marble" aria-hidden />
          <em>{initials.slice(0, 1) || "M"}</em>
        </span>
      )}
      <span className="profile-halo-sheen" aria-hidden />
    </span>
  );
}

export function Avatar({
  src,
  name,
  size = 40,
  ring = false,
  unread = false,
  className,
}: {
  src?: string | null;
  name: string;
  size?: number;
  ring?: boolean;
  unread?: boolean;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      className={cn("relative inline-flex shrink-0 rounded-full", className)}
      style={{ width: size, height: size }}
    >
      {unread && (
        <span className="glow-ring is-live absolute -inset-1 rounded-full" />
      )}
      {ring && !unread && (
        <span className="glow-ring absolute -inset-[2px] rounded-full" />
      )}
      {realPhoto(src) && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={realPhoto(src) ?? undefined}
          alt={name}
          className="relative h-full w-full rounded-full object-cover"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="relative flex h-full w-full items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[10px] tracking-widest">
          {initials}
        </span>
      )}
    </span>
  );
}

export function EmptyState({
  title,
  body,
}: {
  title: string;
  body: string;
}) {
  return (
    <div className="flex flex-col items-center px-8 py-16 text-center">
      <div className="h-px w-12 bg-gradient-to-r from-[var(--accent-blue)] to-[var(--accent-magenta)]" />
      <h3 className="mt-5 text-lg tracking-tight">{title}</h3>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-[var(--text-muted)]">
        {body}
      </p>
    </div>
  );
}

export function MagSpinner() {
  return (
    <div className="flex h-40 items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--line)] border-t-[var(--accent-gold)]" />
    </div>
  );
}
