"use client";

import { GENESIS_LOCKUP } from "@/lib/genesis/persona";
import { ChevronRight, ScanLine, Search, SlidersHorizontal, Sparkles, Wand2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Avatar, EmptyState, MagSpinner } from "@/components/Avatar";
import { FashionImg } from "@/components/FashionImg";
import { VerifiedMark } from "@/components/VerifiedMark";
import { entitledBadge } from "@/lib/verification";
import { useLabsPrefs } from "@/components/LabsOrb";
import { ModeWordmark } from "@/components/ModeWordmark";
import { PhotoSlot } from "@/components/PhotoSlot";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { editorialCopy, LOOK_LANES, lookLane, type LookLane } from "@/lib/editorial";
import { paths } from "@/lib/paths";
import { type ClosetItem, type Post, type Relationship, type UserProfile } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ExploreTab() {
  const { user, profile } = { ...useAuth(), ...useAppNav() };
  const { push } = useAppNav();
  const labs = useLabsPrefs();
  const [q, setQ] = useState("");
  const [lane, setLane] = useState<LookLane | "all">("runway");
  const [curated, setCurated] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const chipRow = useRef<HTMLDivElement>(null);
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
    const pool = posts.filter((p) => p.userId !== user?.uid);
    const scored = pool.map((p) => {
      const author = creators.find((c) => c.userId === p.userId);
      const overlap =
        author?.styleTags?.filter((t) => myTags.includes(t as never)).length ?? 0;
      return { p, overlap };
    });
    return scored
      .sort((a, b) => {
        const af = following.has(a.p.userId) ? 1 : 0;
        const bf = following.has(b.p.userId) ? 1 : 0;
        if (af !== bf) return af - bf;
        return b.overlap - a.overlap || b.p.createdAt - a.p.createdAt;
      })
      .map((x) => x.p);
  }, [posts, following, user, creators, profile?.styleTags]);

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

  const shelf = useMemo(() => {
    return discovery.filter((p) => {
      if (curated && !p.shoppable) return false;
      if (lane === "all") return true;
      return lookLane(p) === lane;
    });
  }, [discovery, lane, curated]);

  if (!ready) return <MagSpinner />;

  return (
    <div className="explore-page" data-screen="explore">
      <header className="explore-mast">
        <div className="explore-mast-top">
          <ModeWordmark size="sm" variant="type" />
          <div className="explore-mast-tools">
            <button type="button" aria-label="Spark" onClick={() => push({ type: "alchemy" })}>
              <span className="explore-spark" />
            </button>
            <button type="button" aria-label="Profile" onClick={() => push({ type: "user", userId: user?.uid || "" })}>
              <Avatar src={profile?.photoURL} name={profile?.displayName || "You"} size={28} className="gold-ring" />
            </button>
          </div>
        </div>
        <div className="explore-title-row">
          <div>
            <h1>EXPLORE</h1>
            <p>Discover runway looks, street style, and atelier stories.</p>
          </div>
          <button type="button" className="explore-curated" onClick={() => setCurated((v) => !v)}>
            View Curated Picks <ChevronRight />
          </button>
        </div>
        <div className="explore-search">
          <Search />
          <input
            placeholder="Search looks, designers, trends..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search looks, designers, trends"
          />
          <button
            type="button"
            aria-label="Filters"
            aria-pressed={filtersOpen}
            onClick={() => setFiltersOpen((v) => !v)}
          >
            <SlidersHorizontal />
          </button>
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
                      <p className="name-with-mark">
                        <span className="name-with-mark-text">{c.displayName}</span>
                        <VerifiedMark badge={entitledBadge(c)} />
                      </p>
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
              creators={creators}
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
          <section className="ai-atelier" aria-label={GENESIS_LOCKUP}>
            <header>
              <p>{GENESIS_LOCKUP}</p>
              <span>Powered by Google Gemini. Photos are sent to Gemini.</span>
            </header>
            <button type="button" onClick={() => push({ type: "create", view: "digitize" })}>
              <ScanLine />
              <span>
                <strong>Digitize</strong>
                <em>Turn photos into editable pieces.</em>
              </span>
              <ChevronRight />
            </button>
            <button
              type="button"
              onClick={() => {
                const id = shelf[0]?.id || posts[0]?.id;
                if (id) push({ type: "aura", postId: id });
                else push({ type: "create", view: "digitize" });
              }}
            >
              <Sparkles />
              <span>
                <strong>Aura</strong>
                <em>How their look meets your closet.</em>
              </span>
              <ChevronRight />
            </button>
            <button type="button" onClick={() => push({ type: "alchemy", postId: shelf[0]?.id })}>
              <Wand2 />
              <span>
                <strong>Alchemy</strong>
                <em>Complete looks from your rack.</em>
              </span>
              <ChevronRight />
            </button>
          </section>
          {labs.hiddenFeatures && (
            <section className="hidden-rack" data-hidden-rack="">
              <header>
                <p>Hidden rack</p>
                <span>Labs only</span>
              </header>
              <button type="button" onClick={() => push({ type: "create", view: "digitize" })}>
                Digitize a private piece
              </button>
            </section>
          )}
          <div className="explore-chips" ref={chipRow}>
            {LOOK_LANES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={cn("explore-chip", lane === item.id && !curated && "is-on")}
                onClick={() => {
                  setCurated(false);
                  setLane(item.id);
                }}
              >
                <LaneIcon id={item.id} />
                {item.label}
              </button>
            ))}
            <button
              type="button"
              className="explore-chip is-more"
              aria-label="More lanes"
              onClick={() => chipRow.current?.scrollBy({ left: 120, behavior: "smooth" })}
            >
              <ChevronRight />
            </button>
          </div>
          {filtersOpen && (
            <div className="explore-filter-note">
              <button type="button" className={cn(!curated && "is-on")} onClick={() => setCurated(false)}>
                All houses
              </button>
              <button type="button" className={cn(curated && "is-on")} onClick={() => setCurated(true)}>
                Shop the edit
              </button>
            </div>
          )}
          <div className="explore-masonry">
            {shelf.length === 0 ? (
              <EmptyState
                title="The rack is quiet"
                body="No pages match this lane yet. Try another chip, or clear curated picks."
              />
            ) : (
              <Masonry
                posts={shelf}
                creators={creators}
                onOpen={(id) => {
                  const p = posts.find((x) => x.id === id);
                  if (p) push({ type: "postTheater", postId: p.id });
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

function LaneIcon({ id }: { id: LookLane }) {
  if (id === "runway") {
    return (
      <svg viewBox="0 0 16 16" aria-hidden>
        <path d="M8 1.6 14 8 8 14.4 2 8Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  if (id === "street") {
    return (
      <svg viewBox="0 0 16 16" aria-hidden>
        <path d="M4 3.2h8l-1 9.2H5Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <path d="M6.2 3.2c.3 1.6 1 2.4 1.8 2.4s1.5-.8 1.8-2.4" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  if (id === "color") {
    return (
      <svg viewBox="0 0 16 16" aria-hidden>
        <path d="M8 2.2a5.8 5.8 0 1 1-2.2 11.1" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <path d="M8 2.2v2.4M11.6 4.4l-1.6 1.6" fill="none" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="8" cy="8" r="1.3" fill="currentColor" />
    </svg>
  );
}

function Masonry({
  posts,
  creators,
  onOpen,
  onAlchemy,
}: {
  posts: Post[];
  creators: UserProfile[];
  onOpen: (id: string) => void;
  onAlchemy: (id: string) => void;
}) {
  return (
    <div className="explore-grid">
      {posts.map((p, i) => {
        const lane = lookLane(p);
        const copy = editorialCopy(p, lane);
        const author = creators.find((c) => c.userId === p.userId);
        const dek = copy.dek || (author?.city ? `${author.city}` : "");
        return (
          <PhotoSlot
            key={p.id}
            post={p}
            className={cn("explore-card", i % 5 === 0 && "is-tall")}
            onTap={() => onOpen(p.id)}
          >
            <FashionImg src={p.imageUrl} alt="" className="explore-card-img" />
            <span className="explore-badge">{lane}</span>
            <span className="explore-card-copy">
              <strong>{copy.title}</strong>
              {dek ? <em>{dek}</em> : null}
            </span>
            <button
              type="button"
              className="explore-plus"
              aria-label="Recreate with my closet"
              onClick={(e) => {
                e.stopPropagation();
                onAlchemy(p.id);
              }}
            >
              +
            </button>
          </PhotoSlot>
        );
      })}
    </div>
  );
}
