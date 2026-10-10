"use client";

import { useEffect } from "react";
import { clearLiveCurl } from "@/lib/page-curl";

/**
 * Build 31: the page turn (src/lib/page-curl.ts) turns the live outgoing page in 3D and needs no clone layer.
 * This only makes sure a turn in flight is cleaned up if the app shell unmounts.
 */
export function PaperTurn() {
  useEffect(() => () => clearLiveCurl(), []);
  return null;
}
