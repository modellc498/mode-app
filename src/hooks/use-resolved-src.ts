"use client";

import { useEffect, useState } from "react";
import { isMediaRef, resolveMediaUrl } from "@/lib/media-store";

export function useResolvedSrc(url: string | null | undefined): string {
  const [src, setSrc] = useState(() => (url && !isMediaRef(url) ? url : ""));

  useEffect(() => {
    if (!url) {
      setSrc("");
      return;
    }
    if (!isMediaRef(url)) {
      setSrc(url);
      return;
    }
    let gone = false;
    setSrc("");
    void resolveMediaUrl(url).then((next) => {
      if (!gone) setSrc(next);
    });
    return () => {
      gone = true;
    };
  }, [url]);

  return src;
}
