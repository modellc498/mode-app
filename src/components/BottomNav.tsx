"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Compass, Plus, UserRound, Newspaper, Inbox } from "lucide-react";
import { useAppNav, type TabId } from "@/contexts/app-nav-context";
import { cn } from "@/lib/utils";

const TABS: { id: TabId; label: string; icon: typeof Newspaper }[] = [
  { id: "feed", label: "Feed", icon: Newspaper },
  { id: "explore", label: "Explore", icon: Compass },
  { id: "create", label: "Create", icon: Plus },
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "profile", label: "Profile", icon: UserRound },
];

export function BottomNav({ unread = 0 }: { unread?: number }) {
  const { tab, setTab, overlays } = useAppNav();
  const [mounted, setMounted] = useState(false);
  const createOpen = overlays.some((o) => o.type === "create");
  const fullscreen =
    overlays.some((o) => o.type === "story") || overlays.some((o) => o.type === "chat");

  useEffect(() => {
    setMounted(true);
  }, []);

  if (fullscreen) return null;

  const nav = (
    <nav
      aria-label="Main"
      data-mode-tabbar="always-visible"
      className="mode-tabbar pointer-events-none fixed inset-x-0 bottom-0 z-[200] px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-1"
    >
      <div className="pointer-events-auto mx-auto flex w-full max-w-[430px] items-end justify-between rounded-[28px] border border-white/15 bg-[var(--glass-strong)] px-1.5 py-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.35)] backdrop-blur-2xl">
        {TABS.map((t) => {
          const active = t.id === "create" ? createOpen : tab === t.id && !createOpen;
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "relative flex min-h-[52px] min-w-[56px] flex-1 flex-col items-center justify-center rounded-2xl px-1 py-1 transition",
                active ? "text-[var(--text)]" : "text-[var(--text-muted)]",
              )}
              aria-label={t.label}
              aria-current={active ? "page" : undefined}
            >
              {t.id === "create" ? (
                <span
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[var(--accent-blue)] via-[var(--accent-gold)] to-[var(--accent-magenta)] text-white shadow-[0_0_24px_rgba(226,62,140,0.35)]",
                    active && "ring-2 ring-white/40",
                  )}
                >
                  <Icon className="h-5 w-5" strokeWidth={2.2} />
                </span>
              ) : (
                <Icon
                  className={cn("h-5 w-5", active && "drop-shadow-[0_0_10px_rgba(46,196,182,0.65)]")}
                  strokeWidth={active ? 2.3 : 1.7}
                />
              )}
              <span
                className={cn(
                  "mt-0.5 text-[9px] uppercase tracking-[0.12em]",
                  active ? "text-[var(--text)]" : "text-[var(--text-muted)]",
                )}
              >
                {t.label}
              </span>
              {active && t.id !== "create" && (
                <span className="mt-0.5 h-0.5 w-3 rounded-full bg-gradient-to-r from-[var(--accent-teal)] to-[var(--accent-magenta)]" />
              )}
              {t.id === "inbox" && unread > 0 && (
                <span className="absolute right-1.5 top-0.5 h-2 w-2 rounded-full bg-[var(--accent-magenta)]" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );

  if (!mounted || typeof document === "undefined") return nav;
  return createPortal(nav, document.body);
}
