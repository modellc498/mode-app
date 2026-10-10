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
  blocked: "Gemini couldn't answer that one. Try saying it another way.",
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

/** A Gemini Live server message (firebase/ai LiveSession.receive()), minus audio bytes. */
export type LiveMessage = {
  type?: string;
  modelTurn?: { parts?: { text?: string; inlineData?: { mimeType?: string; data?: string } }[] };
  turnComplete?: boolean;
  interrupted?: boolean;
  inputTranscription?: { text?: string };
  outputTranscription?: { text?: string };
};

/**
 * Gemini Live -> conversation actions. Gemini's server VAD has no explicit
 * "speech started" event: the first input transcription of a turn is the
 * user speaking (and is barge-in if she was talking); `interrupted` is the
 * server confirming the barge-in; `turnComplete` ends her reply.
 */
export class LiveMapper {
  private turn = 0;
  private userId: string | null = null;
  private userText = "";
  private replyId: string | null = null;

  map(m: LiveMessage): ConvAction[] {
    if (m.type && m.type !== "serverContent") return [];
    const out: ConvAction[] = [];
    const heard = m.inputTranscription?.text;
    if (heard) {
      if (!this.userId) {
        this.userId = `vu${++this.turn}`;
        this.userText = "";
        out.push({ type: "voice/speech-started" });
        if (this.replyId) {
          out.push({ type: "voice/response-done", responseId: this.replyId });
          this.replyId = null;
        }
      }
      this.userText += heard;
      out.push({ type: "voice/user-transcript", itemId: this.userId, text: this.userText.trim() });
    }
    const audio = m.modelTurn?.parts?.some((p) => p.inlineData?.mimeType?.startsWith("audio/"));
    const said = m.outputTranscription?.text;
    if ((audio || said) && !this.replyId) {
      this.replyId = `vg${++this.turn}`;
      if (this.userId) out.push({ type: "voice/speech-stopped" });
      this.userId = null;
      out.push({ type: "voice/response-created", responseId: this.replyId });
    }
    if (audio) out.push({ type: "voice/audio" });
    if (said && this.replyId) out.push({ type: "voice/reply-delta", responseId: this.replyId, delta: said });
    if (m.interrupted && this.replyId) {
      out.push({ type: "voice/response-done", responseId: this.replyId });
      this.replyId = null;
    }
    if (m.turnComplete) {
      if (this.replyId) out.push({ type: "voice/response-done", responseId: this.replyId });
      this.replyId = null;
      this.userId = null;
    }
    return out;
  }
}

/** Last N turns as model history (text only). */
export function historyForModel(messages: readonly Message[], max = 16): { role: "user" | "assistant"; content: string }[] {
  return messages
    .filter((m) => m.text.trim())
    .slice(-max)
    .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text.slice(0, 2000) }));
}
