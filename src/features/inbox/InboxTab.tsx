"use client";

import { ChevronLeft, Pencil, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar, EmptyState, MagSpinner } from "@/components/Avatar";
import { FashionImg } from "@/components/FashionImg";
import { VerifiedMark } from "@/components/VerifiedMark";
import { entitledBadge } from "@/lib/verification";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import type {
  AtelierBadge,
  ClosetItem,
  Message,
  NotificationItem,
  ThreadMeta,
} from "@/lib/types";
import { cn, inboxWhen, threadIdFor, uid } from "@/lib/utils";

export function InboxTab() {
  const [seg, setSeg] = useState<"dm" | "activity" | "requests">("dm");
  const [compose, setCompose] = useState(false);
  const { user } = useAuth();
  const { push } = useAppNav();
  const { docs: threads, ready } = useLiveCollection<ThreadMeta>(
    user ? paths.messages(user.uid) : null,
    [{ type: "orderBy", field: "lastAt", dir: "desc" }],
  );
  const { docs: notes } = useLiveCollection<NotificationItem>(
    user ? paths.notifications(user.uid) : null,
    [{ type: "orderBy", field: "createdAt", dir: "desc" }],
  );

  const requests = notes.filter((n) => n.type === "follow");
  const activity = notes.filter((n) => n.type !== "follow");
  const requestCount = requests.filter((n) => !n.read).length;

  if (!ready) return <MagSpinner />;

  return (
    <div className="inbox-page" data-screen="inbox">
      <header className="inbox-mast">
        <h1>Inbox</h1>
        <button type="button" className="inbox-compose" aria-label="New message" onClick={() => setCompose(true)}>
          <Pencil strokeWidth={1.6} />
        </button>
      </header>
      <div className="inbox-segs" role="tablist">
        {(
          [
            ["dm", "Messages"],
            ["activity", "Activity"],
            ["requests", "Requests"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={seg === id}
            className={cn("inbox-seg", seg === id && "is-on")}
            onClick={() => setSeg(id)}
          >
            {label}
            {id === "requests" && requestCount > 0 && <em>{requestCount}</em>}
          </button>
        ))}
      </div>

      {seg === "dm" && (
        <div className="inbox-list">
          {threads.length === 0 ? (
            <EmptyState
              title="No letters"
              body="Reply to a story or follow a house — threads appear here in real time."
            />
          ) : (
            threads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => push({ type: "chat", threadId: t.id, peerId: t.peerId })}
                className={cn("inbox-row", (t.unread ?? 0) > 0 && "is-hot")}
              >
                <Avatar src={t.peerPhoto} name={t.peerName} size={48} className="gold-ring" />
                <span className="inbox-copy">
                  <strong>{t.peerName}</strong>
                  <em className={(t.unread ?? 0) > 0 ? "is-gold" : ""}>{t.lastText}</em>
                </span>
                <time>{t.lastAt ? inboxWhen(t.lastAt) : ""}</time>
              </button>
            ))
          )}
        </div>
      )}

      {seg !== "dm" && (
        <div className="inbox-list">
          {(seg === "requests" ? requests : activity).length === 0 ? (
            <EmptyState
              title={seg === "requests" ? "No requests" : "Silence"}
              body={
                seg === "requests"
                  ? "Follow requests land here."
                  : "Likes, comments, and story hearts will land here."
              }
            />
          ) : (
            (seg === "requests" ? requests : activity).map((n) => (
              <button
                key={n.id}
                type="button"
                className={cn("inbox-row", !n.read && "is-hot")}
                onClick={() => {
                  if (n.postId) push({ type: "comments", postId: n.postId });
                  else if (n.storyId) {
                    const owner = n.type === "story_reaction" && user ? user.uid : n.fromUserId;
                    push({ type: "story", userIds: [owner], index: 0, mode: "full" });
                  } else push({ type: "user", userId: n.fromUserId });
                  if (user) {
                    void getDataLayer().setDoc(paths.notification(user.uid, n.id), { read: true });
                  }
                }}
              >
                <Avatar src={n.fromPhoto} name={n.fromName} size={48} className="gold-ring" />
                <span className="inbox-copy">
                  <strong>{n.fromName}</strong>
                  <em className={!n.read ? "is-gold" : ""}>{n.text}</em>
                </span>
                <time>{inboxWhen(n.createdAt)}</time>
              </button>
            ))
          )}
        </div>
      )}

      {compose && (
        <ComposeSheet
          onClose={() => setCompose(false)}
          onPick={(peerId) => {
            if (!user) return;
            setCompose(false);
            push({ type: "chat", threadId: threadIdFor(user.uid, peerId), peerId });
          }}
        />
      )}
    </div>
  );
}

