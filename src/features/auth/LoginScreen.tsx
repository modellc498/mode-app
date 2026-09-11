"use client";

import { useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ModeMark } from "@/components/ModeMark";
import { ModeWordmark } from "@/components/ModeWordmark";

export function LoginScreen() {
  const { auth, mode } = useAuth();
  const { show } = useModal();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      await show({
        title: "Could not continue",
        message: err instanceof Error ? err.message : "Authentication failed.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-[var(--bg)]">
      <div className="velvet-shift pointer-events-none absolute inset-0 opacity-70" />
      <div className="relative z-10 flex flex-1 flex-col px-6 pb-10 pt-14">
        <div className="flex flex-col items-center text-center">
          { }
          <ModeMark size={104} className="h-24 w-24" />
          <p className="mt-6 text-[11px] uppercase tracking-[0.42em] text-[var(--text-muted)]">
            Matching Outfit Design Engine
          </p>
          <div className="mt-3">
            <ModeWordmark size="hero" />
          </div>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-[var(--text-muted)]">
            A private atelier for dressing, digitizing, and discovering — in real time.
          </p>
        </div>

        <div className="mt-10 space-y-3">
          <Button
            variant="accent"
            className="w-full"
            disabled={busy}
            onClick={() => run(() => auth.signInGoogle())}
          >
            Continue with Google
          </Button>
          {mode === "demo" && (
            <Button
              variant="outline"
              className="w-full"
              disabled={busy}
              onClick={() => run(() => auth.enterDemo())}
            >
              Enter the demo atelier
            </Button>
          )}
        </div>

        <div className="my-8 flex items-center gap-3 text-[10px] uppercase tracking-[0.3em] text-[var(--text-muted)]">
          <span className="h-px flex-1 bg-[var(--line)]" />
          {signup ? "Create account" : "Email"}
          <span className="h-px flex-1 bg-[var(--line)]" />
        </div>

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (signup) {
              if (!name.trim() || !email.trim() || password.length < 6) {
                void show({
                  title: "Incomplete",
                  message: "Name, email, and a password of at least 6 characters are required.",
                  variant: "error",
                });
                return;
              }
              void run(() => auth.signUpEmail(email.trim(), password, name.trim()));
            } else {
              void run(() => auth.signInEmail(email.trim(), password));
            }
          }}
        >
          {signup && (
            <Input
              placeholder="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
            />
          )}
          <Input
            placeholder="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
          <Input
            placeholder="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={signup ? "new-password" : "current-password"}
          />
          <Button type="submit" className="w-full" disabled={busy}>
            {signup ? "Create account" : "Sign in"}
          </Button>
        </form>

        <button
          type="button"
          className="mt-5 text-center text-sm text-[var(--text-muted)] underline-offset-4 hover:underline"
          onClick={() => setSignup((s) => !s)}
        >
          {signup ? "Already have an account? Sign in" : "New to MODE? Create an account"}
        </button>

        {mode === "demo" && (
          <p className="mt-auto pt-8 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
            Running in demo mode — Firebase keys are not configured. Google and the
            atelier login use a local, real-time store that mirrors production paths.
          </p>
        )}
      </div>
    </div>
  );
}
