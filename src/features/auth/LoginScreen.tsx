"use client";

import { useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ModeWordmark } from "@/components/ModeWordmark";

type Gate = "enter" | "signup" | "signin";

export function LoginScreen() {
  const { auth, mode } = useAuth();
  const { show } = useModal();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [gate, setGate] = useState<Gate>("enter");
  const [busy, setBusy] = useState(false);
  // Sign in with Apple needs Apple keys + the native entitlement; hidden in the iOS shell until then.
  const showApple = auth.mode !== "firebase" || typeof window === "undefined" || !(window as Window & { __MODE_NATIVE__?: boolean }).__MODE_NATIVE__;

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

  const formOpen = gate !== "enter";

  return (
    <div className="login-atelier">
      <div className="velvet-shift pointer-events-none absolute inset-0" />
      <div className="login-atelier-glow pointer-events-none absolute inset-0" />

      <div className="login-folio">
        <header className="login-folio-mast">
          <p className="login-kicker">Vol. I · The House</p>
          <ModeWordmark size="lg" variant="type" />
          <p className="login-deck">
            A private atelier for dressing, digitizing, and discovering.
          </p>
        </header>

        <div className="login-glass">
          {!formOpen ? (
            <div className="login-actions">
              {showApple && (
                <Button
                variant="accent"
                className="w-full"
                disabled={busy}
                onClick={() => run(() => auth.signInApple())}
                >
                  Sign in with Apple
                </Button>
              )}
              <Button
                variant="outline"
                className="w-full"
                disabled={busy}
                onClick={() => run(() => auth.signInGoogle())}
              >
                Continue with Google
              </Button>
              <Button
                variant="outline"
                className="login-btn-create w-full"
                disabled={busy}
                onClick={() => setGate("signup")}
              >
                Create account
              </Button>
              {mode === "demo" && (
                <Button
                  variant="ghost"
                  className="login-btn-demo w-full"
                  disabled={busy}
                  onClick={() => run(() => auth.enterDemo())}
                >
                  Enter demo
                </Button>
              )}
              <button
                type="button"
                className="login-member-link"
                onClick={() => setGate("signin")}
              >
                Already a member? Sign in
              </button>
            </div>
          ) : (
            <form
              className="login-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (gate === "signup") {
                  if (!name.trim() || !email.trim() || password.length < 6) {
                    void show({
                      title: "Incomplete",
                      message:
                        "Name, email, and a password of at least 6 characters are required.",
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
              <p className="login-form-kicker">
                {gate === "signup" ? "Open a house" : "Return"}
              </p>
              {gate === "signup" && (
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
                autoComplete={gate === "signup" ? "new-password" : "current-password"}
              />
              <Button type="submit" className="w-full" disabled={busy}>
                {gate === "signup" ? "Create account" : "Sign in"}
              </Button>
              {mode === "demo" && gate === "signin" && (
                <Button
                  type="button"
                  variant="ghost"
                  className="login-btn-demo w-full"
                  disabled={busy}
                  onClick={() => run(() => auth.enterDemo())}
                >
                  Enter demo
                </Button>
              )}
              <button
                type="button"
                className="login-member-link"
                onClick={() => setGate("enter")}
              >
                Back to the door
              </button>
            </form>
          )}
        </div>

        {mode === "demo" && (
          <p className="login-footnote">
            Demo mode — Google and Enter demo open a local atelier that mirrors
            production paths.
          </p>
        )}
      </div>
    </div>
  );
}
