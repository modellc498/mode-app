"use client";

import { ChevronLeft, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { Avatar, EmptyState, MagSpinner } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import type {
  ClosetItem,
  Message,
  NotificationItem,
  ThreadMeta,
} from "@/lib/types";
import { cn, timeAgo, uid } from "@/lib/utils";

export function InboxTab() {
  const [seg, setSeg] = useState<"dm" | "notes">("dm");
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

  if (!ready) return <MagSpinner />;

  return (
    <div className="pb-28">
      <header className="px-5 pt-4">
        <p className="text-[10px] uppercase tracking-[0.38em] text-[var(--text-muted)]">
          Correspondence
        </p>
        <h1 className="text-xl tracking-[0.08em]">Inbox</h1>
        <div className="mt-4 grid grid-cols-2 rounded-full border border-[var(--line)] p-1">
          {(["dm", "notes"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSeg(s)}
              className={cn(
                "rounded-full py-2 text-[11px] uppercase tracking-[0.2em]",
                seg === s
                  ? "bg-gradient-to-r from-[var(--accent-blue)] to-[var(--accent-magenta)] text-white"
                  : "text-[var(--text-muted)]",
              )}
            >
              {s === "dm" ? "Direct Messages" : "Notifications"}
            </button>
          ))}
        </div>
      </header>
      {seg === "dm" ? (
        <div className="mt-4">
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
                className="flex w-full items-center gap-3 px-5 py-3 text-left"
              >
                <Avatar src={t.peerPhoto} name={t.peerName} size={48} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <p className="truncate">{t.peerName}</p>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      {t.lastAt ? timeAgo(t.lastAt) : ""}
                    </p>
                  </div>
                  <p className="truncate text-sm text-[var(--text-muted)]">{t.lastText}</p>
                </div>
                {(t.unread ?? 0) > 0 && (
                  <span className="h-2 w-2 rounded-full bg-[var(--accent-magenta)]" />
                )}
              </button>
            ))
          )}
        </div>
      ) : (
        <div className="mt-4">
          {notes.length === 0 ? (
            <EmptyState title="Silence" body="Likes, follows, and story hearts will land here." />
          ) : (
            notes.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (n.postId) {
                    push({ type: "comments", postId: n.postId });
                  } else if (n.storyId) {
                    const owner =
                      n.type === "story_reaction" && user ? user.uid : n.fromUserId;
                    push({
                      type: "story",
                      userIds: [owner],
                      index: 0,
                      mode: "full",
                    });
                  } else {
                    push({ type: "user", userId: n.fromUserId });
                  }
                  if (user)
                    void getDataLayer().setDoc(paths.notification(user.uid, n.id), {
                      read: true,
                    });
                }}
                className="flex w-full items-center gap-3 px-5 py-3 text-left"
              >
                <Avatar src={n.fromPhoto} name={n.fromName} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-medium">{n.fromName}</span> {n.text}
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)]">{timeAgo(n.createdAt)}</p>
                </div>
                {!n.read && (
                  <span className="h-2 w-2 rounded-full bg-[var(--accent-gold)]" />
                )}
              </button>
            ))
          )}
        </div>
      )}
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
    <div className="absolute inset-0 z-50 flex flex-col bg-[var(--bg)]">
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
          <span>{peer?.displayName}</span>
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
                    <img src={m.closetImage} alt="" className="h-28 w-28 object-cover" />
                    <p className="bg-black/30 px-2 py-1 text-[10px]">{m.closetName}</p>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="border-t border-[var(--line)] px-3 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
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
              { }
              <img src={c.imageUrl} alt="" className="h-full w-full object-cover" />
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
