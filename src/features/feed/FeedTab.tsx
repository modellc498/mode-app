"use client";

import { CircleDot, Heart, MessageCircle, Plus, Send, ShoppingBag, Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Avatar, EmptyState, MagSpinner } from "@/components/Avatar";
import { FashionImg } from "@/components/FashionImg";
import { FollowSigil } from "@/components/FollowSigil";
import { ModeWordmark } from "@/components/ModeWordmark";
import { SyncedStoryMedia } from "@/components/SyncedStoryMedia";
import { ColorScanner } from "@/components/ColorScanner";
import { computeAura } from "@/lib/fashion-engine";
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
import { cn, timeAgo, uid } from "@/lib/utils";

function StoryGhostLayer() {
  const { user } = useAuth();
  const { docs: stories } = useLiveCollection<Story>(paths.stories());
  const { docs: rels } = useLiveCollection<Relationship>(paths.relationships());
  const following = useMemo(() => {
    const s = new Set(
      rels.filter((r) => r.followerId === user?.uid).map((r) => r.followingId),
    );
    if (user) s.add(user.uid);
    return s;
  }, [rels, user]);
  const lead = useMemo(() => {
    const now = Date.now();
    return stories.find(
      (st) =>
        st.expiresAt > now &&
        following.has(st.userId) &&
        st.mediaType === "video" &&
        st.userId !== user?.uid,
    ) ?? stories.find((st) => st.expiresAt > now && following.has(st.userId));
  }, [stories, following, user]);
  if (!lead) return null;
  return (
    <div className="ghost-layer pointer-events-none absolute inset-x-0 top-0 z-0 h-[360px] overflow-hidden opacity-[0.18]">
      <SyncedStoryMedia userId={lead.userId} className="absolute inset-0" />
    </div>
  );
}

