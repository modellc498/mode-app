"use client";

import { LOG_OUT_CONFIRM, logOut } from "@/lib/logout";
import { replayWelcomeTour } from "@/lib/welcome-tour";
import { apiFetch } from "@/lib/api-local";

import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Gem,
  ImagePlus,
  LayoutGrid,
  Palette,
  Search,
  Settings,
  Sparkles,
  Plus,
  Upload,
  User,
  Video,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { Avatar, EmptyState, MagSpinner } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { useTheme } from "@/contexts/theme-context";
import { useLiveCollection, useLiveDoc } from "@/hooks/use-collection";
import { VerifiedMark } from "@/components/VerifiedMark";
import { entitledBadge, identityApproved, subscriptionActive, verificationLockedFor } from "@/lib/verification";
import {
  ATELIER_BADGES,
  BANNER_STYLES,
  PAGE_ACCENTS,
  PAGE_LAYOUTS,
  accentHex,
  modestFromName,
  pageStyleOf,
} from "@/lib/atelier";
import { dataMode } from "@/lib/data-layer";
import { getDataLayer } from "@/lib/data-layer";
import { resetDemoDatabase } from "@/lib/demo-backend";
import { paths } from "@/lib/paths";
import { FashionImg } from "@/components/FashionImg";
import { ProfileReel } from "@/components/ProfileReel";
import { PortraitPicker } from "@/features/camera/PortraitPicker";
import { EarningsView } from "@/features/affiliate/EarningsView";
import { PayoutSetupView } from "@/features/affiliate/PayoutSetupView";
import { HeaderReelPicker } from "@/features/profile/HeaderReelPicker";
import { liveStoriesFor } from "@/lib/story-sync";
import { ConflictRadarOverlay } from "@/features/radar/ConflictRadar";
import { SONIC_PALETTES, detectConflicts, estimateClimate, softenOutfit, sonicById } from "@/lib/fashion-engine";
import { GENESIS_LOCKUP, GENESIS_NAME, GENESIS_PRIVACY_LINE } from "@/lib/genesis/persona";
import type {
  AffiliateSummary,
  PayoutSettings,
  BannerStyle,
  ClimateEstimate,
  ClosetItem,
  ConflictRadarResult,
  OutfitMatchResult,
  PageAccent,
  Post,
  Relationship,
  SavedOutfit,
  SonicVibeId,
  Story,
  UserProfile,
} from "@/lib/types";
import { cn, formatCount, timeAgo, uid } from "@/lib/utils";

function isLookPost(post: Post) {
  return Boolean(post.shoppable || post.lookCategory);
}

function packColumns(posts: Post[]) {
  const columns: { post: Post; look: boolean }[][] = [[], []];
  const height = [0, 0];
  for (const post of posts) {
    const look = isLookPost(post);
    const side = height[0] <= height[1] ? 0 : 1;
    columns[side].push({ post, look });
    height[side] += look ? 1.34 : 1;
  }
  return columns;
}

