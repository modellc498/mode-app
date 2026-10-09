/**
 * Genesis conversation state machine (pure). The Genesis tab renders it; the
 * face state is derived from it (faceStateFor), so nobody sets the face by hand.
 *
 * Text:  text/send -> thinking -> text/delta (speaking) -> text/done (success) -> settle (idle)
 * Voice: voice/connecting -> voice/open (listening) -> speech-started (listening, barge-in)
 *        -> user-committed (thinking) -> reply-delta/audio (speaking) -> response-done
 *        -> playback-done (listening) ... -> voice/end (success) -> settle (idle)
 */
import type { GenesisFaceState } from "@/components/genesis/GenesisFace";

export type Phase = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "done";
export type NoticeKind = "offline" | "unreachable" | "not-configured" | "mic-denied" | "no-mic" | "rate-limited" | "blocked" | "error";
export type Notice = { kind: NoticeKind; text: string };

export type Message = {
  id: string;
  role: "user" | "genesis";
  text: string;
  via: "text" | "voice";
  pending?: boolean;
  interrupted?: boolean;
};

export type ConvState = {
  phase: Phase;
  voice: "off" | "connecting" | "live";
  messages: Message[];
  notice: Notice | null;
  /** Reply ids whose audio is still playing or streaming. */
  replying: string | null;
};

export const initialConversation: ConvState = { phase: "idle", voice: "off", messages: [], notice: null, replying: null };

export type ConvAction =
  | { type: "text/send"; id: string; replyId: string; text: string }
  | { type: "text/delta"; replyId: string; delta: string }
  | { type: "text/done"; replyId: string }
  | { type: "text/fail"; replyId: string; notice: Notice | null }
  | { type: "voice/connecting" }
  | { type: "voice/open" }
  | { type: "voice/speech-started" }
  | { type: "voice/speech-stopped" }
  | { type: "voice/user-text"; id: string; text: string }
  | { type: "voice/user-committed"; itemId: string }
  | { type: "voice/user-transcript"; itemId: string; text: string }
  | { type: "voice/response-created"; responseId: string }
  | { type: "voice/reply-delta"; responseId: string; delta: string }
  | { type: "voice/reply-final"; responseId: string; text: string }
  | { type: "voice/audio" }
  | { type: "voice/response-done"; responseId: string }
  | { type: "voice/playback-done" }
  | { type: "voice/end" }
  | { type: "voice/fail"; notice: Notice }
  | { type: "notice/set"; notice: Notice }
  | { type: "notice/clear" }
  | { type: "message/drop"; id: string }
  | { type: "settle" }
  | { type: "reset" };

export const NOTICES: Record<NoticeKind, string> = {
  offline: "You're offline. Check your connection and try again.",
  unreachable: "Genesis can't reach her server right now. Try again soon.",
  "not-configured": "Genesis isn't connected to her mind yet. Try again soon.",
  "mic-denied": "Microphone is off for MODE. Turn it on in Settings › MODE › Microphone, or type to her.",
  "no-mic": "No microphone is available here. You can still type to Genesis.",
  "rate-limited": "Genesis needs a moment. Try again in a minute.",
  blocked: "Genesis only takes words, never photos. Fashion Sense reads photos on your phone.",
  error: "Something interrupted Genesis. Try again.",
};

export function notice(kind: NoticeKind): Notice {
  return { kind, text: NOTICES[kind] };
}

function upsert(list: Message[], id: string, patch: (m: Message | undefined) => Message): Message[] {
  const i = list.findIndex((m) => m.id === id);
  if (i < 0) return [...list, patch(undefined)];
  const next = list.slice();
  next[i] = patch(list[i]);
  return next;
}

function finishPending(list: Message[], interrupted = false): Message[] {
  return list
    .filter((m) => !(m.pending && m.role === "genesis" && !m.text))
    .map((m) => (m.pending ? { ...m, pending: false, interrupted: interrupted && m.role === "genesis" ? true : m.interrupted } : m));
}

