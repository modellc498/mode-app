"use client";

import { Send, X } from "lucide-react";
import {
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Avatar } from "@/components/Avatar";
import { Input } from "@/components/ui/input";
import { useAppNav } from "@/contexts/app-nav-context";
import { useAuth } from "@/contexts/auth-context";
import { getDataLayer } from "@/lib/data-layer";
import { likePost } from "@/lib/like-post";
import { paths } from "@/lib/paths";
import type { Comment, Post } from "@/lib/types";
import { cn, formatCount, timeAgo, uid } from "@/lib/utils";

export function PhotoSlot({
  post,
  className,
  children,
  overlay,
  onLike,
  onTap,
}: {
  post: Post;
  className?: string;
  children: ReactNode;
  overlay?: ReactNode;
  onLike?: () => Promise<void> | void;
  onTap?: () => void;
}) {
  const { user } = useAuth();
  const { profile } = useAppNav();
  const [heart, setHeart] = useState(false);
  const [notes, setNotes] = useState(false);
  const lastTap = useRef(0);
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const fromBottom = useRef(false);
  const captured = useRef(false);

  function flashHeart() {
    setHeart(true);
    window.setTimeout(() => setHeart(false), 720);
  }

  async function heartIt() {
    flashHeart();
    if (onLike) {
      await onLike();
      return;
    }
    if (!user) return;
    await likePost(post, user, profile);
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button, a, input, textarea")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    startX.current = e.clientX;
    startY.current = e.clientY;
    fromBottom.current =
      rect.height < 220 || e.clientY > rect.top + rect.height * 0.42;
    captured.current = false;
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (startY.current == null) return;
    const dy = e.clientY - startY.current;
    const dx = e.clientX - (startX.current ?? e.clientX);
    if (!captured.current && fromBottom.current && dy < -16 && Math.abs(dy) > Math.abs(dx)) {
      captured.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
    if (captured.current) e.preventDefault();
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (startX.current == null || startY.current == null) return;
    const dx = e.clientX - startX.current;
    const dy = e.clientY - startY.current;
    const rose = fromBottom.current;
    startX.current = null;
    startY.current = null;
    fromBottom.current = false;
    if (captured.current) {
      captured.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    }
    if (rose && dy < -42 && Math.abs(dy) > Math.abs(dx)) {
      setNotes(true);
      return;
    }
    if (Math.abs(dx) < 14 && Math.abs(dy) < 14) {
      const now = Date.now();
      if (now - lastTap.current < 320) {
        lastTap.current = 0;
        void heartIt();
        return;
      }
      lastTap.current = now;
      if (onTap) {
        window.setTimeout(() => {
          if (lastTap.current === now) onTap();
        }, 320);
      }
    }
  }

  return (
    <div
      className={cn("photo-slot", className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        startX.current = null;
        startY.current = null;
        fromBottom.current = false;
        captured.current = false;
      }}
    >
      {children}
      <span className="photo-slot-hint" aria-hidden />
      {overlay}
      {heart && (
        <span className="post-heart-flash" aria-hidden>
          <svg viewBox="0 0 24 24">
            <path d="M12 20.4 4.8 13A4.8 4.8 0 1 1 12 6.7 4.8 4.8 0 1 1 19.2 13Z" />
          </svg>
        </span>
      )}
      {notes && (
        <CommentDock post={post} onClose={() => setNotes(false)} />
      )}
    </div>
  );
}

export function CommentDock({
  post,
  onClose,
}: {
  post: Post;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { profile } = useAppNav();
  const [text, setText] = useState("");
  const comments = post.comments ?? [];

  async function send() {
    if (!user || !text.trim()) return;
    const comment: Comment = {
      id: uid("c"),
      userId: user.uid,
      userName: profile?.displayName || "You",
      userPhoto: profile?.photoURL || "/mode-logo.png",
      text: text.trim(),
      createdAt: Date.now(),
    };
    await getDataLayer().setDoc(paths.post(post.id), {
      comments: [...comments, comment],
    });
    if (post.userId !== user.uid) {
      await getDataLayer().addDoc(paths.notifications(post.userId), {
        type: "comment",
        fromUserId: user.uid,
        fromName: comment.userName,
        fromPhoto: comment.userPhoto,
        text: "commented on your editorial",
        postId: post.id,
        createdAt: Date.now(),
        read: false,
      });
    }
    setText("");
  }

  return (
    <div className="post-notes" onPointerDown={(e) => e.stopPropagation()}>
      <i className="post-notes-grip" aria-hidden />
      <header>
        <p>
          Comments <span>{formatCount(comments.length)}</span>
        </p>
        <button type="button" onClick={onClose} aria-label="Close comments">
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="post-notes-list">
        {comments.length === 0 && (
          <p className="post-notes-empty">Slide a note onto this page.</p>
        )}
        {comments.map((c) => (
          <div key={c.id} className="post-notes-row">
            <Avatar src={c.userPhoto} name={c.userName} size={28} />
            <div>
              <p>
                <b>{c.userName}</b>
                <em>{timeAgo(c.createdAt)}</em>
              </p>
              <p>{c.text}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="post-notes-compose">
        <Input
          value={text}
          placeholder="Add a comment…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void send()}
        />
        <button type="button" onClick={() => void send()} aria-label="Send">
          <Send className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
