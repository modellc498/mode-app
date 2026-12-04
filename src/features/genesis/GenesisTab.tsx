"use client";

import { ArrowUp, AudioWaveform, ShieldCheck, Shirt, Square } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { GenesisFace, useGenesisQueryOverride, type GenesisFaceState } from "@/components/genesis/GenesisFace";
import { useAuth } from "@/contexts/auth-context";
import { useAppNav } from "@/contexts/app-nav-context";
import { useLiveCollection } from "@/hooks/use-collection";
import { GenesisNetError, noticeForError, streamChat } from "@/lib/genesis/client";
import { connectGeminiLive } from "@/lib/genesis/gemini-client";
import { hasGenesisConsent, setGenesisConsent } from "@/lib/genesis/consent";
import {
  conversationReducer,
  faceStateFor,
  historyForModel,
  initialConversation,
  notice as makeNotice,
  statusLabel,
  type ConvAction,
  type NoticeKind,
} from "@/lib/genesis/conversation";
import { closetAsText, closetPrompt } from "@/lib/genesis/network";
import { GENESIS_CHAT_PRIVACY, GENESIS_INSTRUCTIONS, GENESIS_LOCKUP, GENESIS_NAME } from "@/lib/genesis/persona";
import { GenesisVoice, VoiceError } from "@/lib/genesis/voice";
import { paths } from "@/lib/paths";
import type { ClosetItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import "./genesis-chat.css";

const SUGGESTIONS = ["What should I wear tonight?", "Style something from my closet", "Who are you, Genesis?"];

let seq = 0;
const nextId = (p: string) => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

type Pending = { kind: "text"; text: string } | { kind: "voice" } | null;

/** Genesis' own tab: talk to her by text or live voice; her face follows the conversation. */
export function GenesisTab() {
  const { push, tab } = useAppNav();
  const { user } = useAuth();
  const override = useGenesisQueryOverride();
  const { docs: closet } = useLiveCollection<ClosetItem>(user ? paths.closetCol(user.uid) : null);
  const closetLines = useMemo(() => closetAsText(closet), [closet]);

  const [conv, rawDispatch] = useReducer(conversationReducer, initialConversation);
  const dispatch = useCallback((a: ConvAction) => rawDispatch(a), []);
  const [draft, setDraft] = useState("");
  const [consent, setConsent] = useState<boolean | null>(null);
  const [asking, setAsking] = useState<Pending>(null);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const voiceRef = useRef<GenesisVoice | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const level = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastAttempt = useRef<Pending>(null);
  /** User message whose send failed; "Try again" replaces it instead of duplicating it. */
  const failedUserId = useRef<string | null>(null);

  useEffect(() => setConsent(hasGenesisConsent()), []);

  // Leaving the tab ends the voice session and any streaming reply (no hot mic in the background).
  useEffect(() => {
    if (tab === "genesis") return;
    voiceRef.current?.stop();
    voiceRef.current = null;
    abortRef.current?.abort();
  }, [tab]);
  useEffect(
    () => () => {
      voiceRef.current?.stop();
      abortRef.current?.abort();
    },
    [],
  );

  // "Done" glows briefly, then she settles.
  useEffect(() => {
    if (conv.phase !== "done") return;
    const t = window.setTimeout(() => dispatch({ type: "settle" }), 1600);
    return () => window.clearTimeout(t);
  }, [conv.phase, dispatch]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conv.messages]);

  const face: GenesisFaceState = override ?? faceStateFor(conv.phase);
  const voiceOn = conv.voice !== "off";
  const streaming = conv.voice === "off" && conv.replying != null;
  const hasText = draft.trim().length > 0;

  const sendText = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text) return;
      if (voiceRef.current?.live) {
        dispatch({ type: "voice/user-text", id: nextId("u"), text });
        voiceRef.current.sendText(text);
        setDraft("");
        return;
      }
      const id = nextId("u");
      const replyId = nextId("g");
      const history = historyForModel([...conv.messages, { id, role: "user", text, via: "text" }]);
      dispatch({ type: "text/send", id, replyId, text });
      setDraft("");
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        await streamChat(history, closetLines, (delta) => dispatch({ type: "text/delta", replyId, delta }), ctrl.signal);
        dispatch({ type: "text/done", replyId });
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") {
          dispatch({ type: "text/fail", replyId, notice: null });
        } else {
          failedUserId.current = id;
          dispatch({ type: "text/fail", replyId, notice: err instanceof GenesisNetError ? err.notice : makeNotice("error") });
        }
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
      }
    },
    [closetLines, conv.messages, dispatch],
  );

  const startVoice = useCallback(() => {
    if (voiceRef.current) return;
    const v = new GenesisVoice({
      connect: () => connectGeminiLive(`${GENESIS_INSTRUCTIONS} ${closetPrompt(closetLines)} You are speaking out loud in a live voice conversation.`),
      dispatch,
      level,
    });
    voiceRef.current = v;
    v.start().catch((err) => {
      if (voiceRef.current === v) voiceRef.current = null;
      const n = err instanceof VoiceError || err instanceof GenesisNetError ? err.notice : noticeForError(err);
      dispatch({ type: "voice/fail", notice: n });
    });
  }, [closetLines, dispatch]);

  const endVoice = useCallback(() => {
    const v = voiceRef.current;
    voiceRef.current = null;
    if (v) v.stop();
    else dispatch({ type: "voice/end" });
  }, [dispatch]);

  /** Every entry point goes through the one-time opt-in first. */
  const withConsent = useCallback(
    (p: NonNullable<Pending>) => {
      lastAttempt.current = p;
      if (consent) {
        if (p.kind === "text") void sendText(p.text);
        else startVoice();
        return;
      }
      setAsking(p);
    },
    [consent, sendText, startVoice],
  );

  const allow = () => {
    setGenesisConsent(true);
    setConsent(true);
    const p = asking;
    setAsking(null);
    setShowPrivacy(false);
    if (p?.kind === "text") void sendText(p.text);
    else if (p?.kind === "voice") startVoice();
  };

  const decline = () => {
    setAsking(null);
    setShowPrivacy(false);
  };

  const revoke = () => {
    endVoice();
    abortRef.current?.abort();
    setGenesisConsent(false);
    setConsent(false);
    setShowPrivacy(false);
  };

  const onPrimary = () => {
    if (hasText && !streaming) return withConsent({ kind: "text", text: draft });
    if (voiceOn) return endVoice();
    if (streaming) return abortRef.current?.abort();
    withConsent({ kind: "voice" });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (hasText && !streaming) withConsent({ kind: "text", text: draft });
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (hasText && !streaming) withConsent({ kind: "text", text: draft });
    }
  };

  const noticeAction = (kind: NoticeKind) => {
    if (kind === "mic-denied" || kind === "no-mic") {
      dispatch({ type: "notice/clear" });
      inputRef.current?.focus();
      return;
    }
    if (kind === "offline" || kind === "unreachable" || kind === "error" || kind === "not-configured") {
      dispatch({ type: "notice/clear" });
      const p = lastAttempt.current;
      if (p?.kind === "voice") startVoice();
      else if (p?.kind === "text" && conv.voice === "off") {
        if (failedUserId.current) dispatch({ type: "message/drop", id: failedUserId.current });
        failedUserId.current = null;
        void sendText(p.text);
      }
      return;
    }
    dispatch({ type: "notice/clear" });
  };

  const status = statusLabel(conv);
  const chatting = conv.messages.length > 0 || voiceOn;
  const primaryLabel = hasText && !streaming ? "Send" : voiceOn ? "End voice" : streaming ? "Stop reply" : "Talk to Genesis";
  const consentCard = asking != null || showPrivacy;

  return (
    <div className={cn("genesis-page genesis-chat", chatting && "is-chatting")} data-screen="genesis" data-phase={conv.phase} data-voice={conv.voice}>
      <header className="genesis-mast genesis-chat-mast">
        <div className="genesis-mast-title">
          <h1>{GENESIS_NAME}</h1>
          <div className="genesis-mast-actions">
            <button type="button" className="genesis-chip" onClick={() => push({ type: "fashionSense" })} aria-label="Open Fashion Sense">
              <Shirt size={14} strokeWidth={1.5} />
              <span>Fashion Sense</span>
            </button>
            <button type="button" className="genesis-icon-btn" onClick={() => setShowPrivacy((v) => !v)} aria-label="Genesis privacy" aria-expanded={showPrivacy}>
              <ShieldCheck size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>
        <p>{GENESIS_LOCKUP}</p>
      </header>

      <div className="genesis-stage">
        {/* Only paint the warp while this tab is on screen. */}
        {tab === "genesis" && <GenesisFace state={face} level={level} />}
        <span className="genesis-status" aria-hidden>
          {conv.phase === "idle" && !voiceOn ? "Present" : status.replace("…", "")}
        </span>
      </div>
      <span className="sr-only" role="status" aria-live="polite">
        {status}
      </span>

      {consentCard && (
        <section className="genesis-consent" role="dialog" aria-label={GENESIS_CHAT_PRIVACY.title}>
          <h2>{GENESIS_CHAT_PRIVACY.title}</h2>
          <ul>
            {GENESIS_CHAT_PRIVACY.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <div className="genesis-consent-actions">
            {consent && !asking ? (
              <>
                <button type="button" className="genesis-chip" onClick={revoke}>
                  Turn off Genesis chat
                </button>
                <button type="button" className="genesis-chip is-gold" onClick={() => setShowPrivacy(false)}>
                  Keep talking
                </button>
              </>
            ) : (
              <>
                <button type="button" className="genesis-chip" onClick={decline}>
                  {GENESIS_CHAT_PRIVACY.decline}
                </button>
                <button type="button" className="genesis-chip is-gold" onClick={allow}>
                  {GENESIS_CHAT_PRIVACY.allow}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      <div className="genesis-thread" ref={listRef} aria-label="Conversation with Genesis">
        {conv.messages.length === 0 && !consentCard && (
          <div className="genesis-empty">
            <p>Type to her, or tap the waveform and just talk. She waits for you to pause.</p>
            <div className="genesis-suggest">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" className="genesis-chip" onClick={() => withConsent({ kind: "text", text: s })}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {conv.messages.map((m) => (
          <div key={m.id} className={cn("genesis-msg", m.role === "user" ? "is-user" : "is-genesis", m.pending && "is-pending", m.interrupted && "is-cut")}>
            {m.text || (m.pending ? <span className="genesis-dots" aria-label="Genesis is thinking" /> : null)}
          </div>
        ))}
      </div>

      {conv.notice && (
        <div className="genesis-notice" role="alert">
          <p>{conv.notice.text}</p>
          <div>
            <button type="button" className="genesis-chip" onClick={() => noticeAction(conv.notice!.kind)}>
              {conv.notice.kind === "mic-denied" || conv.notice.kind === "no-mic"
                ? "Type instead"
                : conv.notice.kind === "offline" || conv.notice.kind === "unreachable" || conv.notice.kind === "error" || conv.notice.kind === "not-configured"
                  ? "Try again"
                  : "OK"}
            </button>
            <button type="button" className="genesis-chip" onClick={() => dispatch({ type: "notice/clear" })} aria-label="Dismiss">
              Dismiss
            </button>
          </div>
        </div>
      )}

      <form className="genesis-composer" onSubmit={onSubmit}>
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          placeholder={status}
          aria-label="Message Genesis"
          enterKeyHint="send"
          maxLength={2000}
        />
        <button
          type="button"
          className={cn("genesis-primary", voiceOn && !hasText && "is-voice", streaming && "is-stop")}
          onClick={onPrimary}
          aria-label={primaryLabel}
          data-phase={conv.phase}
        >
          {hasText && !streaming ? (
            <ArrowUp size={18} strokeWidth={2} />
          ) : voiceOn ? (
            <>
              <span className="genesis-bars" aria-hidden>
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="genesis-end">End</span>
            </>
          ) : streaming ? (
            <Square size={14} fill="currentColor" />
          ) : (
            <AudioWaveform size={18} strokeWidth={2} />
          )}
        </button>
      </form>
    </div>
  );
}
