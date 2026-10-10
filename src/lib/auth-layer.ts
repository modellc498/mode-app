import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  OAuthProvider,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as fsSignOut,
  signInWithCredential,
  updateProfile,
  type User,
} from "firebase/auth";
import { DEMO_USER_ID } from "./constants";
import { getFirebase, inNativeShell, isFirebaseConfigured } from "./firebase";

type NativeAuthDetail = { requestId?: string; ok: boolean; idToken?: string; accessToken?: string; cancelled?: boolean; error?: string };

/** Which sign-in providers the native shell runs itself (Google can't run inside a web view). */
export function nativeAuthProviders(): string[] {
  if (typeof window === "undefined") return [];
  const list = (window as Window & { __MODE_NATIVE_AUTH__?: string[] }).__MODE_NATIVE_AUTH__;
  return Array.isArray(list) ? list : [];
}

function postNative(msg: Record<string, unknown>) {
  const rn = (window as Window & { ReactNativeWebView?: { postMessage: (m: string) => void } }).ReactNativeWebView;
  if (!rn) throw new Error("Native sign-in is not available in this build.");
  rn.postMessage(JSON.stringify({ source: "mode", ...msg }));
}

function nativeGoogleToken(): Promise<NativeAuthDetail> {
  const requestId = `g${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("mode-native-auth", onResult);
      reject(new Error("Google sign-in timed out. Try again."));
    }, 120000);
    function onResult(e: Event) {
      const d = (e as CustomEvent<NativeAuthDetail>).detail;
      if (!d || d.requestId !== requestId) return;
      window.clearTimeout(timer);
      window.removeEventListener("mode-native-auth", onResult);
      resolve(d);
    }
    window.addEventListener("mode-native-auth", onResult);
    try {
      postNative({ kind: "auth-google", requestId });
    } catch (err) {
      window.clearTimeout(timer);
      window.removeEventListener("mode-native-auth", onResult);
      reject(err);
    }
  });
}

const AUTH_MESSAGES: Record<string, string> = {
  "auth/email-already-in-use": "An account with that email already exists. Sign in instead.",
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/weak-password": "Use a password with at least 6 characters.",
  "auth/missing-password": "Enter a password.",
  "auth/invalid-credential": "Email or password is incorrect.",
  "auth/wrong-password": "Email or password is incorrect.",
  "auth/user-not-found": "No account with that email. Create one first.",
  "auth/too-many-requests": "Too many attempts. Wait a minute and try again.",
  "auth/network-request-failed": "No connection to MODE's servers. Check your internet and try again.",
  "auth/operation-not-allowed": "This sign-in method isn't turned on yet.",
  "auth/unauthorized-domain": "This app address isn't authorized for sign-in yet.",
  "auth/popup-blocked": "The sign-in window was blocked.",
  "auth/user-disabled": "This account has been disabled.",
};

/** Plain-language auth errors; keeps the Firebase code so screenshots are diagnosable. */
export function friendlyAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code;
  if (code && AUTH_MESSAGES[code]) return Object.assign(new Error(`${AUTH_MESSAGES[code]} (${code})`), { code });
  if (code) return Object.assign(new Error(`Sign-in failed (${code}).`), { code });
  return err instanceof Error ? err : new Error("Sign-in failed.");
}

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${what} is taking too long. Check your connection and try again.`)), ms)),
  ]);
}
import type { ModeUser } from "./types";
import { DEMO_PROFILE } from "./seed-data";

export type Unsub = () => void;

const SESSION = "mode-demo-session";
const USERS = "mode-demo-users";

type DemoRecord = ModeUser & { password?: string };

function mapUser(u: User, provider: ModeUser["provider"]): ModeUser {
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoURL: u.photoURL,
    emailVerified: u.emailVerified,
    provider,
  };
}

function loadUsers(): Record<string, DemoRecord> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(USERS) || "{}") as Record<
      string,
      DemoRecord
    >;
  } catch {
    return {};
  }
}