export function conversationReducer(s: ConvState, a: ConvAction): ConvState {
  switch (a.type) {
    case "text/send":
      return {
        ...s,
        phase: "thinking",
        notice: null,
        replying: a.replyId,
        messages: [
          ...finishPending(s.messages),
          { id: a.id, role: "user", text: a.text, via: "text" },
          { id: a.replyId, role: "genesis", text: "", via: "text", pending: true },
        ],
      };
    case "text/delta":
      return {
        ...s,
        phase: "speaking",
        messages: upsert(s.messages, a.replyId, (m) => ({
          id: a.replyId,
          role: "genesis",
          via: "text",
          pending: true,
          ...m,
          text: (m?.text ?? "") + a.delta,
        })),
      };
    case "text/done":
      return {
        ...s,
        phase: "done",
        replying: null,
        messages: s.messages
          .map((m) => (m.id === a.replyId ? { ...m, pending: false } : m))
          .filter((m) => !(m.id === a.replyId && !m.text)),
      };
    case "text/fail":
      return {
        ...s,
        phase: "idle",
        replying: null,
        notice: a.notice,
        messages: s.messages
          .filter((m) => !(m.id === a.replyId && !m.text))
          .map((m) => (m.id === a.replyId ? { ...m, pending: false, interrupted: true } : m)),
      };
    case "voice/connecting":
      return { ...s, voice: "connecting", phase: "connecting", notice: null };
    case "voice/open":
      return { ...s, voice: "live", phase: "listening" };
    case "voice/speech-started":
      // Barge-in: whatever Genesis was saying is cut off.
      if (s.voice !== "live") return s;
      return { ...s, phase: "listening", replying: null, messages: finishPending(s.messages, s.phase === "speaking") };
    case "voice/speech-stopped":
      return s.voice === "live" ? { ...s, phase: "thinking" } : s;
    case "voice/user-text":
      return {
        ...s,
        phase: "thinking",
        notice: null,
        messages: [...finishPending(s.messages, s.phase === "speaking"), { id: a.id, role: "user", text: a.text, via: "text" }],
      };
    case "voice/user-committed":
      return {
        ...s,
        phase: "thinking",
        messages: upsert(s.messages, a.itemId, (m) => m ?? { id: a.itemId, role: "user", text: "", via: "voice", pending: true }),
      };
    case "voice/user-transcript":
      return {
        ...s,
        messages: upsert(s.messages, a.itemId, (m) => ({
          id: a.itemId,
          role: "user",
          via: "voice",
          ...m,
          text: a.text,
          pending: false,
        })),
      };
    case "voice/response-created":
      return { ...s, phase: s.phase === "listening" ? "thinking" : s.phase, replying: a.responseId };
    case "voice/reply-delta":
      return {
        ...s,
        phase: "speaking",
        replying: a.responseId,
        messages: upsert(s.messages, a.responseId, (m) => ({
          id: a.responseId,
          role: "genesis",
          via: "voice",
          pending: true,
          ...m,
          text: (m?.text ?? "") + a.delta,
        })),
      };
    case "voice/reply-final":
      return {
        ...s,
        messages: upsert(s.messages, a.responseId, (m) => ({
          id: a.responseId,
          role: "genesis",
          via: "voice",
          ...m,
          text: a.text || m?.text || "",
          pending: true,
        })),
      };
    case "voice/audio":
      return s.voice === "live" ? { ...s, phase: "speaking" } : s;
    case "voice/response-done":
      return {
        ...s,
        messages: s.messages
          .map((m) => (m.id === a.responseId ? { ...m, pending: false } : m))
          .filter((m) => !(m.id === a.responseId && !m.text)),
      };
    case "voice/playback-done":
      return s.voice === "live" && (s.phase === "speaking" || s.phase === "thinking")
        ? { ...s, phase: "listening", replying: null }
        : s;
    case "voice/end":
      return {
        ...s,
        voice: "off",
        replying: null,
        phase: s.messages.some((m) => m.role === "genesis" && m.text) ? "done" : "idle",
        messages: finishPending(s.messages, s.phase === "speaking").filter((m) => m.text || m.role === "genesis"),
      };
    case "voice/fail":
      return { ...s, voice: "off", phase: "idle", replying: null, notice: a.notice, messages: finishPending(s.messages) };
    case "notice/set":
      return { ...s, notice: a.notice };
    case "notice/clear":
      return { ...s, notice: null };
    case "message/drop":
      return { ...s, messages: s.messages.filter((m) => m.id !== a.id) };
    case "settle":
      return s.phase === "done" ? { ...s, phase: s.voice === "live" ? "listening" : "idle" } : s;
    case "reset":
      return { ...initialConversation };
    default:
      return s;
  }
}

