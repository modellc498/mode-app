"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/Avatar";
import { PortraitPicker } from "@/features/camera/PortraitPicker";
import { VerifiedMark } from "@/components/VerifiedMark";
import { entitledBadge } from "@/lib/verification";
import { defaultPageBlocks, modestFromName } from "@/lib/atelier";
import { STYLE_TAGS, type StyleTag, type UserProfile } from "@/lib/types";
import { getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import { cn, uid } from "@/lib/utils";
import { SUGGESTED_CREATORS } from "@/lib/seed-data";
import { useLiveCollection } from "@/hooks/use-collection";
import type { Relationship } from "@/lib/types";

export function OnboardingFlow({
  existing,
}: {
  existing: UserProfile | null;
}) {
  const { user } = useAuth();
  const { show } = useModal();
  const step = existing?.onboardingStep ?? 1;
  const [photo, setPhoto] = useState(existing?.photoURL || user?.photoURL || "");
  const [bio, setBio] = useState(existing?.bio || "");
  const [name, setName] = useState(
    existing?.displayName || user?.displayName || "",
  );
  const [handle, setHandle] = useState(
    existing?.handle ||
      (user?.email ? user.email.split("@")[0].replace(/[^a-z0-9.]/gi, ".") : ""),
  );
  const [tags, setTags] = useState<StyleTag[]>(existing?.styleTags ?? []);
  const [busy, setBusy] = useState(false);

  const { docs: rels } = useLiveCollection<Relationship>(
    user ? paths.relationships() : null,
  );
  const following = useMemo(
    () =>
      new Set(
        rels.filter((r) => r.followerId === user?.uid).map((r) => r.followingId),
      ),
    [rels, user],
  );

  async function persist(partial: Partial<UserProfile>, nextStep: 1 | 2 | 3 | 4) {
    if (!user) return;
    const layer = getDataLayer();
    const profile: UserProfile = {
      userId: user.uid,
      displayName: name.trim() || "MODE guest",
      handle: handle.trim().replace(/^@/, "") || `user.${user.uid.slice(0, 6)}`,
      photoURL: photo || "/mode-logo.png",
      bio: bio.trim(),
      styleTags: tags,
      onboardingComplete: nextStep === 4,
      onboardingStep: nextStep === 4 ? 4 : nextStep,
      themePreference: existing?.themePreference ?? "dark",
      createdAt: existing?.createdAt ?? Date.now(),
      modestName: existing?.modestName || modestFromName(name.trim() || "MODE guest"),
      title: existing?.title || "Creative Director",
      ...(existing?.badge ? { badge: existing.badge } : {}),
      online: true,
      pageAccent: existing?.pageAccent || "gold",
      pageLayout: existing?.pageLayout || "magazine",
      bannerStyle: existing?.bannerStyle || "cinema",
      pageBlocks: existing?.pageBlocks ?? defaultPageBlocks(
        existing?.modestName || modestFromName(name.trim() || "MODE guest"),
      ),
      ...partial,
    };
    if (nextStep === 4) profile.onboardingComplete = true;
    await layer.setDoc(paths.profile(user.uid), { ...profile });
    await layer.setDoc(paths.creator(user.uid), { ...profile });
  }

  useEffect(() => {
    // Onboarding always wears the house look: obsidian, gold, galaxy.
    const root = document.documentElement;
    const prev = root.dataset.theme;
    root.dataset.theme = "dark";
    return () => {
      if (prev) root.dataset.theme = prev;
    };
  }, []);

  return (
    <div className="relative isolate flex min-h-[100dvh] flex-col overflow-hidden bg-[var(--bg)] px-6 pb-10 pt-12">
      <div className="velvet-shift pointer-events-none absolute inset-0 -z-10" />
      <div className="login-atelier-glow pointer-events-none absolute inset-0 -z-10" />
      <p className="relative mb-2 text-[10px] uppercase tracking-[0.3em] text-[#d4af37]">
        Camera, mic and photos are asked for only the moment you use them.
      </p>
      <p className="text-[11px] uppercase tracking-[0.4em] text-[var(--text-muted)]">
        Onboarding {step} / 3
      </p>
      <div className="mt-3 flex gap-1">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={cn(
              "h-1 flex-1 rounded-full",
              n <= step
                ? "bg-gradient-to-r from-[var(--accent-blue)] to-[var(--accent-magenta)]"
                : "bg-[var(--line)]",
            )}
          />
        ))}
      </div>

      {step === 1 && (
        <>
          <h1 className="mt-8 text-3xl tracking-tight">The portrait</h1>
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            A photograph and a few lines. Treat it like a masthead.
          </p>
          <div className="mt-8">
            <PortraitPicker
              photo={photo}
              name={name}
              onPhoto={setPhoto}
              onError={() =>
                void show({
                  title: "Photo unreadable",
                  message: "Try another image — JPEG or PNG works best.",
                  variant: "error",
                })
              }
            />
          </div>
          <div className="mt-6 space-y-3">
            <Input
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              placeholder="Handle"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
            />
            <Textarea
              placeholder="Short bio — how you dress when no one is looking."
              value={bio}
              maxLength={180}
              onChange={(e) => setBio(e.target.value)}
            />
          </div>
          <Button
            className="mt-8"
            disabled={busy}
            onClick={async () => {
              if (!photo || bio.trim().length < 8) {
                await show({
                  title: "Still empty",
                  message: "Add a portrait and at least a short bio before continuing.",
                  variant: "error",
                });
                return;
              }
              setBusy(true);
              await persist({ photoURL: photo, bio, displayName: name, handle }, 2);
              setBusy(false);
            }}
          >
            Continue
          </Button>
        </>
      )}

      {step === 2 && (
        <>
          <h1 className="mt-8 text-3xl tracking-tight">Style tags</h1>
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            Choose at least three. They seed Explore.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            {STYLE_TAGS.map((t) => {
              const on = tags.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() =>
                    setTags((prev) =>
                      on ? prev.filter((x) => x !== t) : [...prev, t],
                    )
                  }
                  className={cn(
                    "rounded-full border px-3 py-2 text-[12px] tracking-wide transition",
                    on
                      ? "border-transparent bg-gradient-to-r from-[var(--accent-blue)] to-[var(--accent-magenta)] text-white"
                      : "border-[var(--line)] text-[var(--text-muted)]",
                  )}
                >
                  {t}
                </button>
              );
            })}
          </div>
          <Button
            className="mt-8"
            disabled={busy}
            onClick={async () => {
              if (tags.length < 3) {
                await show({
                  title: "Need three",
                  message: "Select at least three style tags to continue.",
                  variant: "error",
                });
                return;
              }
              setBusy(true);
              await persist({ styleTags: tags }, 3);
              setBusy(false);
            }}
          >
            Continue
          </Button>
        </>
      )}

      {step === 3 && (
        <>
          <h1 className="mt-8 text-3xl tracking-tight">Follow the desk</h1>
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            Follow at least three suggested houses. Your feed is only people you follow.
          </p>
          <div className="mt-6 space-y-3">
            {SUGGESTED_CREATORS.map((c) => {
              const on = following.has(c.userId);
              return (
                <div
                  key={c.userId}
                  className="flex items-center gap-3 rounded-3xl border border-[var(--line)] bg-[var(--glass)] p-3 backdrop-blur-xl"
                >
                  <Avatar src={c.photoURL} name={c.displayName} size={48} />
                  <div className="min-w-0 flex-1">
                    <p className="name-with-mark text-sm">
                      <span className="name-with-mark-text">{c.displayName}</span>
                      <VerifiedMark badge={entitledBadge(c)} />
                    </p>
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      @{c.handle} · {c.styleTags.slice(0, 2).join(" · ")}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={on ? "outline" : "accent"}
                    onClick={async () => {
                      if (!user) return;
                      const layer = getDataLayer();
                      const id = `${user.uid}__${c.userId}`;
                      if (on) {
                        await layer.deleteDoc(paths.relationship(id));
                      } else {
                        await layer.setDoc(paths.relationship(id), {
                          id,
                          followerId: user.uid,
                          followingId: c.userId,
                          createdAt: Date.now(),
                        });
                        await layer.addDoc(paths.notifications(c.userId), {
                          type: "follow",
                          fromUserId: user.uid,
                          fromName: name || "Someone",
                          fromPhoto: photo || "/mode-logo.png",
                          text: "started following you",
                          createdAt: Date.now(),
                          read: false,
                        });
                      }
                    }}
                  >
                    {on ? "Following" : "Follow"}
                  </Button>
                </div>
              );
            })}
          </div>
          <Button
            className="mt-8"
            disabled={busy}
            onClick={async () => {
              if (following.size < 3) {
                await show({
                  title: "Follow three",
                  message: "The feed is empty without a desk. Follow at least three accounts.",
                  variant: "error",
                });
                return;
              }
              setBusy(true);
              await persist({}, 4);
              setBusy(false);
            }}
          >
            Enter MODE
          </Button>
        </>
      )}
      <span className="hidden">{uid("x")}</span>
    </div>
  );
}
