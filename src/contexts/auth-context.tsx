"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getAuthLayer } from "@/lib/auth-layer";
import type { ModeUser } from "@/lib/types";

type AuthCtx = {
  user: ModeUser | null;
  ready: boolean;
  mode: "firebase" | "demo";
  auth: ReturnType<typeof getAuthLayer>;
};

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useMemo(() => getAuthLayer(), []);
  const [user, setUser] = useState<ModeUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const unsub = auth.subscribe((u) => {
      setUser(u);
      setReady(true);
    });
    return unsub;
  }, [auth]);

  const value = useMemo(
    () => ({ user, ready, mode: auth.mode, auth }),
    [user, ready, auth],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside provider");
  return ctx;
}