function saveUsers(map: Record<string, DemoRecord>) {
  if (typeof window === "undefined") return;
  localStorage.setItem(USERS, JSON.stringify(map));
}

function loadSession(): ModeUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION);
    return raw ? (JSON.parse(raw) as ModeUser) : null;
  } catch {
    return null;
  }
}

function saveSession(u: ModeUser | null) {
  if (typeof window === "undefined") return;
  if (!u) localStorage.removeItem(SESSION);
  else localStorage.setItem(SESSION, JSON.stringify(u));
}

const demoListeners = new Set<(u: ModeUser | null) => void>();

function emitDemo(u: ModeUser | null) {
  saveSession(u);
  demoListeners.forEach((cb) => cb(u));
}

function ensureDemoUser(): DemoRecord {
  const users = loadUsers();
  if (!users[DEMO_USER_ID]) {
    users[DEMO_USER_ID] = {
      uid: DEMO_USER_ID,
      email: "avery@mode.studio",
      displayName: DEMO_PROFILE.displayName,
      photoURL: DEMO_PROFILE.photoURL,
      emailVerified: true,
      provider: "demo",
    };
    saveUsers(users);
  }
  return users[DEMO_USER_ID];
}

export type AuthLayer = {
  mode: "firebase" | "demo";
  subscribe: (cb: (u: ModeUser | null) => void) => Unsub;
  signInGoogle: () => Promise<ModeUser>;
  signInApple: () => Promise<ModeUser>;
  signInEmail: (email: string, password: string) => Promise<ModeUser>;
  signUpEmail: (email: string, password: string, name: string) => Promise<ModeUser>;
  sendVerification: () => Promise<void>;
  reload: () => Promise<ModeUser | null>;
  markVerifiedDemo: () => Promise<ModeUser | null>;
  signOut: () => Promise<void>;
  enterDemo: () => Promise<ModeUser>;
};

