/** One-time opt-in for the Genesis conversation (texts + voice go to Google Gemini via Firebase AI Logic). */
const KEY = "mode.genesis.chatConsent.v1";

export function hasGenesisConsent(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "yes";
  } catch {
    return false;
  }
}

export function setGenesisConsent(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, "yes");
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: consent lasts for this session only */
  }
}