const BOOK_TURN_MS = 680;
const STACK_SIZE = 4;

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
  const [deckIndex, setDeckIndex] = useState(0);
  const [flip, setFlip] = useState<"idle" | "next" | "prev">("idle");
  const flipping = useRef(false);
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const dragged = useRef(false);
  const captured = useRef(false);
  const turnTimer = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (deckIndex > Math.max(0, others.length - 1)) {
      setDeckIndex(Math.max(0, others.length - 1));
    }
  }, [deckIndex, others.length]);

  useEffect(
    () => () => {
      if (turnTimer.current != null) window.clearTimeout(turnTimer.current);
      flipping.current = false;
    },
    [],
  );

  useEffect(() => {
    if (flip === "idle") return;
    const safety = window.setTimeout(() => {
      flipping.current = false;
      setFlip("idle");
    }, BOOK_TURN_MS + 180);
    return () => window.clearTimeout(safety);
  }, [flip]);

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
    push({ type: "story", userIds: [user.uid], index: 0, mode: "full" });
  }

  function openBook(index: number) {
    if (others.length === 0) return;
    push({ type: "story", userIds: others, index, mode: "full" });
  }

  function turn(dir: 1 | -1) {
    if (flipping.current) return;
    const next = deckIndex + dir;
    if (next < 0 || next >= others.length) return;
    flipping.current = true;
    dragged.current = true;
    setFlip(dir === 1 ? "next" : "prev");
    if (turnTimer.current != null) window.clearTimeout(turnTimer.current);
    turnTimer.current = window.setTimeout(() => {
      setDeckIndex(next);
      setFlip("idle");
      flipping.current = false;
      dragged.current = false;
      turnTimer.current = null;
    }, BOOK_TURN_MS);
  }

  function releasePointer(target: HTMLElement, pointerId: number) {
    if (!captured.current) return;
    captured.current = false;
    try {
      target.releasePointerCapture(pointerId);
    } catch {
      /* already released */
    }
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (flipping.current || e.button !== 0) return;
    startX.current = e.clientX;
    startY.current = e.clientY;
    dragged.current = false;
    captured.current = false;
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (startX.current == null) return;
    const dx = e.clientX - startX.current;
    const dy = e.clientY - (startY.current ?? e.clientY);
    if (!dragged.current && Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy)) {
      dragged.current = true;
      captured.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (dragged.current) e.preventDefault();
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const originX = startX.current;
    startX.current = null;
    startY.current = null;
    releasePointer(e.currentTarget, e.pointerId);
    if (flipping.current || originX == null) return;
    const dx = e.clientX - originX;
    if (dx < -36) turn(1);
    else if (dx > 36) turn(-1);
    else dragged.current = false;
  }

  function onPointerCancel(e: PointerEvent<HTMLDivElement>) {
    startX.current = null;
    startY.current = null;
    releasePointer(e.currentTarget, e.pointerId);
  }

  function activateCard(depth: number) {
    if (flipping.current || dragged.current) return;
    if (depth === 0) openBook(deckIndex);
    else if (depth === 1) turn(1);
    else setDeckIndex(deckIndex + depth);
  }

  const stackIds = others.slice(deckIndex, deckIndex + STACK_SIZE);
  const incomingPrev = flip === "prev" ? others[deckIndex - 1] : undefined;

  function coverFor(id: string) {
    const list = groups.get(id);
    const latest = list?.[list.length - 1];
    return {
      cover: latest?.mediaUrl,
      mediaType: latest?.mediaType,
    };
  }

  return (
    <div className="story-desk">
      <button type="button" className="story-yours" onClick={openMine}>
        <span className="story-yours-mark" aria-hidden>
          <Plus strokeWidth={1.4} />
        </span>
        <span className="story-yours-label">Your story</span>
      </button>

      {others.length === 0 ? (
        <p className="story-book-empty">Follow a house to fill the issue.</p>
      ) : (
        <div
          ref={stageRef}
          className={cn(
            "story-book-stage",
            flip === "next" && "is-next",
            flip === "prev" && "is-prev",
          )}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          {incomingPrev && (
            <BookCard
              key={`in-${incomingPrev}`}
              userId={incomingPrev}
              name={creator(incomingPrev)?.displayName || ""}
              photo={creator(incomingPrev)?.photoURL}
              {...coverFor(incomingPrev)}
              live
              incoming
              onActivate={() => undefined}
            />
          )}
          {stackIds.map((id, i) => {
            const c = creator(id);
            return (
              <BookCard
                key={id}
                userId={id}
                name={c?.displayName || ""}
                photo={c?.photoURL}
                {...coverFor(id)}
                depth={i}
                live={i === 0}
                onActivate={() => activateCard(i)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function BookCard({
  userId,
  name,
  photo,
  cover,
  mediaType,
  depth = 0,
  live,
  incoming,
  onActivate,
}: {
  userId: string;
  name: string;
  photo?: string | null;
  cover?: string | null;
  mediaType?: "image" | "video";
  depth?: number;
  live?: boolean;
  incoming?: boolean;
  onActivate: () => void;
}) {
  const still = cover || photo || "/looks/avery.jpg";
  return (
    <button
      type="button"
      className={cn("story-book-card", incoming && "is-incoming")}
      data-depth={incoming ? "in" : depth}
      aria-label={`${name || "Story"} — ${live ? "open" : "turn to"}`}
      onClick={onActivate}
    >
      {live ? (
        <SyncedStoryMedia
          userId={userId}
          fallback={photo}
          className="absolute inset-0"
        />
      ) : mediaType === "video" && cover ? (
        <video
          src={cover}
          muted
          playsInline
          preload="metadata"
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <FashionImg src={still} alt="" className="absolute inset-0 h-full w-full" />
      )}
      <span className="story-book-veil" aria-hidden />
      <span className="story-book-curl" aria-hidden />
      <span className="story-book-ava">
        <FashionImg src={photo || still} alt="" />
      </span>
      <span className="story-book-name">{name}</span>
    </button>
  );
}

export function FeedTab() {
  const { user, profile } = { ...useAuth(), ...useAppNav() };
  const { push, overlays } = useAppNav();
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
      const next = computeAura(post, closet, user.uid);
      void getDataLayer().setDoc(paths.auraScore(id), next);
    }
  }, [user, closet, feed, auras]);

  if (!ready || !relReady) return <MagSpinner />;

  return (
    <div className={cn("feed-issue", bannerOn && "is-banner")}>
      {!bannerOn && <StoryGhostLayer />}
      <div className={bannerOn ? "story-banner-pin" : undefined}>
        <header className="desk-masthead relative z-10">
          <h1 className="desk-wordmark">
            <ModeWordmark size="md" />
          </h1>
        </header>
        {bannerOn ? (
          <div id="story-banner-slot" className="story-banner-slot" />
        ) : (
          <StoryTray heldAuthors={heldAuthors} onFollowToggle={onFollowToggle} />
        )}
      </div>
      {feed.length === 0 ? (
        <EmptyState
          title="A quiet issue"
          body="Follow houses in Explore or onboarding. The desk only prints people you follow."
        />
      ) : (
        <div className="editorial-stack px-4 pt-3">
          {feed.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              author={
                creators.find((c) => c.userId === post.userId) ??
                (post.userId === user?.uid ? profile : null)
              }
              me={user?.uid ?? ""}
              myName={profile?.displayName || "You"}
              myPhoto={profile?.photoURL || "/mode-logo.png"}
              auraScore={
                auras.find((a) => a.id === auraId(post.id, user?.uid ?? ""))?.score
              }
              onOpenShop={() => push({ type: "shop", postId: post.id })}
              onOpenUser={() => push({ type: "user", userId: post.userId })}
              onComments={() => push({ type: "comments", postId: post.id })}
              onAlchemy={() => push({ type: "alchemy", postId: post.id })}
              onAura={() => push({ type: "aura", postId: post.id })}
              following={following.has(post.userId)}
              onFollowToggle={() => onFollowToggle(post.userId, following.has(post.userId))}
              onLike={async () => {
                if (!user) return;
                const likes = post.likes?.includes(user.uid)
                  ? post.likes.filter((x) => x !== user.uid)
                  : [...(post.likes ?? []), user.uid];
                await getDataLayer().setDoc(paths.post(post.id), { likes });
                if (!post.likes?.includes(user.uid) && post.userId !== user.uid) {
                  await getDataLayer().addDoc(paths.notifications(post.userId), {
                    type: "like",
                    fromUserId: user.uid,
                    fromName: profile?.displayName || "Someone",
                    fromPhoto: profile?.photoURL || "/mode-logo.png",
                    text: "liked your editorial",
                    postId: post.id,
                    createdAt: Date.now(),
                    read: false,
                  });
                }
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PostCard({
  post,
  author,
  me,
  myName,
  myPhoto,
  auraScore,
  onOpenShop,
  onOpenUser,
  onComments,
  onAlchemy,
  onAura,
  onLike,
  following,
  onFollowToggle,
}: {
  post: Post;
  author: Partial<UserProfile> | null;
  me: string;
  myName: string;
  myPhoto: string;
  auraScore?: number;
  onOpenShop: () => void;
  onOpenUser: () => void;
  onComments: () => void;
  onAlchemy: () => void;
  onAura: () => void;
  onLike: () => Promise<void>;
  following: boolean;
  onFollowToggle: () => Promise<void>;
}) {
  const liked = post.likes?.includes(me);
  const [showDots, setShowDots] = useState(false);
  void myName;
  void myPhoto;
  return (
    <article className="editorial-page">
      <div className="editorial-byline">
        <button type="button" onClick={onOpenUser} className="editorial-byline-open">
          <Avatar src={author?.photoURL} name={author?.displayName || "Editor"} size={36} />
          <div className="min-w-0 flex-1 text-left">
            <p className="truncate font-[family-name:var(--font-display)] text-xl leading-none tracking-tight">
              {author?.displayName}
            </p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.22em] text-[var(--text-muted)]">
              @{author?.handle} · {timeAgo(post.createdAt)}
            </p>
          </div>
        </button>
        {post.userId !== me && (
          <FollowSigil linked={following} onToggle={onFollowToggle} />
        )}
      </div>
      <div className="editorial-crop">
        <FashionImg src={post.imageUrl} alt="" className="h-full w-full" />
        <ColorScanner
          imageUrl={post.imageUrl}
          seed={post.scanHexes}
          lookHex={post.lookHex}
          enabled={showDots}
        />
        {auraScore != null && (
          <button
            type="button"
            onClick={onAura}
            className="absolute right-3 top-3 z-10 flex h-11 min-w-11 items-center justify-center rounded-full border border-white/25 bg-black/50 px-2.5 font-[family-name:var(--font-display)] text-lg leading-none text-white backdrop-blur-md"
            aria-label={`Aura match ${auraScore}`}
          >
            {auraScore}
          </button>
        )}
      </div>
      <div className="editorial-footer">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => void onLike()} aria-label="Like">
            <Heart
              className={cn("h-5 w-5", liked && "fill-[var(--accent-magenta)] text-[var(--accent-magenta)]")}
            />
          </button>
          <button type="button" onClick={onComments} aria-label="Comments">
            <MessageCircle className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setShowDots((v) => !v)}
            aria-label={showDots ? "Hide color dots" : "Show color dots"}
            aria-pressed={showDots}
            className={cn(showDots ? "text-[var(--accent-teal)]" : "text-[var(--text-muted)]")}
          >
            <CircleDot className="h-5 w-5" />
          </button>
          <button type="button" onClick={onAlchemy} aria-label="Recreate" className="text-[var(--accent-gold)]">
            <Sparkles className="h-5 w-5" />
          </button>
          {post.shoppable && (
            <button
              type="button"
              onClick={onOpenShop}
              className="ml-auto inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.2em] text-[var(--accent-gold)]"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              Shop
            </button>
          )}
        </div>
        <p className="mt-2 text-xs text-[var(--text-muted)]">
          {post.likes?.length ?? 0} likes · {post.comments?.length ?? 0} notes
        </p>
        <p className="mt-2 text-[15px] leading-relaxed">
          <span className="mr-2 font-medium">{author?.displayName}</span>
          {post.caption}
        </p>
        {post.hashtags?.length > 0 && (
          <p className="mt-1 text-xs text-[var(--accent-teal)]">
            {post.hashtags.map((h) => `#${h}`).join(" ")}
          </p>
        )}
      </div>
    </article>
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
      userPhoto: profile?.photoURL || "/mode-logo.png",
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
  const post = docs.find((p) => p.id === postId);
  const tag = post?.shoppable;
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

