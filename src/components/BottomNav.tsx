"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useAppNav, type TabId } from "@/contexts/app-nav-context";
import { cn } from "@/lib/utils";

const TABS: { id: TabId; label: string; mark: string }[] = [
  { id: "feed", label: "Feed", mark: "01" },
  { id: "explore", label: "Explore", mark: "02" },
  { id: "create", label: "Create", mark: "+" },
  { id: "inbox", label: "Inbox", mark: "03" },
  { id: "profile", label: "Profile", mark: "04" },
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
      className="mode-tabbar pointer-events-none fixed inset-x-0 bottom-0 z-[200] px-3 pb-[max(10px,env(safe-area-inset-bottom))]"
    >
      <div className="mode-tabrail pointer-events-auto mx-auto w-full max-w-[430px]">
        {TABS.map((t) => {
          const active = t.id === "create" ? createOpen : tab === t.id && !createOpen;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "mode-tab",
                t.id === "create" && "mode-tab-create",
                active && "is-active",
              )}
              aria-label={t.label}
              aria-current={active ? "page" : undefined}
            >
              <span className="mode-tab-mark">{t.mark}</span>
              <span className="mode-tab-label">{t.label}</span>
              {t.id === "inbox" && unread > 0 && <span className="mode-tab-dot" />}
            </button>
          );
        })}
      </div>
    </nav>
  );

  if (!mounted || typeof document === "undefined") return nav;
  return createPortal(nav, document.body);
}
