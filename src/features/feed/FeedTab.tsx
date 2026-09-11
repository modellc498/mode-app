"use client";

import { Heart, MessageCircle, Send, ShoppingBag, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Avatar, EmptyState, MagSpinner } from "@/components/Avatar";
import { FashionImg } from "@/components/FashionImg";
import { ModeMark } from "@/components/ModeMark";
import { ModeWordmark } from "@/components/ModeWordmark";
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
    <div className="ghost-layer pointer-events-none absolute inset-x-0 top-0 z-0 h-[340px] overflow-hidden opacity-[0.22]">
      {lead.mediaType === "video" ? (
        <video
          src={lead.mediaUrl}
          className="h-full w-full object-cover"
          muted
          loop
          playsInline
          autoPlay
        />
      ) : (
        <FashionImg src={lead.mediaUrl} alt="" className="h-full w-full" />
      )}
    </div>
  );
}

export function StoryTray() {
  const { user, profile } = { ...useAuth(), ...useAppNav() };
  const { push } = useAppNav();
  const { docs: stories } = useLiveCollection<Story>(paths.stories(), [
    { type: "orderBy", field: "createdAt", dir: "desc" },
  ]);
  const { docs: rels } = useLiveCollection<Relationship>(paths.relationships());
  const { docs: creators } = useLiveCollection<UserProfile>(paths.creators());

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
      if (!following.has(st.userId)) continue;
      const arr = map.get(st.userId) ?? [];
      arr.push(st);
      map.set(st.userId, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.createdAt - b.createdAt);
    const ids = [...map.keys()].sort((a, b) => {
      if (a === user?.uid) return -1;
      if (b === user?.uid) return 1;
      const au = map.get(a)?.some((s) => !s.viewedBy?.includes(user?.uid ?? "")) ? 0 : 1;
      const bu = map.get(b)?.some((s) => !s.viewedBy?.includes(user?.uid ?? "")) ? 0 : 1;
      return au - bu;
    });
    return { ids, map };
  }, [stories, following, user]);

  const orderedIds = useMemo(() => {
    const rest = groups.ids.filter((id) => id !== user?.uid);
    return user ? [user.uid, ...rest] : rest;
  }, [groups.ids, user]);

  function creator(id: string) {
    if (id === user?.uid)
      return {
        displayName: profile?.displayName || "You",
        photoURL: profile?.photoURL,
      };
    return creators.find((c) => c.userId === id || c.id === id);
  }

  return (
    <div className="no-scrollbar flex gap-3 overflow-x-auto px-4 pb-2 pt-3">
      {orderedIds.map((id) => {
        const list = groups.map.get(id) ?? [];
        const c = creator(id);
        const unread =
          id !== user?.uid &&
          list.some((s) => !s.viewedBy?.includes(user?.uid ?? ""));
        const lead = list[0];
        const cover = lead?.mediaUrl || c?.photoURL || "/mode-mark.png";
        const isYou = id === user?.uid;
        return (
          <button
            key={id}
            type="button"
            className="w-[108px] shrink-0 text-left"
            onClick={() => {
              if (isYou && list.length === 0) {
                push({ type: "create", view: "story" });
                return;
              }
              const withStories = orderedIds.filter(
                (x) => (groups.map.get(x) ?? []).length > 0,
              );
              const idx = Math.max(0, withStories.indexOf(id));
              push({ type: "story", userIds: withStories, index: idx });
            }}
          >
            <div className="relative aspect-square overflow-hidden rounded-[22px] bg-[var(--bg-elevated)]">
              {lead?.mediaType === "video" ? (
                <video
                  src={lead.mediaUrl}
                  className="h-full w-full object-cover"
                  muted
                  loop
                  playsInline
                  autoPlay
                />
              ) : (
                <FashionImg src={cover} alt="" className="h-full w-full" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 to-transparent" />
              <span className="absolute left-2 top-2">
                <Avatar
                  src={c?.photoURL}
                  name={c?.displayName || "You"}
                  size={28}
                  unread={unread}
                />
              </span>
              <span className="absolute bottom-2 left-2 right-2 truncate text-[10px] uppercase tracking-[0.14em] text-white">
                {isYou ? "Your Story" : c?.displayName?.split(" ")[0]}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function FeedTab() {
  const { user, profile } = { ...useAuth(), ...useAppNav() };
  const { push } = useAppNav();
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
  const feed = useMemo(
    () =>
      posts.filter(
        (p) => p.userId === user?.uid || following.has(p.userId),
      ),
    [posts, following, user],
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
    <div className="relative pb-28">
      <StoryGhostLayer />
      <header className="relative z-10 flex items-center justify-between px-5 pb-1 pt-4">
        <div>
          <ModeWordmark size="sm" />
          <h1 className="mt-1 font-[family-name:var(--font-display)] text-2xl tracking-[0.16em]">
            The Desk
          </h1>
        </div>
        <ModeMark size={44} className="h-11 w-11" />
      </header>
      <div className="relative z-10">
        <StoryTray />
      </div>
      {feed.length === 0 ? (
        <EmptyState
          title="A quiet issue"
          body="Follow houses in Explore or onboarding. The desk only prints people you follow."
        />
      ) : (
        <div className="space-y-8 px-4 pt-2">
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
              aura={auras.find((a) => a.id === auraId(post.id, user?.uid ?? ""))}
              onOpenShop={() => push({ type: "shop", postId: post.id })}
              onOpenUser={() => push({ type: "user", userId: post.userId })}
              onComments={() => push({ type: "comments", postId: post.id })}
              onAura={() => push({ type: "aura", postId: post.id })}
              onAlchemy={() => push({ type: "alchemy", postId: post.id })}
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
  aura,
  onOpenShop,
  onOpenUser,
  onComments,
  onAura,
  onAlchemy,
  onLike,
}: {
  post: Post;
  author: Partial<UserProfile> | null;
  me: string;
  myName: string;
  myPhoto: string;
  aura?: AuraScore;
  onOpenShop: () => void;
  onOpenUser: () => void;
  onComments: () => void;
  onAura: () => void;
  onAlchemy: () => void;
  onLike: () => Promise<void>;
}) {
  const liked = post.likes?.includes(me);
  void myName;
  void myPhoto;
  return (
    <article className="overflow-hidden rounded-[28px] border border-[var(--line)] bg-[var(--bg-elevated)]">
      <button
        type="button"
        onClick={onOpenUser}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <Avatar src={author?.photoURL} name={author?.displayName || "Editor"} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">{author?.displayName}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            @{author?.handle} · {timeAgo(post.createdAt)}
          </p>
        </div>
      </button>
      <div className="relative">
        <FashionImg src={post.imageUrl} alt="" className="aspect-[4/5] w-full" />
        <ColorScanner
          imageUrl={post.imageUrl}
          seed={post.scanHexes}
          lookHex={post.lookHex}
        />
        <button
          type="button"
          onClick={onAura}
          className="absolute left-3 top-3 rounded-full border border-white/20 bg-black/45 px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] text-white backdrop-blur-md"
        >
          Aura {aura?.score ?? "—"}
        </button>
        {post.shoppable && (
          <button
            type="button"
            onClick={onOpenShop}
            className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md"
            style={{
              left: `calc(${post.shoppable.x}% - 20px)`,
              top: `calc(${post.shoppable.y}% - 20px)`,
              right: "auto",
              bottom: "auto",
            }}
            aria-label="Shop"
          >
            <ShoppingBag className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="px-4 py-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => void onLike()} aria-label="Like">
            <Heart
              className={cn("h-5 w-5", liked && "fill-[var(--accent-magenta)] text-[var(--accent-magenta)]")}
            />
          </button>
          <button type="button" onClick={onComments} aria-label="Comments">
            <MessageCircle className="h-5 w-5" />
          </button>
          <button type="button" onClick={onAlchemy} aria-label="Recreate" className="text-[var(--accent-gold)]">
            <Sparkles className="h-5 w-5" />
          </button>
          {post.shoppable && (
            <button type="button" onClick={onOpenShop} className="ml-auto text-[11px] uppercase tracking-[0.2em] text-[var(--accent-gold)]">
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

