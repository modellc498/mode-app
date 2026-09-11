"use client";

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
  const createOpen = overlays.some((o) => o.type === "create");

  return (
    <nav className="pointer-events-none absolute inset-x-0 bottom-0 z-[70] px-3 pb-[max(10px,env(safe-area-inset-bottom))]">
      <div className="pointer-events-auto mx-auto flex max-w-[430px] items-center justify-between rounded-[28px] border border-white/10 bg-[var(--glass-strong)] px-2 py-2 shadow-[0_12px_40px_rgba(0,0,0,0.28)] backdrop-blur-2xl">
        {TABS.map((t) => {
          const active = t.id === "create" ? createOpen : tab === t.id && !createOpen;
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "relative flex h-12 w-12 flex-col items-center justify-center rounded-2xl transition",
                active ? "text-[var(--text)]" : "text-[var(--text-muted)]",
              )}
              aria-label={t.label}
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
                <>
                  <Icon
                    className={cn("h-5 w-5", active && "drop-shadow-[0_0_10px_rgba(46,196,182,0.65)]")}
                    strokeWidth={active ? 2.3 : 1.7}
                  />
                  {active && (
                    <span className="mt-1 h-1 w-1 rounded-full bg-gradient-to-r from-[var(--accent-teal)] to-[var(--accent-magenta)]" />
                  )}
                  {t.id === "inbox" && unread > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--accent-magenta)]" />
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