function ComposeSheet({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (peerId: string) => void;
}) {
  const { docs } = useLiveCollection<{
    id: string;
    userId: string;
    displayName: string;
    photoURL: string;
    handle?: string;
    badge?: AtelierBadge;
  }>(paths.creators());
  return (
    <div className="inbox-compose-sheet">
      <div className="inbox-compose-card">
        <header>
          <h2>New letter</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            Close
          </button>
        </header>
        {docs.map((c) => (
          <button key={c.id} type="button" onClick={() => onPick(c.userId || c.id)}>
            <Avatar src={c.photoURL} name={c.displayName} size={40} className="gold-ring" />
            <span>
              <strong className="name-with-mark">
                <span className="name-with-mark-text">{c.displayName}</span>
                <VerifiedMark badge={entitledBadge(c)} />
              </strong>
              <em>@{c.handle}</em>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ChatScreen({
  threadId,
  peerId,
  onClose,
}: {
  threadId: string;
  peerId: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { profile, push } = useAppNav();
  const { docs: messages } = useLiveCollection<Message>(
    user ? paths.messageItems(user.uid, threadId) : null,
    [{ type: "orderBy", field: "createdAt", dir: "asc" }],
  );
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const { docs: creators } = useLiveCollection<{
    id: string;
    userId: string;
    displayName: string;
    photoURL: string;
    badge?: AtelierBadge;
  }>(paths.creators());
  const peer = creators.find((c) => c.userId === peerId || c.id === peerId);
  const [text, setText] = useState("");
  const [embed, setEmbed] = useState<string>("");

  const sorted = useMemo(
    () => [...messages].sort((a, b) => a.createdAt - b.createdAt),
    [messages],
  );

  async function send() {
    if (!user || (!text.trim() && !embed)) return;
    const item = closet.find((c) => c.id === embed);
    const id = uid("m");
    const msg: Message = {
      id,
      threadId,
      fromUserId: user.uid,
      text: text.trim() || (item ? `Wearing: ${item.name}` : ""),
      createdAt: Date.now(),
      ...(item
        ? {
            closetItemId: item.id,
            closetName: item.name,
            closetImage: item.imageUrl,
            closetUrl: item.sourcingUrl,
          }
        : {}),
    };
    const layer = getDataLayer();
    await layer.setDoc(paths.messageItem(user.uid, threadId, id), { ...msg });
    await layer.setDoc(paths.messageItem(peerId, threadId, id), { ...msg });
    await layer.setDoc(paths.thread(user.uid, threadId), {
      peerId,
      peerName: peer?.displayName,
      peerPhoto: peer?.photoURL,
      lastText: msg.text,
      lastAt: msg.createdAt,
      unread: 0,
    });
    await layer.setDoc(paths.thread(peerId, threadId), {
      peerId: user.uid,
      peerName: profile?.displayName,
      peerPhoto: profile?.photoURL,
      lastText: msg.text,
      lastAt: msg.createdAt,
      unread: 1,
    });
    setText("");
    setEmbed("");
  }

  return (
    <div className="absolute inset-0 z-50 flex flex-col bg-[var(--bg)] pt-[var(--safe-top)]">
      <div className="flex items-center gap-2 px-3 py-3">
        <button type="button" onClick={onClose} aria-label="Back">
          <ChevronLeft />
        </button>
        <button
          type="button"
          className="flex items-center gap-2"
          onClick={() => push({ type: "user", userId: peerId })}
        >
          <Avatar src={peer?.photoURL} name={peer?.displayName || "Peer"} size={36} />
          <span className="name-with-mark">
            <span className="name-with-mark-text">{peer?.displayName}</span>
            <VerifiedMark badge={entitledBadge(peer)} />
          </span>
        </button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto px-4 pb-4">
        {sorted.map((m) => {
          const mine = m.fromUserId === user?.uid;
          return (
            <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[80%] rounded-3xl px-4 py-2 text-sm",
                  mine
                    ? "bg-gradient-to-br from-[var(--accent-blue)] to-[var(--accent-magenta)] text-white"
                    : "bg-[var(--bg-elevated)]",
                )}
              >
                {m.storyId && (
                  <p className="mb-1 text-[10px] uppercase tracking-[0.2em] opacity-80">
                    Story reply
                  </p>
                )}
                <p>{m.text}</p>
                {m.closetImage && (
                  <button
                    type="button"
                    className="mt-2 overflow-hidden rounded-2xl"
                    onClick={() => m.closetUrl && window.open(m.closetUrl, "_blank")}
                  >
                    { }
                    <FashionImg src={m.closetImage} alt="" className="h-28 w-28" />
                    <p className="bg-black/30 px-2 py-1 text-[10px]">{m.closetName}</p>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="border-t border-[var(--line)] px-3 py-3 pb-[max(12px,var(--safe-bottom,0px))]">
        <div className="no-scrollbar mb-2 flex gap-2 overflow-x-auto">
          {closet.slice(0, 8).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setEmbed(embed === c.id ? "" : c.id)}
              className={cn(
                "h-10 w-10 overflow-hidden rounded-xl border",
                embed === c.id ? "border-[var(--accent-gold)]" : "border-transparent",
              )}
            >
              <FashionImg src={c.imageUrl} alt="" className="h-full w-full" />
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Input
            value={text}
            placeholder="Message…"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void send()}
          />
          <Button size="icon" onClick={() => void send()} aria-label="Send">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function inboxUnread(notes: NotificationItem[], threads: ThreadMeta[]) {
  return (
    notes.filter((n) => !n.read).length +
    threads.reduce((a, t) => a + (t.unread ?? 0), 0)
  );
}
