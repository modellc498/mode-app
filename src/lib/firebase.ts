import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  browserLocalPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  inMemoryPersistence,
  type Auth,
} from "firebase/auth";

/** True inside the iOS WKWebView shell (App.tsx injects this before the page loads). */
export function inNativeShell(): boolean {
  return typeof window !== "undefined" && Boolean((window as Window & { __MODE_NATIVE__?: boolean }).__MODE_NATIVE__);
}

let authInstance: Auth | null = null;
/**
 * In the WKWebView shell, getAuth() also installs the popup/redirect resolver, which loads Google's
 * auth iframe from firebaseapp.com. Embedded web views can't complete that handshake, and Auth then
 * stalls, so email sign-up never finishes. The shell gets plain persistence only (Google sign-in
 * runs natively and comes back as a credential).
 */
function authFor(app: FirebaseApp): Auth {
  if (authInstance) return authInstance;
  if (inNativeShell()) {
    try {
      authInstance = initializeAuth(app, {
        persistence: [indexedDBLocalPersistence, browserLocalPersistence, inMemoryPersistence],
      });
    } catch {
      authInstance = getAuth(app);
    }
  } else {
    authInstance = getAuth(app);
  }
  return authInstance;
}
import { getFirestore, type Firestore } from "firebase/firestore";

export function isFirebaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  );
}

export function getFirebase(): { app: FirebaseApp; auth: Auth; db: Firestore } | null {
  if (typeof window === "undefined") return null;
  if (!isFirebaseConfigured()) return null;
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };
  const app = getApps()[0] ?? initializeApp(config);
  return { app, auth: authFor(app), db: getFirestore(app) };
}
