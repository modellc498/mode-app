"use client";

import { GENESIS_UI_ENABLED } from "@/lib/feature-flags";
import { Bell, Bookmark, Heart, Maximize2, Menu, MessageCircle, Orbit, Plus, Send, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type WheelEvent } from "react";
import { Avatar, EmptyState, MagSpinner } from "@/components/Avatar";
import { FashionImg } from "@/components/FashionImg";
import { FollowSigil } from "@/components/FollowSigil";
import { VerifiedMark } from "@/components/VerifiedMark";
import { entitledBadge } from "@/lib/verification";
import { ModeWordmark } from "@/components/ModeWordmark";
import { ProfileReel } from "@/components/ProfileReel";
import { editorialCopy } from "@/lib/editorial";
import { PhotoSlot } from "@/components/PhotoSlot";
import { CommissionChip, TagPins } from "@/features/affiliate/TagPins";
import { TaggedShopSheet } from "@/features/affiliate/ShopSheet";
import { computeAura, withLookColor } from "@/lib/fashion-engine";
import { likePost } from "@/lib/like-post";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useModal } from "@/contexts/modal-context";
import { useLiveCollection, useLiveDoc } from "@/hooks/use-collection";
import { COMMISSION_RATE } from "@/lib/constants";
import { getDataLayer } from "@/lib/data-layer";
import { toggleFollow } from "@/lib/follow";
import { auraId, paths } from "@/lib/paths";
import type {
  AuraScore,
  ClosetItem,
  Comment,
  EarningsSummary,
  Post,
  Relationship,
  Story,
  UserProfile,
} from "@/lib/types";
import { cn, formatCount, timeAgo, uid } from "@/lib/utils";

