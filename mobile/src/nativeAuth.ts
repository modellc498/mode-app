/**
 * Native Google Sign-In for the WebView shell. Google blocks OAuth inside embedded web views
 * (WKWebView: "disallowed_useragent"), so the web asks the shell, which runs the native Google
 * SDK and hands back the Google ID token. The web then signs in to Firebase with
 * signInWithCredential(GoogleAuthProvider.credential(idToken)).
 */
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from "@react-native-google-signin/google-signin";

// iOS OAuth client of Firebase project mode-5c5e1 (CLIENT_ID in GoogleService-Info.plist). Public, not a secret.
const IOS_CLIENT_ID = "732640249809-7o45arcf3t9jvhol2cng19fvvq7bien8.apps.googleusercontent.com";

let configured = false;

export type NativeAuthResult =
  | { ok: true; provider: "google"; idToken: string; accessToken?: string }
  | { ok: false; provider: "google"; cancelled?: boolean; error: string };

export async function nativeGoogleSignIn(): Promise<NativeAuthResult> {
  try {
    if (!configured) {
      GoogleSignin.configure({ iosClientId: IOS_CLIENT_ID });
      configured = true;
    }
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) return { ok: false, provider: "google", cancelled: true, error: "Google sign-in was cancelled." };
    let idToken = res.data.idToken;
    let accessToken: string | undefined;
    try {
      const tokens = await GoogleSignin.getTokens();
      idToken = tokens.idToken || idToken;
      accessToken = tokens.accessToken;
    } catch {
      /* idToken from signIn is enough */
    }
    if (!idToken) return { ok: false, provider: "google", error: "Google did not return an ID token." };
    return { ok: true, provider: "google", idToken, accessToken };
  } catch (err) {
    if (isErrorWithCode(err) && (err.code === statusCodes.SIGN_IN_CANCELLED || err.code === statusCodes.IN_PROGRESS)) {
      return { ok: false, provider: "google", cancelled: true, error: "Google sign-in was cancelled." };
    }
    return { ok: false, provider: "google", error: err instanceof Error ? err.message : String(err) };
  }
}

export async function nativeGoogleSignOut() {
  try {
    await GoogleSignin.signOut();
  } catch {
    /* not signed in natively */
  }
}
