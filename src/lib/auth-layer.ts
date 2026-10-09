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
  updateProfile,
  type User,
} from "firebase/auth";
import { DEMO_USER_ID } from "./constants";
import { getFirebase, isFirebaseConfigured } from "./firebase";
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
          photoURL: "/mode-logo.png",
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
        throw err;
      }
    },
    async signInApple() {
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
        throw err;
      }
    },
    async enterDemo() {
      throw new Error("Demo login is disabled when Firebase is configured. Use Google or email.");
    },
    async signInEmail(email, password) {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      return mapUser(cred.user, "password");
    },
    async signUpEmail(email, password, name) {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: name, photoURL: "/mode-logo.png" });
      await sendEmailVerification(cred.user);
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
      await fsSignOut(auth);
    },
  };
}