export function StoryTray({
  heldAuthors,
}: {
  heldAuthors: Set<string>;
  onFollowToggle?: (targetId: string, linked: boolean) => Promise<void>;
}) {
  const { user, profile } = { ...useAuth(), ...useAppNav() };
  const { push } = useAppNav();
  const { docs: stories } = useLiveCollection<Story>(paths.stories(), [
    { type: "orderBy", field: "createdAt", dir: "desc" },
  ]);
  const { docs: rels } = useLiveCollection<Relationship>(paths.relationships());
  const { docs: creators } = useLiveCollection<UserProfile>(paths.creators());
  const railRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointer: number;
    x: number;
    y: number;
    left: number;
    lastX: number;
    lastT: number;
    vel: number;
    axis: "none" | "x" | "y";
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const inertiaRef = useRef(0);

  const following = useMemo(() => {
    const s = new Set(
      rels.filter((r) => r.followerId === user?.uid).map((r) => r.followingId),
    );
    if (user) s.add(user.uid);
    return s;
  }, [rels, user]);

  const groups = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, Story[]>();
    for (const st of stories) {
      if (st.expiresAt < now) continue;
      if (!following.has(st.userId) && !heldAuthors.has(st.userId)) continue;
      const arr = map.get(st.userId) ?? [];
      arr.push(st);
      map.set(st.userId, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.createdAt - b.createdAt);
    return map;
  }, [stories, following, heldAuthors]);

  const mine = groups.get(user?.uid ?? "") ?? [];
  const others = useMemo(() => {
    return [...groups.entries()]
      .filter(([id, list]) => id !== user?.uid && list.length > 0)
      .sort((a, b) => {
        const latest = (list: Story[]) => Math.max(...list.map((s) => s.createdAt));
        return latest(b[1]) - latest(a[1]);
      })
      .map(([id]) => id);
  }, [groups, user?.uid]);

  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    let left = rail.scrollLeft;
    let clearTimer = 0;
    let raf = 0;
    let last = performance.now();
    let pulls: number[] = [];
    const peek = 16;
    let cardW = 0;
    const place = (i: number, p: number, n: number, w: number) => {
      const max = Math.max(0, n - 1);
      const pull = Math.max(0, Math.min(max, p));
      if (pull >= i + 1) return { x: -w - 28, width: w, z: 1, spine: false };
      if (pull >= i) {
        const f = pull - i;
        return { x: -f * (w + 6), width: w, z: 100, spine: false };
      }
      const front = Math.floor(pull);
      const frac = pull - front;
      const slot = i - front;
      if (slot === 1) {
        const width = peek + frac * (w - peek);
        return { x: (1 - frac) * (w + 2), width, z: 80, spine: frac < 0.48 };
      }
      const emergeW = peek + frac * (w - peek);
      const emergeX = (1 - frac) * (w + 2);
      return {
        x: emergeX + emergeW + (slot - 2) * (peek + 1),
        width: peek,
        z: 70 - slot,
        spine: true,
      };
    };
    const step = (now: number) => {
      const nodes = [...rail.querySelectorAll<HTMLElement>("[data-story-snap]")];
      const dt = Math.min(0.034, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!cardW && nodes[0]) {
        nodes[0].style.width = "";
        cardW = nodes[0].getBoundingClientRect().width;
        if (cardW > 0) rail.dataset.stride = String(Math.round(cardW));
      }
      const stride = cardW || 1;
      const lead = rail.scrollLeft / stride;
      if (pulls.length !== nodes.length) pulls = nodes.map(() => lead);
      let moving = rail.classList.contains("is-dragging");
      if (nodes.length > 0) {
        pulls[0] = lead;
        for (let i = 1; i < nodes.length; i++) {
          const tau = 0.03 + i * 0.014;
          pulls[i] += (pulls[i - 1] - pulls[i]) * (1 - Math.exp(-dt / tau));
          if (pulls[i] > pulls[i - 1]) pulls[i] = pulls[i - 1];
        }
        const scroll = rail.scrollLeft;
        for (let i = 0; i < nodes.length; i++) {
          const slot = place(i, pulls[i], nodes.length, stride);
          const node = nodes[i];
          if (Math.abs(pulls[i] - lead) > 0.012) moving = true;
          node.style.transform = `translate3d(${(slot.x + scroll).toFixed(2)}px,0,0)`;
          node.style.width = `${slot.width.toFixed(2)}px`;
          node.style.zIndex = String(slot.z);
          node.classList.toggle("is-spine", slot.spine);
        }
      }
      raf = moving ? window.requestAnimationFrame(step) : 0;
    };
    const kick = () => {
      if (raf) return;
      last = performance.now();
      raf = window.requestAnimationFrame(step);
    };
    kick();
    const onScroll = () => {
      if (Math.abs(rail.scrollLeft - left) > 3) {
        suppressClick.current = true;
        window.clearTimeout(clearTimer);
        clearTimer = window.setTimeout(() => {
          suppressClick.current = false;
        }, 180);
      }
      left = rail.scrollLeft;
      kick();
    };
    const watch = new MutationObserver(() => {
      cardW = 0;
      pulls = [];
      kick();
    });
    watch.observe(rail, { childList: true });
    rail.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      watch.disconnect();
      rail.removeEventListener("scroll", onScroll);
      window.clearTimeout(clearTimer);
      window.cancelAnimationFrame(raf);
      window.cancelAnimationFrame(inertiaRef.current);
    };
  }, []);

  function creator(id: string) {
    if (id === user?.uid)
      return {
        displayName: profile?.displayName || "You",
        photoURL: profile?.photoURL,
      };
    return creators.find((c) => c.userId === id || c.id === id);
  }

  function openMine() {
    if (mine.length === 0 || !user) {
      push({ type: "create", view: "story" });
      return;
    }
    // Your reel first, then everyone else's, so the end of yours turns to the next house.
    // Build 30: open on the newest clip - the one the card and the profile header are looping.
    push({ type: "story", userIds: [user.uid, ...others], index: 0, mode: "full", startLatest: true });
  }

  function openBook(index: number) {
    if (others.length === 0) return;
    push({ type: "story", userIds: others, index, mode: "full" });
  }

  function snapToClosest(rail: HTMLElement) {
    const stride = Number(rail.dataset.stride) || 1;
    const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const index = Math.round(rail.scrollLeft / stride);
    const best = Math.max(0, Math.min(max, index * stride));
    rail.classList.remove("is-dragging");
    if (Math.abs(best - rail.scrollLeft) < 2) {
      rail.scrollLeft = best;
      return;
    }
    rail.scrollTo({ left: best, behavior: "smooth" });
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const rail = railRef.current;
    if (!rail) return;
    window.cancelAnimationFrame(inertiaRef.current);
    dragRef.current = {
      pointer: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      left: rail.scrollLeft,
      lastX: e.clientX,
      lastT: performance.now(),
      vel: 0,
      axis: "none",
      moved: false,
    };
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const rail = railRef.current;
    if (!drag || !rail || e.pointerId !== drag.pointer) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (drag.axis === "none") {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      drag.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
      if (drag.axis === "y") {
        dragRef.current = null;
        return;
      }
      rail.classList.add("is-dragging");
      try {
        rail.setPointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    }
    if (drag.axis !== "x") return;
    drag.moved = true;
    const now = performance.now();
    const dt = Math.max(1, now - drag.lastT);
    drag.vel = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastT = now;
    rail.scrollLeft = drag.left - dx;
    e.preventDefault();
    e.stopPropagation();
  }

  function finishDrag(e: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const rail = railRef.current;
    dragRef.current = null;
    if (!drag || !rail || e.pointerId !== drag.pointer || drag.axis !== "x") return;
    if (drag.moved) suppressClick.current = true;
    try {
      rail.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    let vel = Math.max(-42, Math.min(42, -drag.vel * 16));
    const coast = () => {
      if (Math.abs(vel) < 0.45) {
        snapToClosest(rail);
        return;
      }
      rail.scrollLeft += vel;
      vel *= 0.9;
      inertiaRef.current = window.requestAnimationFrame(coast);
    };
    inertiaRef.current = window.requestAnimationFrame(coast);
  }

  function onClickCapture(e: MouseEvent<HTMLDivElement>) {
    if (!suppressClick.current) return;
    e.preventDefault();
    e.stopPropagation();
    suppressClick.current = false;
  }

  function onWheel(e: WheelEvent<HTMLDivElement>) {
    if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) {
      e.stopPropagation();
    }
  }

  function coverFor(id: string) {
    const list = groups.get(id);
    const latest = list?.[list.length - 1];
    return {
      cover: latest?.mediaUrl,
      mediaType: latest?.mediaType,
    };
  }

  return (
    <div
      ref={railRef}
      className="story-desk story-rail"
      data-screen="stories"
      data-story-rail=""
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onClickCapture={onClickCapture}
      onWheel={onWheel}
    >
      <div className="story-link" data-story-snap="" data-story-id="yours" data-chain="0">
        <div
          role="button"
          tabIndex={0}
          className={cn("story-yours", mine.length > 0 && "has-reel")}
          data-story-id="yours"
          data-your-story={mine.length > 0 ? "live" : "empty"}
          onClick={openMine}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openMine();
            }
          }}
        >
          {user ? (
            // Same source as the profile header, on the same clock: the two always show the same frame.
            <ProfileReel userId={user.uid} person={profile} className="story-yours-media" />
          ) : null}
          <button
            type="button"
            className="story-yours-mark"
            data-slot="avatar"
            aria-label="New story"
            onClick={(e) => {
              e.stopPropagation();
              push({ type: "create", view: "story" });
            }}
          >
            <span className="story-yours-face">
              <FashionImg src={profile?.photoURL || "/looks/avery.jpg"} alt="" />
            </span>
            <Plus strokeWidth={2.2} />
          </button>
          <span className="story-yours-label">Your story</span>
        </div>
      </div>

      {others.length === 0 ? (
        <p className="story-book-empty">Follow a house to fill the issue.</p>
      ) : (
        others.map((id, index) => {
          const c = creator(id);
          const cover = coverFor(id);
          return (
            <div
              key={id}
              className="story-link"
              data-story-snap=""
              data-story-id={id}
              data-chain={index + 1}
            >
              <BookCard
                name={c?.displayName || ""}
                photo={c?.photoURL}
                {...cover}
                depth={0}
                storyId={id}
                onActivate={() => openBook(index)}
              />
            </div>
          );
        })
      )}
      <div
        className="story-rail-sizer"
        aria-hidden
        style={{ width: `calc(${Math.max(others.length, 0)} * var(--story-card, 168px) + 100%)` }}
      />
    </div>
  );
}

