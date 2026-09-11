"use client";

import { ChevronLeft, Settings2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar, EmptyState, MagSpinner } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { useTheme } from "@/contexts/theme-context";
import { useLiveCollection, useLiveDoc } from "@/hooks/use-collection";
import { dataMode } from "@/lib/data-layer";
import { getDataLayer } from "@/lib/data-layer";
import { resetDemoDatabase } from "@/lib/demo-backend";
import { paths } from "@/lib/paths";
import type {
  ClosetItem,
  EarningsSummary,
  OutfitMatchResult,
  Post,
  Relationship,
  UserProfile,
} from "@/lib/types";
import { cn, timeAgo } from "@/lib/utils";

export function ProfileTab({ userId }: { userId?: string }) {
  const { user, auth } = useAuth();
  const { profile, push, pop } = useAppNav();
  const viewingId = userId || user?.uid || "";
  const isOwner = viewingId === user?.uid;
  const { doc: other, ready } = useLiveDoc<UserProfile>(
    viewingId ? paths.creator(viewingId) : null,
  );
  const person = isOwner ? profile : other;
  const { docs: posts } = useLiveCollection<Post>(paths.posts(), [
    { type: "orderBy", field: "createdAt", dir: "desc" },
  ]);
  const { docs: closet } = useLiveCollection<ClosetItem>(
    isOwner && user ? paths.closetCol(user.uid) : null,
  );
  const { docs: rels } = useLiveCollection<Relationship>(paths.relationships());
  const [seg, setSeg] = useState<"editorials" | "closet">("editorials");

  const mine = posts.filter((p) => p.userId === viewingId);
  const followers = rels.filter((r) => r.followingId === viewingId);
  const following = rels.filter((r) => r.followerId === viewingId);
  const iFollow = rels.some(
    (r) => r.followerId === user?.uid && r.followingId === viewingId,
  );

  if (!ready && !isOwner) return <MagSpinner />;
  if (!person) {
    return (
      <EmptyState title="Unknown house" body="This profile is not in the issue yet." />
    );
  }

  return (
    <div className={cn("pb-28", userId && "absolute inset-0 z-40 overflow-y-auto bg-[var(--bg)]")}>
      <header className="px-5 pt-4">
        <div className="flex items-center justify-between">
          {userId ? (
            <button type="button" onClick={pop} aria-label="Back">
              <ChevronLeft />
            </button>
          ) : (
            <p className="text-[10px] uppercase tracking-[0.38em] text-[var(--text-muted)]">
              Profile
            </p>
          )}
          {isOwner && !userId && (
            <button type="button" onClick={() => push({ type: "settings" })} aria-label="Settings">
              <Settings2 className="h-5 w-5" />
            </button>
          )}
        </div>
        <div className="mt-4 flex items-center gap-4">
          <button
            type="button"
            onClick={() => isOwner && push({ type: "create", view: "story" })}
          >
            <Avatar src={person.photoURL} name={person.displayName} size={84} unread={isOwner} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl tracking-tight">{person.displayName}</h1>
            <p className="truncate text-xs text-[var(--text-muted)]">@{person.handle}</p>
            <p className="mt-1 break-all font-mono text-[11px] text-[var(--accent-gold)]">
              userId {person.userId}
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-[var(--text-muted)]">{person.bio}</p>
        <div className="mt-4 flex gap-6 text-sm">
          <button type="button" onClick={() => push({ type: "followers", userId: viewingId, mode: "followers" })}>
            <span className="text-lg">{followers.length}</span>
            <span className="ml-1 text-[var(--text-muted)]">Followers</span>
          </button>
          <button type="button" onClick={() => push({ type: "followers", userId: viewingId, mode: "following" })}>
            <span className="text-lg">{following.length}</span>
            <span className="ml-1 text-[var(--text-muted)]">Following</span>
          </button>
          <span>
            <span className="text-lg">{mine.length}</span>
            <span className="ml-1 text-[var(--text-muted)]">Pages</span>
          </span>
        </div>
        {person.styleTags?.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {person.styleTags.map((t) => (
              <span key={t} className="rounded-full border border-[var(--line)] px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] text-[var(--text-muted)]">
                {t}
              </span>
            ))}
          </div>
        )}
        {!isOwner && user && (
          <Button
            className="mt-4 w-full"
            variant={iFollow ? "outline" : "accent"}
            onClick={async () => {
              const id = `${user.uid}__${viewingId}`;
              const layer = getDataLayer();
              if (iFollow) await layer.deleteDoc(paths.relationship(id));
              else {
                await layer.setDoc(paths.relationship(id), {
                  id,
                  followerId: user.uid,
                  followingId: viewingId,
                  createdAt: Date.now(),
                });
                await layer.addDoc(paths.notifications(viewingId), {
                  type: "follow",
                  fromUserId: user.uid,
                  fromName: profile?.displayName,
                  fromPhoto: profile?.photoURL,
                  text: "started following you",
                  createdAt: Date.now(),
                  read: false,
                });
              }
            }}
          >
            {iFollow ? "Following" : "Follow"}
          </Button>
        )}
        <div className="mt-5 grid grid-cols-2 rounded-full border border-[var(--line)] p-1">
          <button
            type="button"
            className={cn(
              "rounded-full py-2 text-[11px] uppercase tracking-[0.16em]",
              seg === "editorials"
                ? "bg-[var(--text)] text-[var(--bg)]"
                : "text-[var(--text-muted)]",
            )}
            onClick={() => setSeg("editorials")}
          >
            Editorials
          </button>
          <button
            type="button"
            className={cn(
              "rounded-full py-2 text-[11px] uppercase tracking-[0.16em]",
              seg === "closet"
                ? "bg-[var(--text)] text-[var(--bg)]"
                : "text-[var(--text-muted)]",
            )}
            onClick={() => setSeg("closet")}
            disabled={!isOwner}
          >
            Digital Closet
          </button>
        </div>
      </header>
      {seg === "editorials" ? (
        <div className="mt-4 grid grid-cols-3 gap-1 px-1">
          {mine.length === 0 && (
            <div className="col-span-3">
              <EmptyState title="No editorials" body="Publish from Create to fill this grid." />
            </div>
          )}
          {mine.map((p) => (
            <div key={p.id} className="aspect-square overflow-hidden">
              { }
              <img src={p.imageUrl} alt="" className="h-full w-full object-cover" />
            </div>
          ))}
        </div>
      ) : isOwner ? (
        <div className="mt-4 grid grid-cols-2 gap-3 px-4">
          {closet.length === 0 && (
            <div className="col-span-2">
              <EmptyState
                title="Empty rack"
                body="Digitize a garment from Create. Outfit Match lives on each piece."
              />
            </div>
          )}
          {closet.map((item) => (
            <div key={item.id} className="overflow-hidden rounded-[22px] border border-[var(--line)]">
              { }
              <img src={item.imageUrl} alt={item.name} className="aspect-square w-full object-cover" />
              <div className="p-3">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ background: item.dominantHexCode }}
                  />
                  <p className="truncate text-sm">{item.name}</p>
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  {item.itemCategory} · {item.materialComposition}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2 w-full"
                  onClick={() => push({ type: "outfit", itemId: item.id })}
                >
                  Outfit Match
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="px-5 pt-6 text-sm text-[var(--text-muted)]">
          The digital closet is private to its owner.
        </p>
      )}
      {isOwner && !userId && (
        <div className="px-5 pt-6">
          <Button variant="ghost" className="w-full" onClick={() => void auth.signOut()}>
            Sign out
          </Button>
        </div>
      )}
    </div>
  );
}