export function getAuthLayer(): AuthLayer {
  if (!isFirebaseConfigured()) {
    return {
      mode: "demo",
      subscribe(cb) {
        demoListeners.add(cb);
        cb(loadSession());
        return () => {
          demoListeners.delete(cb);
        };
      },
      async signInGoogle() {
        const u = ensureDemoUser();
        emitDemo(u);
        return u;
      },
      async signInApple() {
        const u = ensureDemoUser();
        emitDemo(u);
        return u;
      },
      async enterDemo() {
        const u = ensureDemoUser();
        emitDemo(u);
        return u;
      },
      async signInEmail(email, password) {
        const users = loadUsers();
        const found = Object.values(users).find(
          (x) => x.email?.toLowerCase() === email.toLowerCase(),
        );
        if (!found || (found.password && found.password !== password)) {
          throw new Error("Email or password is incorrect.");
        }
        emitDemo(found);
        return found;
      },
      async signUpEmail(email, password, name) {
        const users = loadUsers();
        if (
          Object.values(users).some(
            (x) => x.email?.toLowerCase() === email.toLowerCase(),
          )
        ) {
          throw new Error("An account with that email already exists.");
        }
        const rec: DemoRecord = {
          uid: `user_${Math.random().toString(36).slice(2, 10)}`,
          email,
          displayName: name,
          photoURL: "",
          emailVerified: false,
          provider: "password",
          password,
        };
        users[rec.uid] = rec;
        saveUsers(users);
        emitDemo(rec);
        return rec;
      },
      async sendVerification() {
        return;
      },
      async reload() {
        return loadSession();
      },
      async markVerifiedDemo() {
        const cur = loadSession();
        if (!cur) return null;
        const users = loadUsers();
        const rec = users[cur.uid];
        if (rec) {
          rec.emailVerified = true;
          users[cur.uid] = rec;
          saveUsers(users);
          emitDemo(rec);
          return rec;
        }
        const next = { ...cur, emailVerified: true };
        emitDemo(next);
        return next;
      },
      async signOut() {
        emitDemo(null);
      },
    };
  }

  const fb = getFirebase();
  if (!fb) throw new Error("Firebase failed to initialize");
  const { auth } = fb;
  const providerOf = (u: User): ModeUser["provider"] => {
    const p = u.providerData[0]?.providerId;
    if (p === "google.com") return "google";
    if (p === "password") return "password";
    return "demo";
  };

  return {
    mode: "firebase",
    subscribe(cb) {
      return onAuthStateChanged(auth, (u) =>
        cb(u ? mapUser(u, providerOf(u)) : null),
      );
    },
    async signInGoogle() {
      if (nativeAuthProviders().includes("google")) {
        // iOS shell: Google forbids OAuth inside web views, so the native Google SDK signs in and
        // hands us the ID token; Firebase accepts it as a credential.
        const res = await nativeGoogleToken();
        if (!res.ok || !res.idToken) throw new Error(res.cancelled ? "Google sign-in was cancelled." : res.error || "Google sign-in failed.");
        try {
          const cred = await signInWithCredential(auth, GoogleAuthProvider.credential(res.idToken, res.accessToken));
          return mapUser(cred.user, "google");
        } catch (err) {
          const code = (err as { code?: string })?.code;
          if (code === "auth/invalid-credential") throw new Error(`Google sign-in was rejected by MODE's server. Try again. (${code})`);
          throw friendlyAuthError(err);
        }
      }
      if (inNativeShell()) throw new Error("Google sign-in needs the latest MODE build.");
      const provider = new GoogleAuthProvider();
      try {
        const cred = await signInWithPopup(auth, provider);
        return mapUser(cred.user, "google");
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
          await signInWithRedirect(auth, provider);
          throw new Error("Redirecting to Google…");
        }
        throw friendlyAuthError(err);
      }
    },
    async signInApple() {
      if (inNativeShell()) throw new Error("Sign in with Apple is coming soon. Use email or Google for now.");
      const provider = new OAuthProvider("apple.com");
      provider.addScope("email");
      provider.addScope("name");
      try {
        const cred = await signInWithPopup(auth, provider);
        return mapUser(cred.user, "google");
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
          await signInWithRedirect(auth, provider);
          throw new Error("Redirecting to Apple…");
        }
        throw friendlyAuthError(err);
      }
    },
    async enterDemo() {
      throw new Error("Demo login is disabled when Firebase is configured. Use Google or email.");
    },
    async signInEmail(email, password) {
      try {
        const cred = await withTimeout(signInWithEmailAndPassword(auth, email, password), 20000, "Signing in");
        return mapUser(cred.user, "password");
      } catch (err) {
        throw friendlyAuthError(err);
      }
    },
    async signUpEmail(email, password, name) {
      let cred;
      try {
        cred = await withTimeout(createUserWithEmailAndPassword(auth, email, password), 20000, "Creating your account");
      } catch (err) {
        throw friendlyAuthError(err);
      }
      // The account exists now; profile name and the verification email must not undo that.
      await updateProfile(cred.user, { displayName: name }).catch(() => undefined);
      await sendEmailVerification(cred.user).catch(() => undefined);
      return mapUser(cred.user, "password");
    },
    async sendVerification() {
      if (auth.currentUser) await sendEmailVerification(auth.currentUser);
    },
    async reload() {
      if (!auth.currentUser) return null;
      await reload(auth.currentUser);
      return mapUser(auth.currentUser, providerOf(auth.currentUser));
    },
    async markVerifiedDemo() {
      return this.reload();
    },
    async signOut() {
      if (nativeAuthProviders().includes("google")) {
        try {
          postNative({ kind: "auth-signout" });
        } catch {
          /* web */
        }
      }
      await fsSignOut(auth);
    },
  };
}