function BookCard({
  name,
  photo,
  cover,
  depth = 0,
  storyId,
  onActivate,
}: {
  name: string;
  photo?: string | null;
  cover?: string | null;
  mediaType?: "image" | "video";
  depth?: number;
  storyId?: string;
  onActivate: () => void;
}) {
  const portrait = photo || cover || "/looks/avery.jpg";
  return (
    <button
      type="button"
      className="story-book-card"
      data-depth={depth}
      data-story-id={storyId}
      aria-label={`${name || "Story"} — open`}
      onClick={onActivate}
    >
      <FashionImg src={portrait} alt="" className="absolute inset-0 h-full w-full" />
      <span className="story-book-veil" aria-hidden />
      <span className="story-book-curl" aria-hidden />
      <span className="story-book-ava">
        <FashionImg src={photo || portrait} alt="" />
      </span>
      <span className="story-book-name">{name}</span>
    </button>
  );
}

export function FeedTab() {
  const { user, profile } = { ...useAuth(), ...useAppNav() };
  const { push, overlays, setTab } = useAppNav();
  const bannerOn = overlays.some((o) => o.type === "story" && o.mode === "banner");
  const { docs: rels, ready: relReady } = useLiveCollection<Relationship>(
    paths.relationships(),
  );
  const { docs: posts, ready } = useLiveCollection<Post>(paths.posts(), [
    { type: "orderBy", field: "createdAt", dir: "desc" },
  ]);
  const { docs: creators } = useLiveCollection<UserProfile>(paths.creators());
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const { docs: auras } = useLiveCollection<AuraScore>(paths.auraScores());
  const following = useMemo(
    () =>
      new Set(
        rels.filter((r) => r.followerId === user?.uid).map((r) => r.followingId),
      ),
    [rels, user],
  );
  const [heldAuthors, setHeldAuthors] = useState<Set<string>>(() => new Set());
  const pinAuthor = (id: string) => {
    setHeldAuthors((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };
  const onFollowToggle = async (targetId: string, linked: boolean) => {
    if (!user) return;
    pinAuthor(targetId);
    await toggleFollow({
      me: user.uid,
      target: targetId,
      linked,
      fromName: profile?.displayName,
      fromPhoto: profile?.photoURL,
    });
  };
  const feed = useMemo(
    () =>
      posts.filter(
        (p) =>
          p.userId === user?.uid ||
          following.has(p.userId) ||
          heldAuthors.has(p.userId),
      ),
    [posts, following, heldAuthors, user],
  );

  useEffect(() => {
    if (!user || !closet.length) return;
    for (const post of feed.slice(0, 12)) {
      const id = auraId(post.id, user.uid);
      const existing = auras.find((a) => a.id === id);
      if (existing && Date.now() - existing.updatedAt < 60_000) continue;
      // Fill a missing lookHex from the photo on-device before scoring.
      void withLookColor(post).then((p) => getDataLayer().setDoc(paths.auraScore(id), computeAura(p, closet, user.uid)));
    }
  }, [user, closet, feed, auras]);

  if (!ready || !relReady) return <MagSpinner />;

  return (
    <div className={cn("feed-issue", bannerOn && "is-banner")}>
      <header className="desk-masthead relative z-10">
        <div className="desk-masthead-lockup">
          <h1 className="desk-wordmark">
            <ModeWordmark size="lg" variant="type" />
          </h1>
          <p className="desk-kicker">Fashion. Culture. Moment.</p>
        </div>
        <div className="desk-masthead-tools">
          {GENESIS_UI_ENABLED && (
            <button type="button" className="desk-tool" onClick={() => setTab("genesis")} aria-label="Talk to Genesis">
              <Orbit strokeWidth={1.5} />
            </button>
          )}
          <button
            type="button"
            className="desk-tool"
            onClick={() => setTab("inbox")}
            aria-label="Notifications"
          >
            <Bell strokeWidth={1.5} />
          </button>
          <button
            type="button"
            className="desk-tool"
            onClick={() => push({ type: "settings" })}
            aria-label="Menu"
          >
            <Menu strokeWidth={1.5} />
          </button>
        </div>
      </header>
      {bannerOn ? (
        <div className="story-banner-pin">
          <div id="story-banner-slot" className="story-banner-slot" />
        </div>
      ) : (
        <StoryTray heldAuthors={heldAuthors} onFollowToggle={onFollowToggle} />
      )}
      {feed.length === 0 ? (
        <EmptyState
          title="A quiet issue"
          body="Follow houses in Explore or onboarding. The desk only prints people you follow."
        />
      ) : (
        <div className="editorial-stack mag-stack px-4 pt-1">
          {feed.map((post, index) => {
            const author =
              creators.find((c) => c.userId === post.userId) ??
              (post.userId === user?.uid ? profile : null);
            const shared = {
              post,
              author,
              me: user?.uid ?? "",
              onOpenShop: () => push({ type: "shop", postId: post.id }),
              onOpenUser: () => push({ type: "user", userId: post.userId }),
              onTheater: () => push({ type: "postTheater", postId: post.id }),
              onAlchemy: () => push({ type: "alchemy", postId: post.id }),
              onComments: () => push({ type: "comments", postId: post.id }),
              following: following.has(post.userId),
              onFollowToggle: () => onFollowToggle(post.userId, following.has(post.userId)),
              onLike: async () => {
                if (!user) return;
                await likePost(post, user, profile);
              },
            };
            return index % 2 === 1 ? (
              <MagCard key={post.id} index={index} {...shared} />
            ) : (
              <PhotoPost key={post.id} {...shared} />
            );
          })}
        </div>
      )}
    </div>
  );
}

function ShareMark() {
  return (
    <svg viewBox="0 0 24 24" className="post-share-mark" aria-hidden>
      <circle cx="6.5" cy="12" r="2.1" />
      <circle cx="17.5" cy="6.2" r="2.1" />
      <circle cx="17.5" cy="17.8" r="2.1" />
      <path d="M8.4 11.1 15.4 7.4M8.4 12.9 15.4 16.6" />
    </svg>
  );
}

async function shareEditorial(post: Post, name?: string) {
  const url = `${window.location.origin}/?look=${post.id}`;
  const title = name || "MODE";
  try {
    if (navigator.share) {
      await navigator.share({ title, text: post.caption, url });
      return;
    }
    await navigator.clipboard.writeText(url);
  } catch {
    /* dismissed */
  }
}

const MAG_KICKERS = ["EDITOR'S PICK", "TREND STORY", "HOUSE NOTE", "LOOK SPOTLIGHT"];

type CardProps = {
  post: Post;
  index?: number;
  author: Partial<UserProfile> | null;
  me: string;
  onOpenShop: () => void;
  onOpenUser: () => void;
  onTheater: () => void;
  onAlchemy: () => void;
  onComments: () => void;
  onLike: () => Promise<void>;
  following: boolean;
  onFollowToggle: () => Promise<void>;
};

function PhotoPost({
  post,
  author,
  me,
  onOpenShop,
  onOpenUser,
  onTheater,
  onAlchemy,
  onComments,
  onLike,
  following,
  onFollowToggle,
}: CardProps) {
  const liked = post.likes?.includes(me);
  return (
    <article className="editorial-page">
      <div className="editorial-byline">
        <button type="button" onClick={onOpenUser} className="editorial-byline-open">
          <Avatar src={author?.photoURL} name={author?.displayName || "Editor"} size={36} />
          <div className="min-w-0 flex-1 text-left">
            <p className="name-with-mark font-[family-name:var(--font-display)] text-xl leading-none tracking-tight">
              <span className="name-with-mark-text">{author?.displayName}</span>
              <VerifiedMark badge={entitledBadge(author)} />
            </p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.22em] text-[var(--text-muted)]">
              @{author?.handle} · {timeAgo(post.createdAt)}
            </p>
          </div>
        </button>
        {post.userId !== me && <FollowSigil linked={following} onToggle={onFollowToggle} />}
      </div>
      <PhotoSlot
        post={post}
        className="editorial-crop"
        onLike={onLike}
        overlay={
          <>
            {!!post.productTags?.length && (
              <>
                <CommissionChip className="absolute left-3 top-3 z-[3]" />
                <TagPins tags={post.productTags} onPin={onOpenShop} />
              </>
            )}
            <button type="button" className="post-expand" onClick={onTheater} aria-label="Open fullscreen">
              <Maximize2 />
            </button>
            <button
              type="button"
              className="post-expand"
              style={{ top: 48 }}
              onClick={onAlchemy}
              aria-label="Closet Alchemy"
            >
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M12 3.5 13.8 8.8 19.5 9.2 15.2 12.8 16.6 18.4 12 15.7 7.4 18.4 8.8 12.8 4.5 9.2 10.2 8.8Z" />
              </svg>
            </button>
            <div className="post-metrics">
              <p>
                <span>{formatCount(post.likes?.length ?? 0)}</span>
                <i />
                <span>{formatCount(post.comments?.length ?? 0)}</span>
              </p>
              <button type="button" onClick={() => void shareEditorial(post, author?.displayName)}>
                <ShareMark />
                Share
              </button>
            </div>
          </>
        }
      >
        <FashionImg src={post.imageUrl} alt="" className="h-full w-full" />
      </PhotoSlot>
      <div className="editorial-footer">
        <p className="text-[15px] leading-relaxed">
          <span className="mr-2 font-medium">{author?.displayName}</span>
          {post.caption}
        </p>
        {post.hashtags?.length > 0 && (
          <p className="mt-1 text-xs text-[var(--accent-teal)]">
            {post.hashtags.map((h) => `#${h}`).join(" ")}
          </p>
        )}
        <span className="mag-shops">
          <button type="button" className="mag-shop" onClick={() => void onComments()}>
            Notes
          </button>
          {(post.shoppable || !!post.productTags?.length) && (
            <button type="button" className="mag-shop" onClick={onOpenShop}>
              Shop the page
            </button>
          )}
        </span>
        {liked && <span className="sr-only">Liked</span>}
      </div>
    </article>
  );
}

function MagCard({
  post,
  index = 0,
  author,
  me,
  onOpenShop,
  onOpenUser,
  onTheater,
  onAlchemy,
  onComments,
  onLike,
  following,
  onFollowToggle,
}: {
  post: Post;
  index?: number;
  author: Partial<UserProfile> | null;
  me: string;
  onOpenShop: () => void;
  onOpenUser: () => void;
  onTheater: () => void;
  onAlchemy: () => void;
  onComments: () => void;
  onLike: () => Promise<void>;
  following: boolean;
  onFollowToggle: () => Promise<void>;
}) {
  const liked = post.likes?.includes(me);
  const copy = editorialCopy(post);
  const kicker = MAG_KICKERS[index % MAG_KICKERS.length];

  return (
    <article className="mag-card">
      <div className="mag-copy">
        <p className="mag-kicker">
          {kicker} <span>· {timeAgo(post.createdAt)}</span>
        </p>
        <h2>{copy.title}</h2>
        {copy.dek ? <p className="mag-dek">{copy.dek}</p> : null}
        <button type="button" className="mag-discover" onClick={onTheater}>
          Discover →
        </button>
        <div className="mag-actions">
          <button type="button" onClick={() => void onLike()} aria-label="Like">
            <Heart fill={liked ? "currentColor" : "none"} />
            {formatCount(post.likes?.length ?? 0)}
          </button>
          <button type="button" onClick={onComments} aria-label="Comments">
            <MessageCircle />
            {formatCount(post.comments?.length ?? 0)}
          </button>
          <button type="button" onClick={() => void shareEditorial(post, author?.displayName)} aria-label="Save">
            <Bookmark />
          </button>
          {post.userId !== me && (
            <FollowSigil linked={following} onToggle={onFollowToggle} />
          )}
        </div>
        <button type="button" className="mag-byline name-with-mark" onClick={onOpenUser}>
          <span className="name-with-mark-text">{author?.displayName}</span>
          <VerifiedMark badge={entitledBadge(author)} />
        </button>
        {(post.shoppable || !!post.productTags?.length) && (
          <span className="mag-shops">
            <button type="button" className="mag-shop" onClick={onOpenShop}>
              Shop the page
            </button>
            <button type="button" className="mag-shop" onClick={onAlchemy}>
              Closet alchemy
            </button>
          </span>
        )}
      </div>
      <PhotoSlot post={post} className="mag-thumb" onLike={onLike}>
        <FashionImg src={post.imageUrl} alt="" className="h-full w-full" />
      </PhotoSlot>
    </article>
  );
}

export function PostTheater({ postId, onClose }: { postId: string; onClose: () => void }) {
  const { docs } = useLiveCollection<Post>(paths.posts());
  const { docs: creators } = useLiveCollection<UserProfile>(paths.creators());
  const { user, profile } = { ...useAuth(), ...useAppNav() };
  const post = docs.find((p) => p.id === postId);
  const author = creators.find((c) => c.userId === post?.userId);
  const startY = useRef<number | null>(null);
  if (!post) return null;
  return (
    <div
      className="post-theater"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest(".photo-slot")) return;
        startY.current = e.clientY;
      }}
      onPointerUp={(e) => {
        if (startY.current == null) return;
        if (e.clientY - startY.current > 72) onClose();
        startY.current = null;
      }}
    >
      <button type="button" className="post-theater-close" onClick={onClose} aria-label="Close">
        <X />
      </button>
      <PhotoSlot
        post={post}
        className="post-theater-slot"
        onLike={user ? () => likePost(post, user, profile) : undefined}
      >
        <FashionImg src={post.imageUrl} alt="" className="post-theater-frame" />
      </PhotoSlot>
      <div className="post-theater-meta">
        <p className="name-with-mark">
          <span className="name-with-mark-text">{author?.displayName || "House"}</span>
          <VerifiedMark badge={entitledBadge(author)} />
          <span>
            {formatCount(post.likes?.length ?? 0)} · {formatCount(post.comments?.length ?? 0)}
          </span>
        </p>
        {user && (
          <button type="button" onClick={() => void shareEditorial(post, author?.displayName)}>
            <ShareMark />
            Share
          </button>
        )}
      </div>
    </div>
  );
}