function ProfileGallery({ posts, onOpen }: { posts: Post[]; onOpen: (post: Post) => void }) {
  const columns = packColumns(posts);
  if (posts.length === 0) {
    return <p className="house-empty">No photographs or looks on this house yet.</p>;
  }
  return (
    <section className="house-gallery" data-grid="mixed">
      <div className="house-mix">
        {columns.map((column, index) => (
          <div key={index} className="house-col">
            {column.map(({ post, look }) => (
              <button
                key={post.id}
                type="button"
                className={look ? "is-look" : "is-photo"}
                onClick={() => onOpen(post)}
                aria-label={look ? "Look card" : "Photograph"}
              >
                <FashionImg src={post.imageUrl} alt="" />
                <span className="house-badge">{look ? "Look" : "Photo"}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Owner-only: Settings switch between the real account and the Investor demo. */
function InvestorDemoSwitch() {
  const { isOwner, investorDemo, setInvestorDemo } = useAuth();
  const { show } = useModal();
  if (!isOwner) return null;
  return (
    <div data-investor-switch="" className="mt-8 rounded-2xl border border-[var(--accent-gold)] p-4">
      <p className="text-[10px] uppercase tracking-[0.24em] text-[var(--text-muted)]">Owner · Presentation</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {([false, true] as const).map((on) => (
          <button
            key={String(on)}
            type="button"
            data-investor-option={on ? "demo" : "real"}
            onClick={async () => {
              if (on === investorDemo) return;
              const ok = await show(investorDemoConfirm(on));
              if (ok) setInvestorDemo(on);
            }}
            className={cn(
              "rounded-2xl border py-3 text-[11px] uppercase tracking-[0.16em] text-[var(--text)]",
              investorDemo === on ? "border-[var(--accent-gold)] bg-[rgba(201,169,97,0.14)]" : "border-[var(--line)]",
            )}
          >
            {on ? "Investor demo" : "My account"}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-[var(--text-muted)]">
        {investorDemo
          ? "Showing the MVP demo with sample creators, shop tags and earnings. Nothing here is saved to MODE or posted publicly."
          : "Showing your real MODE account with live data. Tip: long-press your name on your profile to switch."}
      </p>
    </div>
  );
}

function investorDemoConfirm(on: boolean) {
  return on
    ? {
        title: "Switch to Investor demo?",
        message: "MODE shows the full demo with sample content. Nothing you do in the demo is saved to your account or posted.",
        variant: "confirm" as const,
        confirmLabel: "Show demo",
      }
    : {
        title: "Back to your account?",
        message: "MODE returns to your real account and live data.",
        variant: "confirm" as const,
        confirmLabel: "My account",
      };
}

export function ProfileTab({ userId }: { userId?: string }) {
  const { user, auth, isOwner: isOwnerAcct, investorDemo, setInvestorDemo } = useAuth();
  const { show: showModal } = useModal();
  const pressTimer = useRef<number | null>(null);
  const clearPress = () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };
  const startPress = () => {
    if (!isOwnerAcct || userId) return;
    clearPress();
    pressTimer.current = window.setTimeout(async () => {
      pressTimer.current = null;
      if (await showModal(investorDemoConfirm(!investorDemo))) setInvestorDemo(!investorDemo);
    }, 650);
  };
  const { profile, push, pop, setTab } = useAppNav();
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
  const { docs: stories } = useLiveCollection<Story>(paths.stories());
  const filamentId = useId().replace(/:/g, "");
  const [seg, setSeg] = useState<"vision" | "archive" | "journal">("vision");
  const page = pageStyleOf(person);
  const hasLiveMedia = liveStoriesFor(stories, viewingId).length > 0;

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

  const titleLine = [person.title || "House", person.city].filter(Boolean).join(" • ");
  const modest = person.modestName || modestFromName(person.displayName || "Mode");

  return (
    <div className={cn("profile-page pb-28", userId && "absolute inset-0 z-40 overflow-y-auto")}>
      <div
        className="profile-stage relative isolate overflow-hidden"
        data-banner={page.banner}
        style={{ "--page-accent": accentHex(page.accent) } as CSSProperties}
      >
        <div className="profile-runway" aria-hidden>
          <ProfileReel
            userId={viewingId}
            person={person}
            fallback={person.photoURL}
            theater
            className="profile-runway-media"
          />
        </div>
        <div className="profile-scrim" />
        <header className="tf-banner" data-screen="profile">
          <div className="tf-tools">
            {userId ? (
              <button type="button" onClick={pop} aria-label="Back" className="tf-tool">
                <ChevronLeft />
              </button>
            ) : null}
            <span className="tf-tools-gap" />
            <button type="button" className="tf-tool" aria-label="Search houses" onClick={() => setTab("explore")}>
              <Search />
            </button>
            <button type="button" className="tf-tool" aria-label="Notifications" onClick={() => setTab("inbox")}>
              <Bell />
            </button>
            <button type="button" className="tf-tool" aria-label="Settings" onClick={() => push({ type: "settings" })}>
              <Settings />
            </button>
          </div>

          <div className="tf-balance">
            <button
              type="button"
              className="tf-pill"
              onClick={() => push({ type: "followers", userId: viewingId, mode: "followers" })}
            >
              <small className="tf-goldline">Followers</small>
              <b>
                {formatCount(followers.length)}
                <User strokeWidth={1.6} />
              </b>
            </button>
            <div className="tf-mark">
              <svg className="tf-circuit" viewBox="0 0 324 84" aria-hidden data-beam="filaments">
                <defs>
                  <linearGradient id={`${filamentId}-l`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stopColor="#f0d78c" stopOpacity="0.35" />
                    <stop offset="0.45" stopColor="#fff8e4" stopOpacity="1" />
                    <stop offset="1" stopColor="#f0d78c" stopOpacity="1" />
                  </linearGradient>
                  <linearGradient id={`${filamentId}-r`} x1="1" y1="0" x2="0" y2="0">
                    <stop offset="0" stopColor="#f0d78c" stopOpacity="0.35" />
                    <stop offset="0.45" stopColor="#fff8e4" stopOpacity="1" />
                    <stop offset="1" stopColor="#f0d78c" stopOpacity="1" />
                  </linearGradient>
                  <filter id={`${filamentId}-glow`} x="-30%" y="-120%" width="160%" height="340%">
                    <feGaussianBlur stdDeviation="0.9" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                <path className="tf-filament" d="M 72 44 C 88 37, 102 37, 115 42" stroke={`url(#${filamentId}-l)`} filter={`url(#${filamentId}-glow)`} />
                <path className="tf-filament-hair" d="M 76 47.5 C 92 42, 104 42, 114 46" />
                <path className="tf-filament" d="M 209 42 C 222 37, 236 37, 252 44" stroke={`url(#${filamentId}-r)`} filter={`url(#${filamentId}-glow)`} />
                <path className="tf-filament-hair" d="M 210 46 C 224 42, 236 42, 248 47.5" />
              </svg>
              <button
                type="button"
                className="tf-avatar"
                onClick={() => {
                  if (hasLiveMedia) push({ type: "story", userIds: [viewingId], index: 0, mode: "full" });
                }}
                aria-label={`${person.displayName} profile photo`}
              >
                <FashionImg src={person.photoURL} alt="" />
              </button>
            </div>
            <button
              type="button"
              className="tf-pill"
              onClick={() => push({ type: "followers", userId: viewingId, mode: "following" })}
            >
              <small className="tf-goldline">Following</small>
              <b>
                {formatCount(following.length)}
                <ChevronRight strokeWidth={1.7} />
              </b>
            </button>
          </div>

          <h1
            className="tf-modest tf-goldline"
            data-no-hold={isOwnerAcct && !userId ? "" : undefined}
            onPointerDown={startPress}
            onPointerUp={clearPress}
            onPointerLeave={clearPress}
            onPointerCancel={clearPress}
            onContextMenu={isOwnerAcct && !userId ? (e) => e.preventDefault() : undefined}
          >
            <span className="name-with-mark">
              {modest}
              <VerifiedMark badge={entitledBadge(person)} />
            </span>
          </h1>
          {titleLine ? <p className="tf-role">{titleLine}</p> : null}
          <p className="tf-online">
            <i aria-hidden />
            {person.online === false ? "Away" : "Online"}
          </p>
          {person.bio ? <p className="tf-bio">{person.bio}</p> : null}

          {isOwner ? (
            <button
              type="button"
              className="tf-upload"
              aria-label="New story"
              onClick={() => push({ type: "create", view: "story" })}
            >
              <Plus strokeWidth={1.6} />
            </button>
          ) : user ? (
            <Button
              className="tf-follow"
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
                    createdAt: Date.now(),
                    read: false,
                    text: "started following you",
                  });
                }
              }}
            >
              {iFollow ? "Following" : "Follow"}
            </Button>
          ) : null}
        </header>
      </div>
      <div className="profile-atelier">
        <nav className="profile-rails" aria-label="Profile sections">
          {(["vision", "archive", "journal"] as const).map((id) => (
            <button
              key={id}
              type="button"
              className={cn("profile-rail tf-goldline", seg === id && "is-on")}
              onClick={() => setSeg(id)}
            >
              {id}
            </button>
          ))}
        </nav>
      </div>
      {seg === "vision" ? (
        <div className="tf-vision">
          {isOwner && (
            <div className="tf-create-row">
              <button type="button" onClick={() => push({ type: "create", view: "post" })}>
                <ImagePlus strokeWidth={1.6} />
                Create Post
              </button>
              <button
                type="button"
                className="is-gold"
                aria-label="Post a video to Your Story"
                onClick={() => push({ type: "create", view: "story", video: true })}
              >
                <Video strokeWidth={1.6} />
                Story video
              </button>
              <p>Photos land on this page. A story video also plays as your header for 24 hours.</p>
            </div>
          )}
          <ProfileGallery
            posts={mine}
            onOpen={(p) =>
              p.shoppable
                ? push({ type: "shop", postId: p.id })
                : push({ type: "comments", postId: p.id })
            }
          />
        </div>
      ) : seg === "archive" ? (
        isOwner ? (
          <div className="mt-4 grid grid-cols-2 gap-3 px-4">
            {closet.length === 0 && (
              <div className="col-span-2">
                <EmptyState
                  title="Empty rack"
                  body="Digitize a garment from Create. Fashion Sense outfit matching lives on each piece."
                />
              </div>
            )}
            <div className="col-span-2">
              <Button
                className="w-full"
                variant="accent"
                onClick={() => push({ type: "alchemy" })}
              >
                <Sparkles className="h-4 w-4" />
                Closet Alchemy
              </Button>
            </div>
            <SavedLooks />
            {closet.map((item) => (
              <div key={item.id} className="glass-pane overflow-hidden rounded-[22px]">
                <FashionImg src={item.imageUrl} alt={item.name} className="aspect-square w-full" />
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
                  <Button
                    size="sm"
                    variant="ghost"
                    className="mt-1 w-full"
                    onClick={() => push({ type: "dna", itemId: item.id })}
                  >
                    Garment DNA
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-5 pt-6 text-sm text-[var(--text-muted)]">
            The digital closet is private to its owner.
          </p>
        )
      ) : (
        <div className="profile-journal">
          {mine.length === 0 ? (
            <EmptyState title="Quiet journal" body="New posts land here as dated notes." />
          ) : (
            mine.map((p) => (
              <button
                key={p.id}
                type="button"
                className="profile-journal-entry"
                onClick={() => push({ type: "postTheater", postId: p.id })}
              >
                <time>{timeAgo(p.createdAt)}</time>
                <p>{p.caption || "Untitled editorial."}</p>
                {p.hashtags?.length > 0 && (
                  <p className="profile-journal-tags">
                    {p.hashtags.map((h) => `#${h}`).join(" ")}
                  </p>
                )}
              </button>
            ))
          )}
        </div>
      )}
      {isOwner && !userId && (
        <div className="px-5 pt-6">
          <ProfileLogOut />
        </div>
      )}
    </div>
  );
}

export function EditProfileScreen({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { profile, push } = useAppNav();
  const page = pageStyleOf(profile);
  const [savedFlash, setSavedFlash] = useState(false);

  async function persistPage(partial: Partial<UserProfile>) {
    if (!user) return;
    const layer = getDataLayer();
    await layer.setDoc(paths.profile(user.uid), partial);
    await layer.setDoc(paths.creator(user.uid), partial);
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1600);
  }

  return (
    <div className="edit-profile-screen">
      <div className="flex items-center justify-between px-4 pt-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-white/45">House</p>
          <h2 className="text-lg tracking-tight">Edit Profile</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="profile-ghost-btn">
          <ChevronLeft />
        </button>
      </div>

      <div className="profile-cta-row" style={{ marginTop: 22 }}>
        <button
          type="button"
          className="profile-cta"
          onClick={() => push({ type: "create", view: "story" })}
        >
          <Upload />
          Upload Story
        </button>
        <button
          type="button"
          className="profile-cta"
          onClick={() => push({ type: "create", view: "post" })}
        >
          <Sparkles />
          Create Post
        </button>
        <button
          type="button"
          className="profile-cta is-premium"
          onClick={() => push({ type: "verification", view: "paywall", tier: profile?.badge ?? "user" })}
        >
          <Gem />
          Premium
        </button>
      </div>

      <div className="profile-board" style={{ marginTop: 18 }}>
        <section className="profile-board-pane header-reel-pane" data-pane="portrait">
          <h3>Portrait</h3>
          <PortraitPicker
            photo={profile?.photoURL ?? user?.photoURL ?? ""}
            name={profile?.displayName ?? ""}
            size={88}
            onPhoto={(photoURL) => void persistPage({ photoURL })}
          />
        </section>
        <HeaderReelPicker />
        <section className="profile-board-pane">
          <h3>Profile Customization</h3>
          <div className="profile-customize-row">
            <div>
              <p className="profile-mini-label">Theme Accent</p>
              <div className="profile-swatches">
                {PAGE_ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    aria-label={a.label}
                    className={cn("profile-swatch", page.accent === a.id && "is-on")}
                    style={{ background: a.hex }}
                    onClick={() => void persistPage({ pageAccent: a.id as PageAccent })}
                  />
                ))}
              </div>
            </div>
            <div>
              <p className="profile-mini-label">Layout</p>
              <div className="profile-layout-picks">
                {PAGE_LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    aria-label={l.label}
                    className={cn("profile-mini-pick", page.layout === l.id && "is-on")}
                    onClick={() => void persistPage({ pageLayout: l.id })}
                  >
                    {l.id === "grid" ? (
                      <LayoutGrid strokeWidth={1.6} />
                    ) : l.id === "runway" ? (
                      <span className="profile-mini-runway" />
                    ) : (
                      <Columns2 strokeWidth={1.6} />
                    )}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="profile-mini-label">Banner Style</p>
              <div className="profile-banner-picks">
                {BANNER_STYLES.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    aria-label={b.label}
                    className={cn(
                      "profile-mini-pick is-banner",
                      `is-${b.id}`,
                      page.banner === b.id && "is-on",
                    )}
                    onClick={() => void persistPage({ bannerStyle: b.id as BannerStyle })}
                  />
                ))}
              </div>
            </div>
          </div>
          <div className="profile-board-foot">
            <button
              type="button"
              className="profile-cta is-quiet"
              onClick={() => push({ type: "studio" })}
            >
              <Palette />
              Open Page Studio
            </button>
            <p className="profile-saved">
              {savedFlash ? "Changes saved automatically" : "Changes save automatically"}
            </p>
          </div>
        </section>
        <VerifiedAtelier />
      </div>

      <div className="px-5 pt-4">
        <Button className="w-full" variant="outline" onClick={() => push({ type: "fashionSense" })}>
          Mode Editor
        </Button>
      </div>
    </div>
  );
}

function VerifiedAtelier() {
  const { profile, push } = useAppNav();
  const locked = verificationLockedFor(profile?.userId);
  const subscribed = subscriptionActive(profile?.verificationSubscription) && !locked;
  const live = entitledBadge(profile);
  return (
    <section className="profile-board-pane atelier-board" data-verified={subscribed ? "subscribed" : "locked"}>
      <h3>Verified</h3>
      <p className="atelier-standard">
        {subscribed
          ? identityApproved(profile?.identityVerification, live)
            ? "Subscription active. Identity approved."
            : "Subscription active. Identity approval is still required."
          : "$10/month. A mark stays off until Apple billing and identity review both clear."}
      </p>
      <div className="verified-board">
        {ATELIER_BADGES.map((b, i) => (
          <button
            key={b.id}
            type="button"
            className={cn("verified-tier", live === b.id && "is-on", !subscribed && "is-locked")}
            onClick={() =>
              push({
                type: "verification",
                view: subscribed ? "upload" : "paywall",
                tier: b.id,
              })
            }
          >
            <p>
              ({i + 1}) {b.label}
            </p>
            <VerifiedMark badge={b.id} size="lg" />
            <span>{b.kicker.replace(/ · /g, " + ")}</span>
          </button>
        ))}
      </div>
      <p className="atelier-foot">{subscribed ? "Change tier after the new documents are approved." : "Get verified — $10/month"}</p>
    </section>
  );
}

function SavedLooks() {
  const { user } = useAuth();
  const { docs } = useLiveCollection<SavedOutfit>(
    user ? paths.savedOutfits(user.uid) : null,
  );
  if (!docs.length) return null;
  return (
    <div className="col-span-2 mb-1">
      <p className="mb-2 text-[10px] uppercase tracking-[0.24em] text-[var(--text-muted)]">
        Filed matches
      </p>
      <div className="space-y-2">
        {docs.slice(0, 4).map((o) => (
          <div key={o.id} className="glass-pane rounded-2xl px-3 py-2">
            <p className="text-sm">{o.name}</p>
            <p className="text-[11px] text-[var(--text-muted)]">
              {o.occasion} · {o.weaveIndex ?? "balanced"} · {o.score}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OutfitMatchScreen({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const { user } = useAuth();
  const { profile } = useAppNav();
  const { show } = useModal();
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const item = closet.find((c) => c.id === itemId);
  const [selected, setSelected] = useState<string[]>([itemId]);
  const [prompt, setPrompt] = useState("Casual look");
  const [result, setResult] = useState<OutfitMatchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [stub, setStub] = useState(false);
  const [climateOn, setClimateOn] = useState(false);
  const [climate, setClimate] = useState<ClimateEstimate | null>(null);
  const [sonic, setSonic] = useState<SonicVibeId | "">("");
  const [radar, setRadar] = useState<ConflictRadarResult | null>(null);
  const [pendingSave, setPendingSave] = useState(false);

  useEffect(() => {
    setSelected((s) => (s.includes(itemId) ? s : [itemId, ...s]));
  }, [itemId]);

  async function toggleClimate() {
    const next = !climateOn;
    setClimateOn(next);
    if (!next) {
      setClimate(null);
      return;
    }
    const city = profile && "city" in profile ? (profile as UserProfile).city : "Paris";
    const apply = (lat?: number, lon?: number) => {
      setClimate(estimateClimate({ lat, lon, city, now: new Date() }));
    };
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => apply(pos.coords.latitude, pos.coords.longitude),
        () => apply(),
        { timeout: 4000 },
      );
    } else apply();
  }

  async function run() {
    if (!item) return;
    setBusy(true);
    try {
      const res = await apiFetch("/api/gemini/outfit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: closet,
          selectedIds: selected.length ? selected : [item.id],
          prompt,
          climate: climateOn ? climate : null,
          sonicVibe: sonic || null,
        }),
      }).then((r) => r.json());
      if (res.error && !res.description) throw new Error(res.error);
      setResult(res);
      setStub(Boolean(res.stub));
    } catch (err) {
      await show({
        title: "Fashion Sense paused",
        message: err instanceof Error ? err.message : "Could not match an outfit.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  function resultItems(): ClosetItem[] {
    if (!result) return [];
    return (result.items ?? [])
      .map((row) => closet.find((c) => c.id === row.id))
      .filter((x): x is ClosetItem => Boolean(x));
  }

  async function saveMatch() {
    if (!user || !result) return;
    const pieces = resultItems();
    const scan = detectConflicts(pieces, prompt);
    if (scan.findings.length && !pendingSave) {
      setRadar(scan);
      setPendingSave(true);
      return;
    }
    const id = uid("outfit");
    await getDataLayer().setDoc(paths.savedOutfit(user.uid, id), {
      id,
      userId: user.uid,
      name: prompt || "Untitled match",
      occasion: prompt,
      itemIds: (result.items ?? []).map((r) => r.id),
      description: result.description,
      score: result.score ?? scanScore(scan),
      weaveIndex: result.weaveIndex,
      climateBand: result.climateBand,
      sonicVibe: sonic || undefined,
      createdAt: Date.now(),
    } satisfies SavedOutfit);
    setRadar(null);
    setPendingSave(false);
    await show({
      title: "Look filed",
      message: "Saved to your private matches. Garment DNA will cite these pairings.",
      variant: "success",
    });
  }

  function applySoften() {
    if (!result) return;
    const pieces = resultItems();
    const scan = detectConflicts(pieces, prompt);
    const next = softenOutfit(pieces, closet, scan);
    setResult({
      ...result,
      items: next.map((c, idx) => ({
        id: c.id,
        role: result.items?.[idx]?.role || "Support",
        reason: `Softened · ${c.dominantHexCode} · ${c.materialComposition}`,
      })),
    });
    setRadar(detectConflicts(next, prompt));
  }

  if (!item) {
    return (
      <div className="absolute inset-0 z-50 bg-[var(--bg)] p-6">
        <EmptyState title="Piece missing" body="This closet item is no longer on the rack." />
        <Button className="mt-4" onClick={onClose}>
          Close
        </Button>
      </div>
    );
  }

  const byId = new Map(closet.map((c) => [c.id, c]));
  const palette = sonic ? sonicById(sonic) : null;

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[var(--bg)] pb-10">
      <div className="flex items-center justify-between px-4 py-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.22em] text-[var(--accent-gold)]">{GENESIS_LOCKUP}</p>
          <h2 className="text-lg">Outfit match</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close">
          <ChevronLeft />
        </button>
      </div>
      <div className="px-5">
        <FashionImg src={item.imageUrl} alt="" className="aspect-square w-full rounded-[28px]" />
        <p className="mt-3 text-sm text-[var(--text-muted)]">
          {item.name} · {item.dominantHexCode} · {item.materialComposition}
        </p>
        <p className="mt-4 text-[10px] uppercase tracking-[0.22em] text-[var(--text-muted)]">
          Multi-select closet
        </p>
        <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">
          {closet.map((c) => {
            const on = selected.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() =>
                  setSelected((s) =>
                    on ? s.filter((x) => x !== c.id) : [...s, c.id],
                  )
                }
                className={cn(
                  "w-16 shrink-0 overflow-hidden rounded-2xl border",
                  on ? "border-[var(--accent-gold)]" : "border-[var(--line)]",
                )}
              >
                <FashionImg src={c.imageUrl} alt={c.name} className="aspect-square w-full" />
              </button>
            );
          })}
        </div>
        <Input
          className="mt-4"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Occasion — gallery, rain city, black-tie…"
        />
        <button
          type="button"
          onClick={() => void toggleClimate()}
          className={cn(
            "mt-3 w-full rounded-2xl border px-3 py-3 text-left text-sm",
            climateOn ? "border-[var(--accent-teal)]" : "border-[var(--line)]",
          )}
        >
          <span className="text-[10px] uppercase tracking-[0.2em] text-[var(--text-muted)]">
            Climate Weave
          </span>
          <span className="mt-1 block">
            {climateOn
              ? climate?.label || "Reading local weather band…"
              : "Off — tap to bias breathability from time and place"}
          </span>
        </button>
        <p className="mt-4 text-[10px] uppercase tracking-[0.22em] text-[var(--text-muted)]">
          Sonic Palette
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {SONIC_PALETTES.map((s) => (
            <button
              key={s.vibe}
              type="button"
              onClick={() => setSonic(sonic === s.vibe ? "" : s.vibe)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-[11px] uppercase tracking-[0.14em]",
                sonic === s.vibe
                  ? "border-[var(--accent-gold)]"
                  : "border-[var(--line)] text-[var(--text-muted)]",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        {palette && (
          <div className="mt-3 flex items-center gap-2">
            {palette.accentHexes.map((h) => (
              <span key={h} className="h-5 w-5 rounded-full border border-white/15" style={{ background: h }} />
            ))}
            <p className="text-xs text-[var(--text-muted)]">{palette.note}</p>
          </div>
        )}
        <Button className="mt-4 w-full" disabled={busy} onClick={() => void run()}>
          {busy ? "Fashion Sense is reading your rack…" : "Generate scored looks"}
        </Button>
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          {stub ? `${GENESIS_NAME} is using basic colour rules for this one.` : GENESIS_PRIVACY_LINE}
        </p>
        {result && (
          <div className="mt-6 space-y-4">
            <div className="flex items-end justify-between">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--accent-teal)]">
                Weave {result.weaveIndex ?? "balanced"}
                {result.score != null ? ` · ${result.score}` : ""}
              </p>
            </div>
            {result.climateNote && (
              <p className="text-xs text-[var(--text-muted)]">{result.climateNote}</p>
            )}
            {result.sonicNote && (
              <p className="text-xs text-[var(--text-muted)]">{result.sonicNote}</p>
            )}
            <p className="text-[15px] leading-relaxed">{result.description}</p>
            {result.items?.map((row) => {
              const c = byId.get(row.id);
              return (
                <div key={row.id} className="flex gap-3 rounded-2xl border border-[var(--line)] p-2">
                  {c && <FashionImg src={c.imageUrl} alt="" className="h-16 w-16 rounded-xl" />}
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
            {(result.alternatives ?? []).length > 1 && (
              <div>
                <p className="text-[10px] uppercase tracking-[0.22em] text-[var(--text-muted)]">
                  Scored alternatives
                </p>
                <div className="mt-2 space-y-2">
                  {result.alternatives!.map((alt) => (
                    <button
                      key={alt.title}
                      type="button"
                      className="w-full rounded-2xl border border-[var(--line)] p-3 text-left"
                      onClick={() =>
                        setResult({
                          ...result,
                          description: alt.description,
                          items: alt.items,
                          score: alt.score,
                        })
                      }
                    >
                      <p className="text-sm">
                        {alt.title} · {alt.score}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">{alt.description}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <Button className="w-full" variant="accent" onClick={() => void saveMatch()}>
              Save match
            </Button>
          </div>
        )}
      </div>
      {radar && (
        <ConflictRadarOverlay
          radar={radar}
          onClose={() => {
            setRadar(null);
            setPendingSave(false);
          }}
          onSoften={applySoften}
          onProceed={() => void saveMatch()}
          proceedLabel="Save anyway"
        />
      )}
    </div>
  );
}

function scanScore(scan: ConflictRadarResult) {
  return scan.score;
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
              <p className="name-with-mark">
                <span className="name-with-mark-text">{c?.displayName || id}</span>
                <VerifiedMark badge={entitledBadge(c)} />
              </p>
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
        Auto follows your system appearance ({resolved} now). Dark is editorial black; light is gallery stone.
      </p>
      <InvestorDemoSwitch />
      <Button
        className="mt-8 w-full"
        variant="outline"
        onClick={() => {
          onClose();
          replayWelcomeTour();
        }}
      >
        Replay welcome tips
      </Button>
      <Button className="mt-3 w-full" variant="outline" onClick={() => push({ type: "editProfile" })}>
        Edit Profile
      </Button>
      <Button className="mt-3 w-full" variant="outline" onClick={() => push({ type: "studio" })}>
        Page Studio
      </Button>
      <Button className="mt-3 w-full" variant="outline" onClick={() => push({ type: "alchemy" })}>
        Closet Alchemy
      </Button>
      <Button className="mt-3 w-full" variant="outline" onClick={() => push({ type: "atelier" })}>
        Atelier Sync
      </Button>
      <Button className="mt-3 w-full" variant="outline" onClick={() => push({ type: "earnings" })}>
        Affiliate & earnings
      </Button>
      <button
        type="button"
        data-logout=""
        className="mt-6 w-full rounded-full border border-[#c0392b] bg-[rgba(192,57,43,0.12)] py-3 text-[12px] font-semibold uppercase tracking-[0.24em] text-[var(--danger-text)]"
        onClick={async () => {
          if (await show(LOG_OUT_CONFIRM)) await logOut(auth);
        }}
      >
        Log out
      </button>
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

const DAY = 86400000;
/** Investor demo only: sample affiliate dashboard (85% creator split). Never stored. */
function investorEarnings(): { s: AffiliateSummary; names: Record<string, string> } {
  const t = Date.now();
  return {
    s: {
      clicks: 1284, sales: 61, pending: 212.4, approved: 486.75, paid: 1320.1, currency: "USD",
      creatorSplit: 0.85, minPayout: 25,
      recent: [
        { id: "r1", productId: "d1", postId: "p1", amount: 42.5, status: "approved", at: t - DAY },
        { id: "r2", productId: "d2", postId: "p2", amount: 18.7, status: "pending", at: t - DAY * 2 },
        { id: "r3", productId: "d3", postId: "p3", amount: 63.9, status: "approved", at: t - DAY * 3 },
        { id: "r4", productId: "d4", postId: "p4", amount: 11.05, status: "pending", at: t - DAY * 5 },
      ],
    },
    names: { d1: "Ivory column dress", d2: "Charcoal merino knit", d3: "Gold-hardware loafer", d4: "Silk square scarf" },
  };
}

export function EarningsScreen({ onClose }: { onClose: () => void }) {
  const { user, investorDemo } = useAuth();
  const { push } = useAppNav();
  const { doc, ready } = useLiveDoc<AffiliateSummary>(user ? paths.earnings(user.uid) : null);
  const { doc: payout } = useLiveDoc<PayoutSettings>(user ? paths.payoutSettings(user.uid) : null);
  const { docs: posts } = useLiveCollection<Post>(paths.posts());
  const names = useMemo(() => {
    const m: Record<string, string> = {};
    for (const p of posts) if (p.userId === user?.uid) for (const t of p.productTags ?? []) m[t.id] = t.name;
    return m;
  }, [posts, user?.uid]);
  if (!ready) return <MagSpinner />;
  if (investorDemo) {
    const demo = investorEarnings();
    return <EarningsView live s={demo.s} names={demo.names} onClose={onClose} hasPayoutMethod onPayout={() => push({ type: "payoutSetup" })} />;
  }
  return (
    <EarningsView
      s={doc ?? {}}
      names={names}
      onClose={onClose}
      hasPayoutMethod={!!payout?.paypalEmail}
      onPayout={() => push({ type: "payoutSetup" })}
    />
  );
}

export function PayoutSetupScreen({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const { profile, push } = useAppNav();
  const { doc: summary } = useLiveDoc<AffiliateSummary>(user ? paths.earnings(user.uid) : null);
  const { doc: current, ready } = useLiveDoc<PayoutSettings>(user ? paths.payoutSettings(user.uid) : null);
  if (!ready || !user) return <MagSpinner />;
  return (
    <PayoutSetupView
      current={current}
      verified={identityApproved(profile?.identityVerification, profile?.badge)}
      split={summary?.creatorSplit}
      minPayout={summary?.minPayout}
      onClose={onClose}
      onVerify={() => push({ type: "verification", view: "paywall" })}
      onSave={(v) => getDataLayer().setDoc(paths.payoutSettings(user.uid), v)}
    />
  );
}

function ProfileLogOut() {
  const { auth } = useAuth();
  const { show } = useModal();
  return (
    <button
      type="button"
      data-logout=""
      className="w-full rounded-full border border-[#c0392b] bg-[rgba(192,57,43,0.12)] py-3 text-[12px] font-semibold uppercase tracking-[0.24em] text-[var(--danger-text)]"
      onClick={async () => {
        if (await show(LOG_OUT_CONFIRM)) await logOut(auth);
      }}
    >
      Log out
    </button>
  );
}
