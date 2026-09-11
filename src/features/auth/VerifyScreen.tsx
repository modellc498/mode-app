"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { Button } from "@/components/ui/button";

export function VerifyScreen() {
  const { user, auth, mode } = useAuth();
  const { show } = useModal();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = setInterval(() => {
      void auth.reload();
    }, 3000);
    return () => clearInterval(id);
  }, [auth]);

  return (
    <div className="relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden bg-[var(--bg)] px-7 text-center">
      <div className="velvet-shift pointer-events-none absolute inset-0 opacity-50" />
      { }
      <img src="/mode-mark.png" alt="" className="relative h-20 w-20 bg-transparent object-contain" />
      <p className="relative mt-8 text-[11px] uppercase tracking-[0.4em] text-[var(--accent-gold)]">
        Pending Verification
      </p>
      <h1 className="relative mt-3 text-3xl tracking-tight">Confirm your email</h1>
      <p className="relative mt-4 max-w-sm text-sm leading-relaxed text-[var(--text-muted)]">
        We sent a verification note to{" "}
        <span className="text-[var(--text)]">{user?.email}</span>. MODE stays locked
        until the address is confirmed. This screen cannot be dismissed.
      </p>
      <div className="relative mt-8 flex w-full max-w-sm flex-col gap-3">
        <Button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await auth.sendVerification();
              await show({
                title: "Sent again",
                message: "Check your inbox — and the promotions tab, if it hides there.",
                variant: "success",
              });
            } catch (err) {
              await show({
                title: "Could not resend",
                message: err instanceof Error ? err.message : "Try again in a moment.",
                variant: "error",
              });
            } finally {
              setBusy(false);
            }
          }}
        >
          Resend verification
        </Button>
        <Button variant="outline" onClick={() => void auth.reload()}>
          I have verified — refresh
        </Button>
        {mode === "demo" && (
          <Button
            variant="accent"
            onClick={async () => {
              await auth.markVerifiedDemo();
            }}
          >
            Open demo verification letter
          </Button>
        )}
        <Button variant="ghost" onClick={() => void auth.signOut()}>
          Sign out
        </Button>
      </div>
    </div>
  );
}