export function CommentsSheet({ postId, onClose }: { postId: string; onClose: () => void }) {
  const { user } = useAuth();
  const { profile } = useAppNav();
  const { doc } = useLiveDocPost(postId);
  const [text, setText] = useState("");

  async function send() {
    if (!user || !doc || !text.trim()) return;
    const comment: Comment = {
      id: uid("c"),
      userId: user.uid,
      userName: profile?.displayName || "You",
      userPhoto: profile?.photoURL || "",
      text: text.trim(),
      createdAt: Date.now(),
    };
    await getDataLayer().setDoc(paths.post(postId), {
      comments: [...(doc.comments ?? []), comment],
    });
    if (doc.userId !== user.uid) {
      await getDataLayer().addDoc(paths.notifications(doc.userId), {
        type: "comment",
        fromUserId: user.uid,
        fromName: comment.userName,
        fromPhoto: comment.userPhoto,
        text: "commented on your editorial",
        postId,
        createdAt: Date.now(),
        read: false,
      });
    }
    setText("");
  }

  return (
    <BottomSheet open onClose={onClose} title="Notes">
      <div className="max-h-[50vh] space-y-3 overflow-y-auto">
        {(doc?.comments ?? []).length === 0 && (
          <p className="text-sm text-[var(--text-muted)]">No notes yet. Be the first margin scribble.</p>
        )}
        {(doc?.comments ?? []).map((c) => (
          <div key={c.id} className="flex gap-3">
            <Avatar src={c.userPhoto} name={c.userName} size={32} />
            <div>
              <p className="text-sm">
                <span className="font-medium">{c.userName}</span>{" "}
                <span className="text-[var(--text-muted)]">{c.text}</span>
              </p>
              <p className="text-[10px] text-[var(--text-muted)]">{timeAgo(c.createdAt)}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <Input
          value={text}
          placeholder="Write a note…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void send()}
        />
        <Button size="icon" onClick={() => void send()} aria-label="Send">
          <Send className="h-4 w-4" />
        </Button>
      </div>
    </BottomSheet>
  );
}

function useLiveDocPost(id: string) {
  const { docs } = useLiveCollection<Post>(paths.posts());
  return { doc: docs.find((p) => p.id === id) };
}

export function ShopSheet({ postId, onClose }: { postId: string; onClose: () => void }) {
  const { user } = useAuth();
  const { show } = useModal();
  const { docs } = useLiveCollection<Post>(paths.posts());
  const { doc: earnings } = useLiveDoc<EarningsSummary>(
    user ? paths.earnings(user.uid) : null,
  );
  const { docs: creators } = useLiveCollection<UserProfile>(paths.creators());
  const post = docs.find((p) => p.id === postId);
  const tag = post?.shoppable;
  if (post?.productTags?.length) {
    const poster = creators.find((c) => c.userId === post.userId);
    return <TaggedShopSheet post={post} posterName={poster?.handle || poster?.displayName || "creator"} onClose={onClose} />;
  }
  if (!tag) return null;

  async function shop() {
    if (!tag || !user) return;
    const layer = getDataLayer();
    const cur = earnings;
    const price = Number(String(tag.priceLabel).replace(/[^0-9.]/g, "")) || 100;
    const amount = Math.round(price * COMMISSION_RATE * 100) / 100;
    await layer.setDoc(paths.earnings(user.uid), {
      totalClicks: (cur?.totalClicks ?? 0) + 1,
      estimatedCommission: Math.round(((cur?.estimatedCommission ?? 0) + amount) * 100) / 100,
      currency: "USD",
      events: [
        { id: uid("e"), label: tag.label, amount, at: Date.now() },
        ...(cur?.events ?? []),
      ].slice(0, 40),
    });
    onClose();
    await show({
      title: "Affiliate click filed",
      message: `${tag.label} · estimated commission $${amount.toFixed(2)} is on your earnings page.`,
      variant: "success",
    });
    window.open(tag.sourcingUrl, "_blank", "noopener,noreferrer");
  }

  return (
    <BottomSheet open onClose={onClose} title="Shop the page">
      <p className="text-lg">{tag.label}</p>
      <p className="mt-1 text-sm text-[var(--text-muted)]">{tag.priceLabel} · partner boutique</p>
      <Button className="mt-5 w-full" variant="accent" onClick={() => void shop()}>
        Shop Now
      </Button>
      <p className="mt-3 text-[11px] text-[var(--text-muted)]">
        Affiliate link. Clicks accrue on your earnings dashboard.
      </p>
    </BottomSheet>
  );
}