export function OutfitMatchScreen({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const { user } = useAuth();
  const { show } = useModal();
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const item = closet.find((c) => c.id === itemId);
  const [prompt, setPrompt] = useState("Casual look");
  const [result, setResult] = useState<OutfitMatchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [stub, setStub] = useState(false);

  async function run() {
    if (!item) return;
    setBusy(true);
    try {
      const res = await fetch("/api/gemini/outfit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: closet,
          selectedId: item.id,
          prompt,
        }),
      }).then((r) => r.json());
      if (res.error && !res.description) throw new Error(res.error);
      setResult(res);
      setStub(Boolean(res.stub));
    } catch (err) {
      await show({
        title: "Engine paused",
        message: err instanceof Error ? err.message : "Could not match an outfit.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!item) {
    return (
      <div className="absolute inset-0 z-50 bg-[var(--bg)] p-6">
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    );
  }

  const byId = new Map(closet.map((c) => [c.id, c]));

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[var(--bg)] pb-10">
      <div className="flex items-center justify-between px-4 py-3">
        <h2 className="text-lg">MODE Engine</h2>
        <button type="button" onClick={onClose} aria-label="Close">
          <ChevronLeft />
        </button>
      </div>
      <div className="px-5">
        { }
        <img src={item.imageUrl} alt="" className="aspect-square w-full rounded-[28px] object-cover" />
        <p className="mt-3 text-sm text-[var(--text-muted)]">
          {item.name} · {item.dominantHexCode} · {item.materialComposition}
        </p>
        <Input
          className="mt-4"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Casual look, black-tie, rain city…"
        />
        <Button className="mt-3 w-full" disabled={busy} onClick={() => void run()}>
          {busy ? "Cross-referencing…" : "Generate outfit"}
        </Button>
        {stub && (
          <p className="mt-2 text-[11px] text-[var(--accent-gold)]">
            Local color-theory fallback — add GEMINI_API_KEY for generative MODE.
          </p>
        )}
        {result && (
          <div className="mt-6 space-y-4">
            <p className="text-[15px] leading-relaxed">{result.description}</p>
            {result.items?.map((row) => {
              const c = byId.get(row.id);
              return (
                <div key={row.id} className="flex gap-3 rounded-2xl border border-[var(--line)] p-2">
                  {c && (
                     
                    <img src={c.imageUrl} alt="" className="h-16 w-16 rounded-xl object-cover" />
                  )}
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--accent-teal)]">
                      {row.role}
                    </p>
                    <p className="text-sm">{c?.name ?? row.id}</p>
                    <p className="text-xs text-[var(--text-muted)]">{row.reason}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function FollowList({
  userId,
  mode,
  onClose,
}: {
  userId: string;
  mode: "followers" | "following";
  onClose: () => void;
}) {
  const { push } = useAppNav();
  const { docs: rels } = useLiveCollection<Relationship>(paths.relationships());
  const { docs: creators } = useLiveCollection<UserProfile>(paths.creators());
  const ids = useMemo(() => {
    if (mode === "followers")
      return rels.filter((r) => r.followingId === userId).map((r) => r.followerId);
    return rels.filter((r) => r.followerId === userId).map((r) => r.followingId);
  }, [rels, mode, userId]);

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[var(--bg)]">
      <div className="flex items-center gap-2 px-3 py-3">
        <button type="button" onClick={onClose} aria-label="Back">
          <ChevronLeft />
        </button>
        <h2 className="capitalize">{mode}</h2>
      </div>
      {ids.map((id) => {
        const c = creators.find((x) => x.userId === id || x.id === id);
        return (
          <button
            key={id}
            type="button"
            className="flex w-full items-center gap-3 px-5 py-3 text-left"
            onClick={() => push({ type: "user", userId: id })}
          >
            <Avatar src={c?.photoURL} name={c?.displayName || id} size={44} />
            <div>
              <p>{c?.displayName || id}</p>
              <p className="text-xs text-[var(--text-muted)]">{c?.userId || id}</p>
            </div>
          </button>
        );
      })}
      {ids.length === 0 && <EmptyState title="None yet" body="The list fills as the house grows." />}
    </div>
  );
}

export function SettingsScreen({ onClose }: { onClose: () => void }) {
  const { preference, setPreference, resolved } = useTheme();
  const { profile } = useAppNav();
  const { auth, mode } = useAuth();
  const { show } = useModal();
  const { push } = useAppNav();

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[var(--bg)] px-5 pb-10 pt-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg">Settings</h2>
        <button type="button" onClick={onClose} aria-label="Close">
          <ChevronLeft />
        </button>
      </div>
      <p className="mt-6 text-[11px] uppercase tracking-[0.28em] text-[var(--text-muted)]">
        Appearance
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(["auto", "dark", "light"] as const).map((p) => (
          <button
            key={p}
            type="button"
            onClick={async () => {
              setPreference(p);
              if (profile) {
                await getDataLayer().setDoc(paths.profile(profile.userId), {
                  themePreference: p,
                });
              }
            }}
            className={cn(
              "rounded-2xl border py-3 text-[11px] uppercase tracking-[0.16em]",
              preference === p
                ? "border-[var(--accent-gold)]"
                : "border-[var(--line)]",
            )}
          >
            {p}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-[var(--text-muted)]">
        Auto follows local sunrise/sunset ({resolved} now). Dark is Latin charcoal.
      </p>
      <Button className="mt-8 w-full" variant="outline" onClick={() => push({ type: "earnings" })}>
        Affiliate & earnings
      </Button>
      <p className="mt-6 text-xs text-[var(--text-muted)]">
        Data layer: {dataMode()} · Auth: {mode}
      </p>
      {mode === "demo" && (
        <Button
          className="mt-4 w-full"
          variant="ghost"
          onClick={async () => {
            const ok = await show({
              title: "Reset demo universe?",
              message: "Local Firestore mirror, session, and seed houses will be rebuilt.",
              variant: "confirm",
            });
            if (ok) {
              resetDemoDatabase();
              await auth.signOut();
            }
          }}
        >
          Reset demo data
        </Button>
      )}
    </div>
  );
}

export function EarningsScreen({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { doc, ready } = useLiveDoc<EarningsSummary>(
    user ? paths.earnings(user.uid) : null,
  );
  if (!ready) return <MagSpinner />;
  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[var(--bg)] px-5 pb-10 pt-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg">Earnings</h2>
        <button type="button" onClick={onClose}>
          <ChevronLeft />
        </button>
      </div>
      <p className="mt-2 text-sm text-[var(--text-muted)]">
        /artifacts/…/users/{user?.uid}/earnings
      </p>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <div className="rounded-[24px] border border-[var(--line)] p-4">
          <p className="text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
            Clicks
          </p>
          <p className="mt-2 text-3xl">{doc?.totalClicks ?? 0}</p>
        </div>
        <div className="rounded-[24px] border border-[var(--line)] p-4">
          <p className="text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
            Est. commission
          </p>
          <p className="mt-2 text-3xl">
            ${(doc?.estimatedCommission ?? 0).toFixed(2)}
          </p>
        </div>
      </div>
      <div className="mt-6 space-y-2">
        {(doc?.events ?? []).map((e) => (
          <div key={e.id} className="flex items-center justify-between rounded-2xl border border-[var(--line)] px-3 py-2 text-sm">
            <div>
              <p>{e.label}</p>
              <p className="text-[10px] text-[var(--text-muted)]">{timeAgo(e.at)}</p>
            </div>
            <p className="text-[var(--accent-gold)]">${e.amount.toFixed(2)}</p>
          </div>
        ))}
        {(doc?.events ?? []).length === 0 && (
          <EmptyState title="No clicks yet" body="Shop Now on a tagged editorial to accrue estimated commission." />
        )}
      </div>
    </div>
  );
}
