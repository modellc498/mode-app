"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import type { UserProfile } from "@/lib/types";
import { useAuth } from "./auth-context";

export type TabId = "feed" | "explore" | "create" | "inbox" | "profile";

export type Overlay =
  | { type: "story"; userIds: string[]; index: number }
  | { type: "user"; userId: string }
  | { type: "followers"; userId: string; mode: "followers" | "following" }
  | { type: "outfit"; itemId: string }
  | { type: "earnings" }
  | { type: "settings" }
  | { type: "chat"; threadId: string; peerId: string }
      | { type: "create"; view: "hub" | "post" | "story" | "digitize" | "atelier" }
  | { type: "shop"; postId: string }
  | { type: "comments"; postId: string }
  | { type: "dna"; itemId: string }
  | { type: "aura"; postId: string }
  | { type: "alchemy"; postId: string }
  | { type: "atelier"; boardId?: string };

type AppCtx = {
  tab: TabId;
  setTab: (t: TabId) => void;
  overlays: Overlay[];
  push: (o: Overlay) => void;
  pop: () => void;
  replace: (o: Overlay) => void;
  profile: UserProfile | null;
  profileReady: boolean;
};

const AppContext = createContext<AppCtx | null>(null);

export function AppNavProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [tab, setTabState] = useState<TabId>("feed");
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileReady, setProfileReady] = useState(false);

  useEffect(() => {
    if (!user) {
      setProfile(null);
      setProfileReady(true);
      setOverlays([]);
      return;
    }
    setProfileReady(false);
    const layer = getDataLayer();
    return layer.subscribeDoc(paths.profile(user.uid), (doc) => {
      setProfile(doc as unknown as UserProfile | null);
      setProfileReady(true);
    });
  }, [user]);

  const setTab = useCallback((t: TabId) => {
    if (t === "create") {
      setOverlays((o) => {
        if (o.some((x) => x.type === "create")) return o;
        return [...o, { type: "create", view: "hub" }];
      });
      return;
    }
    setTabState(t);
  }, []);

  const push = useCallback((o: Overlay) => {
    setOverlays((s) => [...s, o]);
  }, []);

  const pop = useCallback(() => {
    setOverlays((s) => s.slice(0, -1));
  }, []);

  const replace = useCallback((o: Overlay) => {
    setOverlays((s) => [...s.slice(0, -1), o]);
  }, []);

  const value = useMemo(
    () => ({
      tab,
      setTab,
      overlays,
      push,
      pop,
      replace,
      profile,
      profileReady,
    }),
    [tab, setTab, overlays, push, pop, replace, profile, profileReady],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppNav() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useAppNav outside provider");
  return ctx;
}
