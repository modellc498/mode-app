"use client";

import { useState } from "react";
import { useResolvedSrc } from "@/hooks/use-resolved-src";
import { isMediaRef } from "@/lib/media-store";
import { cn } from "@/lib/utils";

const FALLBACK = "/looks/avery.jpg";
const TRANSPARENT = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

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
  // On-device photos (`mode-media:` refs in IndexedDB) resolve to blob URLs.
  const resolved = useResolvedSrc(src);
  const pending = isMediaRef(src) && !resolved;
  const url = !src || failed ? FALLBACK : pending ? TRANSPARENT : resolved || src;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt}
      className={cn("bg-black object-cover", className)}
      onError={() => setFailed(true)}
    />
  );
}
