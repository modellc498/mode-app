"use client";

import { Search, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar, EmptyState, MagSpinner } from "@/components/Avatar";
import { FashionImg } from "@/components/FashionImg";
import { PhotoSlot } from "@/components/PhotoSlot";
import { Input } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { paths } from "@/lib/paths";
import { STYLE_TAGS, type ClosetItem, type Post, type Relationship, type UserProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ExploreTab() {
  const { user, profile } = { ...useAuth(), ...useAppNav() };
  const { push } = useAppNav();
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const { docs: posts, ready } = useLiveCollection<Post>(paths.posts(), [
    { type: "orderBy", field: "createdAt", dir: "desc" },
  ]);
  const { docs: rels } = useLiveCollection<Relationship>(paths.relationships());
  const { docs: creators } = useLiveCollection<UserProfile>(paths.creators());
  const { docs: myCloset } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );

  const following = useMemo(
    () =>
      new Set(
        rels.filter((r) => r.followerId === user?.uid).map((r) => r.followingId),
      ),
    [rels, user],
  );

  const discovery = useMemo(() => {
    const myTags = profile?.styleTags ?? [];
    const pool = tag
      ? posts
      : posts.filter((p) => p.userId !== user?.uid);
    const scored = pool.map((p) => {
      const author = creators.find((c) => c.userId === p.userId);
      const overlap =
        author?.styleTags?.filter((t) => myTags.includes(t as never)).length ?? 0;
      const tagHit = tag
        ? p.hashtags?.some((h) => h.toLowerCase() === tag.toLowerCase()) ||
          author?.styleTags?.some((t) => t.toLowerCase() === tag.toLowerCase()) ||
          p.caption?.toLowerCase().includes(tag.toLowerCase())
        : true;
      return { p, overlap, tagHit };
    });
    return scored
      .filter((x) => x.tagHit)
      .sort((a, b) => {
        if (!tag) {
          const af = following.has(a.p.userId) ? 1 : 0;
          const bf = following.has(b.p.userId) ? 1 : 0;
          if (af !== bf) return af - bf;
        }
        return b.overlap - a.overlap || b.p.createdAt - a.p.createdAt;
      })
      .map((x) => x.p);
  }, [posts, following, user, creators, profile?.styleTags, tag]);

  const query = q.trim().toLowerCase();
  const people = useMemo(() => {
    if (!query) return [];
    return creators.filter(
      (c) =>
        c.displayName?.toLowerCase().includes(query) ||
        c.handle?.toLowerCase().includes(query) ||
        c.userId?.toLowerCase().includes(query),
    );
  }, [creators, query]);

  const hashtagHits = useMemo(() => {
    if (!query.startsWith("#") && !query) return [];
    const h = query.replace(/^#/, "");
    return posts.filter((p) => p.hashtags?.some((x) => x.toLowerCase().includes(h)));
  }, [posts, query]);

  const closetHits = useMemo(() => {
    if (!query) return [];
    return myCloset.filter(
      (i) =>
        i.name?.toLowerCase().includes(query) ||
        i.itemCategory?.toLowerCase().includes(query),
    );
  }, [myCloset, query]);

  const trending = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of posts) {
      for (const h of p.hashtags ?? []) {
        counts.set(h, (counts.get(h) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [posts]);

  if (!ready) return <MagSpinner />;

  return (
    <div className="pb-28">
      <header className="px-5 pt-4">
        <p className="text-[10px] uppercase tracking-[0.38em] text-[var(--text-muted)]">
          Discover
        </p>
        <h1 className="text-xl tracking-[0.08em]">Explore</h1>
        <div className="relative mt-4">
          <Search className="absolute left-3 top-3.5 h-4 w-4 text-[var(--text-muted)]" />
          <Input
            className="pl-10"
            placeholder="Users, #tags, closet names"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </header>

      {query ? (
        <div className="mt-5 space-y-6 px-5">
          {people.length > 0 && (
            <section>
              <h2 className="text-[11px] uppercase tracking-[0.28em] text-[var(--text-muted)]">
                Houses
              </h2>
              <div className="mt-3 space-y-2">
                {people.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => push({ type: "user", userId: c.userId || c.id })}
                    className="flex w-full items-center gap-3 rounded-2xl border border-[var(--line)] p-3 text-left"
                  >
                    <Avatar src={c.photoURL} name={c.displayName} size={44} />
                    <div>
                      <p>{c.displayName}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        @{c.handle} · {c.userId}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
          {closetHits.length > 0 && (
            <section>
              <h2 className="text-[11px] uppercase tracking-[0.28em] text-[var(--text-muted)]">
                Closet
              </h2>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {closetHits.map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    onClick={() => push({ type: "outfit", itemId: i.id })}
                    className="overflow-hidden rounded-2xl"
                  >
                    <FashionImg src={i.imageUrl} alt={i.name} className="aspect-square w-full" />
                  </button>
                ))}
              </div>
            </section>
          )}
          {(hashtagHits.length > 0 || discovery.length > 0) && (
            <Masonry
              posts={query ? hashtagHits : discovery}
              onOpen={(id) => {
                const p = posts.find((x) => x.id === id);
                if (p) push({ type: "user", userId: p.userId });
              }}
              onAlchemy={(id) => push({ type: "alchemy", postId: id })}
            />
          )}
          {people.length + closetHits.length + hashtagHits.length === 0 && (
            <EmptyState title="No matches" body="Try a handle, a hashtag, or a closet piece name." />
          )}
        </div>
      ) : (
        <>
          <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto px-5">
            <Chip label="All" on={!tag} onClick={() => setTag(null)} />
            {trending.map(([h]) => (
              <Chip
                key={h}
                label={`#${h}`}
                on={tag === h}
                onClick={() => setTag(tag === h ? null : h)}
              />
            ))}
            {STYLE_TAGS.slice(0, 6).map((t) => (
              <Chip key={t} label={t} on={tag === t} onClick={() => setTag(tag === t ? null : t)} />
            ))}
          </div>
          <div className="px-4 pt-4">
            {discovery.length === 0 ? (
              <EmptyState
                title="The rack is quiet"
                body="No pages match this filter yet. Clear it, or follow a new house."
              />
            ) : (
              <Masonry
                posts={discovery}
                onOpen={(id) => {
                  const p = posts.find((x) => x.id === id);
                  if (p) push({ type: "user", userId: p.userId });
                }}
                onAlchemy={(id) => push({ type: "alchemy", postId: id })}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Chip({
  label,
  on,
  onClick,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full border px-3 py-1.5 text-[11px] uppercase tracking-[0.16em]",
        on
          ? "border-transparent bg-gradient-to-r from-[var(--accent-blue)] to-[var(--accent-magenta)] text-white"
          : "border-[var(--line)] text-[var(--text-muted)]",
      )}
    >
      {label}
    </button>
  );
}

function Masonry({
  posts,
  onOpen,
  onAlchemy,
}: {
  posts: Post[];
  onOpen: (id: string) => void;
  onAlchemy: (id: string) => void;
}) {
  return (
    <div className="columns-2 gap-2">
      {posts.map((p, i) => (
        <PhotoSlot
          key={p.id}
          post={p}
          className="relative mb-2 break-inside-avoid overflow-hidden rounded-2xl"
          overlay={
            <button
              type="button"
              onClick={() => onAlchemy(p.id)}
              className="absolute bottom-2 right-2 z-[4] rounded-full bg-black/45 p-1.5 text-white backdrop-blur-md"
              aria-label="Recreate with my closet"
            >
              <Sparkles className="h-3.5 w-3.5" />
            </button>
          }
        >
          <button type="button" onClick={() => onOpen(p.id)} className="w-full">
            <FashionImg
              src={p.imageUrl}
              alt=""
              className={cn("w-full", i % 3 === 0 ? "aspect-[3/4]" : "aspect-square")}
            />
          </button>
        </PhotoSlot>
      ))}
    </div>
  );
}
