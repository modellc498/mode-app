"use client";

import { useEffect, useState } from "react";
import { getDataLayer } from "@/lib/data-layer";
import type { Constraint } from "@/lib/data-types";

export function useLiveCollection<T>(
  collectionPath: string | null,
  constraints: Constraint[] = [],
) {
  const [docs, setDocs] = useState<(T & { id: string })[]>([]);
  const [ready, setReady] = useState(false);
  const key = JSON.stringify(constraints);

  useEffect(() => {
    if (!collectionPath) {
      setDocs([]);
      setReady(true);
      return;
    }
    setReady(false);
    const layer = getDataLayer();
    const unsub = layer.subscribeCollection(
      collectionPath,
      (list) => {
        setDocs(list as unknown as (T & { id: string })[]);
        setReady(true);
      },
      constraints,
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionPath, key]);

  return { docs, ready };
}

export function useLiveDoc<T>(docPath: string | null) {
  const [doc, setDoc] = useState<(T & { id: string }) | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!docPath) {
      setDoc(null);
      setReady(true);
      return;
    }
    const layer = getDataLayer();
    const unsub = layer.subscribeDoc(docPath, (d) => {
      setDoc(d as (T & { id: string }) | null);
      setReady(true);
    });
    return unsub;
  }, [docPath]);
  return { doc, ready };
}
