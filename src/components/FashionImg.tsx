"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

const FALLBACK = "/looks/avery.jpg";

export function FashionImg({
  src,
  alt = "",
  className,
}: {
  src?: string | null;
  alt?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = !src || failed ? FALLBACK : src;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt}
      className={cn("bg-[var(--bg-elevated)] object-cover", className)}
      onError={() => setFailed(true)}
    />
  );
}