/** The face is driven by the conversation, never by buttons. */
export function faceStateFor(phase: Phase): GenesisFaceState {
  switch (phase) {
    case "connecting":
    case "thinking":
      return "thinking";
    case "listening":
      return "listening";
    case "speaking":
      return "speaking";
    case "done":
      return "success";
    default:
      return "idle";
  }
}

export function statusLabel(s: ConvState): string {
  switch (s.phase) {
    case "connecting":
      return "Connecting…";
    case "listening":
      return "Listening…";
    case "thinking":
      return "Thinking…";
    case "speaking":
      return "Speaking…";
    default:
      return s.voice === "live" ? "Listening…" : "Message Genesis";
  }
}

/** xAI realtime server event -> conversation actions. Audio bytes are handled by the voice engine. */
export function realtimeToActions(evt: { type?: string; [k: string]: unknown }): ConvAction[] {
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const rid = (e: Record<string, unknown>) =>
    str(e.response_id) || str((e.response as { id?: string } | undefined)?.id) || str(e.item_id) || "reply";
  switch (evt.type) {
    case "input_audio_buffer.speech_started":
      return [{ type: "voice/speech-started" }];
    case "input_audio_buffer.speech_stopped":
      return [{ type: "voice/speech-stopped" }];
    case "input_audio_buffer.committed":
      return evt.item_id ? [{ type: "voice/user-committed", itemId: str(evt.item_id) }] : [];
    case "conversation.item.input_audio_transcription.updated":
    case "conversation.item.input_audio_transcription.completed": {
      const text = str(evt.transcript) || str(evt.text);
      return evt.item_id && text ? [{ type: "voice/user-transcript", itemId: str(evt.item_id), text }] : [];
    }
    case "response.created":
      return [{ type: "voice/response-created", responseId: rid(evt) }];
    case "response.output_audio_transcript.delta":
    case "response.audio_transcript.delta":
    case "response.output_text.delta":
    case "response.text.delta":
      return str(evt.delta) ? [{ type: "voice/reply-delta", responseId: rid(evt), delta: str(evt.delta) }] : [];
    case "response.output_audio_transcript.done":
    case "response.audio_transcript.done":
      return [{ type: "voice/reply-final", responseId: rid(evt), text: str(evt.transcript) }];
    case "response.output_audio.delta":
    case "response.audio.delta":
      return [{ type: "voice/audio" }];
    case "response.done":
      return [{ type: "voice/response-done", responseId: rid(evt) }];
    case "error": {
      const e = (evt.error ?? {}) as { message?: string; code?: string };
      const msg = `${e.code ?? ""} ${e.message ?? ""}`.toLowerCase();
      if (/auth|token|unauthor|expired/.test(msg)) return [{ type: "voice/fail", notice: notice("not-configured") }];
      return [{ type: "notice/set", notice: notice("error") }];
    }
    default:
      return [];
  }
}

/** Last N turns as model history (text only). */
export function historyForModel(messages: readonly Message[], max = 16): { role: "user" | "assistant"; content: string }[] {
  return messages
    .filter((m) => m.text.trim())
    .slice(-max)
    .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text.slice(0, 2000) }));
}
