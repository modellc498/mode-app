"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { FashionImg } from "@/components/FashionImg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/auth-context";
import { useAppNav } from "@/contexts/app-nav-context";
import { useModal } from "@/contexts/modal-context";
import { useLiveCollection, useLiveDoc } from "@/hooks/use-collection";
import { SUGGESTED_CREATORS } from "@/lib/seed-data";
import { getDataLayer } from "@/lib/data-layer";
import { paths } from "@/lib/paths";
import type { AtelierBoard, AtelierPiece, ClosetItem } from "@/lib/types";
import { uid } from "@/lib/utils";

const LUNA = SUGGESTED_CREATORS[0];

function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "MD";
  for (let i = 0; i < 4; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return s;
}

export function AtelierSyncScreen({
  boardId,
  onClose,
}: {
  boardId?: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { profile } = useAppNav();
  const { show } = useModal();
  const { docs: closet } = useLiveCollection<ClosetItem>(
    user ? paths.closetCol(user.uid) : null,
  );
  const [activeId, setActiveId] = useState(boardId || "");
  const [join, setJoin] = useState("");
  const { doc: board, ready: boardReady } = useLiveDoc<AtelierBoard>(
    activeId ? paths.atelierBoard(activeId) : null,
  );
  const canvasRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; ox: number; oy: number } | null>(null);

  async function createBoard() {
    if (!user) return;
    const code = makeCode();
    const id = code;
    const doc: AtelierBoard = {
      id,
      code,
      hostId: user.uid,
      pieces: [],
      cursors: [],
      whispers: [],
      updatedAt: Date.now(),
    };
    await getDataLayer().setDoc(paths.atelierBoard(id), doc);
    setActiveId(id);
  }

  async function joinBoard() {
    const code = join.trim().toUpperCase();
    if (!code) {
      await show({
        title: "Need a code",
        message: "Ask your partner for the six-character Atelier code.",
        variant: "error",
      });
      return;
    }
    setActiveId(code);
  }

  async function inviteLuna() {
    if (!board || !user) return;
    await getDataLayer().setDoc(paths.atelierBoard(board.id), {
      partnerId: LUNA.userId,
      partnerName: LUNA.displayName,
      updatedAt: Date.now(),
    });
    const piece: AtelierPiece = {
      id: uid("ap"),
      itemId: "luna-note",
      ownerId: LUNA.userId,
      x: 58,
      y: 22,
      imageUrl: LUNA.photoURL,
      name: "Luna’s ivory column note",
      hex: "#F4EFE6",
    };
    await getDataLayer().setDoc(paths.atelierBoard(board.id), {
      pieces: [...(board.pieces ?? []), piece],
      whispers: [
        ...(board.whispers ?? []),
        {
          id: uid("w"),
          userId: LUNA.userId,
          name: LUNA.displayName,
          text: "Pinning an ivory column against your charcoal. Watch the shoulder.",
          at: Date.now(),
        },
      ],
      cursors: [
        ...(board.cursors ?? []).filter((c) => c.userId !== LUNA.userId),
        { userId: LUNA.userId, name: "Luna", x: 62, y: 28, at: Date.now() },
      ],
    });
  }

  async function dropItem(item: ClosetItem) {
    if (!board || !user) return;
    const piece: AtelierPiece = {
      id: uid("ap"),
      itemId: item.id,
      ownerId: user.uid,
      x: 20 + Math.random() * 40,
      y: 18 + Math.random() * 35,
      imageUrl: item.imageUrl,
      name: item.name,
      hex: item.dominantHexCode,
    };
    await getDataLayer().setDoc(paths.atelierBoard(board.id), {
      pieces: [...(board.pieces ?? []), piece],
      updatedAt: Date.now(),
    });
  }

  async function movePiece(id: string, x: number, y: number) {
    if (!board) return;
    await getDataLayer().setDoc(paths.atelierBoard(board.id), {
      pieces: (board.pieces ?? []).map((p) => (p.id === id ? { ...p, x, y } : p)),
      updatedAt: Date.now(),
    });
  }

  async function onCanvasMove(e: React.PointerEvent) {
    if (!board || !user || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    if (drag.current) {
      void movePiece(drag.current.id, Math.max(2, Math.min(86, x)), Math.max(2, Math.min(80, y)));
    }
    const cursors = (board.cursors ?? []).filter((c) => c.userId !== user.uid);
    void getDataLayer().setDoc(paths.atelierBoard(board.id), {
      cursors: [
        ...cursors,
        {
          userId: user.uid,
          name: profile?.displayName || "You",
          x,
          y,
          at: Date.now(),
        },
      ],
    });
  }

  const [whisper, setWhisper] = useState("");
  async function sendWhisper() {
    if (!board || !user || !whisper.trim()) return;
    await getDataLayer().setDoc(paths.atelierBoard(board.id), {
      whispers: [
        ...(board.whispers ?? []),
        {
          id: uid("w"),
          userId: user.uid,
          name: profile?.displayName || "You",
          text: whisper.trim(),
          at: Date.now(),
        },
      ].slice(-24),
      updatedAt: Date.now(),
    });
    setWhisper("");
  }

  useEffect(() => {
    if (!board?.partnerId || board.partnerId !== LUNA.userId) return;
    const t = setInterval(() => {
      const x = 40 + Math.sin(Date.now() / 1800) * 18;
      const y = 30 + Math.cos(Date.now() / 2200) * 12;
      void getDataLayer().setDoc(paths.atelierBoard(board.id), {
        cursors: [
          ...(board.cursors ?? []).filter((c) => c.userId !== LUNA.userId && Date.now() - c.at < 8000),
          { userId: LUNA.userId, name: "Luna", x, y, at: Date.now() },
        ],
      });
    }, 900);
    return () => clearInterval(t);
  }, [board?.id, board?.partnerId, board?.cursors]);

  const liveCursors = useMemo(
    () => (board?.cursors ?? []).filter((c) => Date.now() - c.at < 8000 && c.userId !== user?.uid),
    [board?.cursors, user],
  );

  if (activeId && !boardReady) {
    return (
      <div className="absolute inset-0 z-[60] flex items-center justify-center bg-[var(--bg)] pt-[var(--safe-top)]">
        <p className="text-sm text-[var(--text-muted)]">Opening the board…</p>
      </div>
    );
  }

  if (!activeId || !board) {
    return (
      <div className="absolute inset-0 z-[60] overflow-y-auto bg-[var(--bg)] px-5 pb-10 pt-[calc(var(--safe-top)+1rem)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg">Atelier Sync</h2>
          <button type="button" onClick={onClose} aria-label="Close">
            <ChevronLeft />
          </button>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-[var(--text-muted)]">
          A two-person live board. Share a code. Drag closet pieces. Whisper in the margin.
        </p>
        <Button className="mt-6 w-full" onClick={() => void createBoard()}>
          Open a new board
        </Button>
        <div className="mt-6 flex gap-2">
          <Input
            value={join}
            onChange={(e) => setJoin(e.target.value.toUpperCase())}
            placeholder="Join code"
          />
          <Button variant="outline" onClick={() => void joinBoard()}>
            Join
          </Button>
        </div>
        {activeId && !board && (
          <p className="mt-4 text-sm text-[var(--accent-orange)]">
            No board for {activeId}. Create one, or check the code.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-[60] flex flex-col bg-[var(--bg)] pt-[var(--safe-top)]">
      <div className="flex items-center justify-between px-4 py-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-[var(--text-muted)]">
            Atelier Sync
          </p>
          <p className="font-mono text-sm tracking-[0.2em]">{board.code}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close">
          <ChevronLeft />
        </button>
      </div>
      <div
        ref={canvasRef}
        className="relative mx-4 min-h-[42vh] flex-1 overflow-hidden rounded-[28px] border border-[var(--line)] bg-[var(--bg-elevated)]"
        onPointerMove={onCanvasMove}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        {(board.pieces ?? []).map((p) => (
          <button
            key={p.id}
            type="button"
            className="absolute w-20 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
            onPointerDown={(e) => {
              e.preventDefault();
              drag.current = { id: p.id, ox: e.clientX, oy: e.clientY };
            }}
          >
            <FashionImg src={p.imageUrl} alt={p.name} className="aspect-square w-full rounded-2xl border border-white/20" />
            <span className="mt-1 block truncate text-[9px] uppercase tracking-[0.12em]">
              {p.name}
            </span>
          </button>
        ))}
        {liveCursors.map((c) => (
          <div
            key={c.userId}
            className="pointer-events-none absolute"
            style={{ left: `${c.x}%`, top: `${c.y}%` }}
          >
            <span className="block h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-sm bg-[var(--accent-gold-base,var(--mode-gold))]" />
            <span className="ml-2 text-[10px] text-[var(--accent-gold)]">{c.name}</span>
          </div>
        ))}
        {(board.pieces ?? []).length === 0 && (
          <p className="absolute inset-0 flex items-center justify-center px-8 text-center text-sm text-[var(--text-muted)]">
            Drag from the rail. Invite a house to share the page.
          </p>
        )}
      </div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-3">
        {closet.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => void dropItem(item)}
            className="w-16 shrink-0"
          >
            <FashionImg src={item.imageUrl} alt={item.name} className="aspect-square w-full rounded-xl" />
          </button>
        ))}
      </div>
      <div className="flex gap-2 px-4">
        {!board.partnerId && (
          <Button size="sm" variant="outline" onClick={() => void inviteLuna()}>
            Invite Luna
          </Button>
        )}
        <p className="self-center text-[11px] text-[var(--text-muted)]">
          {board.partnerName ? `Live with ${board.partnerName}` : "Solo until a partner joins"}
        </p>
      </div>
      <div className="max-h-24 overflow-y-auto px-4 pt-2 text-xs text-[var(--text-muted)]">
        {(board.whispers ?? []).slice(-4).map((w) => (
          <p key={w.id}>
            <span className="text-[var(--text)]">{w.name}</span> {w.text}
          </p>
        ))}
      </div>
      <div className="flex gap-2 px-4 pb-[max(16px,var(--safe-bottom,0px))] pt-2">
        <Input
          value={whisper}
          onChange={(e) => setWhisper(e.target.value)}
          placeholder="Whisper…"
          onKeyDown={(e) => e.key === "Enter" && void sendWhisper()}
        />
        <Button onClick={() => void sendWhisper()}>Send</Button>
      </div>
    </div>
  );
}
