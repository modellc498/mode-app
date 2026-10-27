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
import {
  investorDemoOn,
  investorDemoUser,
  isOwnerAccount,
  setInvestorDemo,
} from "@/lib/investor-demo";
import type { ModeUser } from "@/lib/types";

type AuthCtx = {
  /** The account the app renders as (the demo creator while Investor demo is on). */
  user: ModeUser | null;
  /** The real signed-in account, always. */
  realUser: ModeUser | null;
  ready: boolean;
  mode: "firebase" | "demo";
  auth: ReturnType<typeof getAuthLayer>;
  /** True only for the owner account: shows the Investor demo switch. */
  isOwner: boolean;
  investorDemo: boolean;
  setInvestorDemo: (on: boolean) => void;
};

const AuthContext = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const auth = useMemo(() => getAuthLayer(), []);
  const [realUser, setRealUser] = useState<ModeUser | null>(null);
  const [ready, setReady] = useState(false);
  const [demoFlag] = useState(() => investorDemoOn());

  useEffect(() => {
    const unsub = auth.subscribe((u) => {
      setRealUser(u);
      setReady(true);
    });
    return unsub;
  }, [auth]);

  const isOwner = isOwnerAccount(realUser);
  const investorDemo = demoFlag && isOwner;

  // A stale flag on a non-owner session (or after sign-out) is dropped and the app rebinds live.
  useEffect(() => {
    if (ready && demoFlag && realUser && !isOwnerAccount(realUser)) setInvestorDemo(false);
  }, [ready, demoFlag, realUser]);

  const user = investorDemo ? investorDemoUser() : realUser;

  const value = useMemo(
    () => ({
      user,
      realUser,
      ready,
      mode: auth.mode,
      auth,
      isOwner,
      investorDemo,
      setInvestorDemo,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.uid, realUser, ready, auth, isOwner, investorDemo],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {investorDemo ? (
        <span
          data-investor-demo-badge=""
          aria-label="Investor demo"
          className="pointer-events-none fixed left-1/2 -translate-x-1/2 z-[9999] rounded-full opacity-80 border border-[color-mix(in_srgb,_var(--mode-gold)_55%,_transparent)] bg-black/55 px-2 py-[2px] text-[8px] font-semibold uppercase tracking-[0.24em] text-[#e8d7a8] backdrop-blur"
          style={{ bottom: "calc(var(--safe-bottom, 0px) * 0.45 + 4px)" }}
        >
          Demo
        </span>
      ) : null}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside provider");
  return ctx;
}
