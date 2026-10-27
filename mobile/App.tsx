import Constants from "expo-constants";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import * as SplashScreen from "expo-splash-screen";
import { setAudioModeAsync } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Linking,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  Vibration,
  View,
} from "react-native";
import { WebView } from "react-native-webview";

import { getModeUrl, getWebSource, isLoopbackModeUrl } from "./src/modeUrl";
import { LocalWebServer, bundledWebRoot } from "./src/server/localServer";
import { LensDiagOverlay } from "./src/LensDiagOverlay";
import { lensDiag } from "./src/lensDiag";
import { NativeLens, type LensCapture, type LensCommand } from "./src/NativeLens";
import { runVerificationIap, startVerificationIap } from "./src/verificationIap";
import { nativeGoogleSignIn, nativeGoogleSignOut } from "./src/nativeAuth";

void SplashScreen.preventAutoHideAsync();

// Build 23 silence: WKWebView Web Audio follows the app's AVAudioSession, whose default category
// (soloAmbient) is muted by the Ring/Silent switch. Use playback so the splash hum, water tap, drag
// swish and lens enter are heard with the switch on silent; mix with whatever else is playing.
// Build 28 loudspeaker: a capture session with the microphone attached reconfigures the app's shared AVAudioSession
// to playAndRecord, and that category stays after the camera closes (later sounds would come out of the quiet
// earpiece). We put the playback category (always the loudspeaker) back when the camera closes and whenever the
// app returns.
// Build 31 camera (react-native-vision-camera): while the camera is open JS never touches the audio session. The
// AVCaptureSession configures it itself when the mic is attached (iOS default); any rewrite mid-capture would cut
// the microphone out from under a clip.
const PLAYBACK_MODE = { playsInSilentMode: true, interruptionMode: "mixWithOthers", allowsRecording: false, shouldPlayInBackground: false, shouldRouteThroughEarpiece: false } as const;
function speakerPlayback() {
  void setAudioModeAsync(PLAYBACK_MODE).catch(() => undefined);
}
speakerPlayback();

// Launch: the native launch screen (app.json expo-splash-screen), this cover and the web splash's
// first intro frame (measured: pure #000000, the dark before the ignition point) are the same colour, so the
// launch is one continuous black screen. The page ground under the cover is #050308 (never shown).
const LAUNCH_DARK = "#000000";
const LAUNCH_FADE_MS = 280;
const LAUNCH_SAFETY_MS = 4000;
/**
 * Build 32: closing the camera stops the capture session first (isActive false) and unmounts it this much later.
 * Tearing the preview layer and session down while they still run is the VisionCamera 5 teardown race
 * (margelo/react-native-vision-camera#4026: AVCaptureSession dealloc inside a CA commit).
 */
const LENS_CLOSE_MS = 350;

export default function App() {
  const [modeUrl, setModeUrl] = useState<string | null>(null);
  const serverRef = useRef<LocalWebServer | null>(null);
  const webViewRef = useRef<WebView>(null);
  const [, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  // lensOn: the web wants the camera (WebView goes transparent). lensMounted/lensActive: the native lens view and
  // its running session; on close the session stops first and the view goes LENS_CLOSE_MS later.
  const [lensOn, setLensOn] = useState(false);
  const [lensMounted, setLensMounted] = useState(false);
  const [lensActive, setLensActive] = useState(false);
  const [lensKey, setLensKey] = useState(0);
  const [lensVideo, setLensVideo] = useState(false);
  const lensClose = useRef<{ timer: ReturnType<typeof setTimeout> | null; reopen: boolean }>({ timer: null, reopen: false });
  const [lensFacing, setLensFacing] = useState<"back" | "front">("back");
  const [lensCommand, setLensCommand] = useState<LensCommand | null>(null);
  const lensSeq = useRef(0);

  const lensLive = useRef(false);
  const openLens = useCallback(() => {
    setLensOn(true);
    const c = lensClose.current;
    if (lensLive.current && !c.timer) return; // already open (a repeated "open" must not restart the session)
    if (c.timer) {
      // Still closing the previous one: open a fresh session as soon as it is gone.
      c.reopen = true;
      lensDiag.stage("open-queued");
      return;
    }
    lensDiag.reset();
    lensDiag.stage("open");
    lensLive.current = true;
    setLensKey((k) => k + 1);
    setLensMounted(true);
    setLensActive(true);
  }, []);
  const closeLens = useCallback(() => {
    setLensOn(false);
    setLensVideo(false);
    setLensActive(false);
    const c = lensClose.current;
    c.reopen = false;
    if (c.timer) return;
    lensDiag.stage("close");
    c.timer = setTimeout(() => {
      c.timer = null;
      lensLive.current = false;
      setLensMounted(false);
      if (c.reopen) {
        c.reopen = false;
        // a fresh mount (new key) in the next frame, after the old view is gone
        setTimeout(() => {
          lensDiag.reset();
          lensDiag.stage("open", "after close");
          lensLive.current = true;
          setLensOn(true);
          setLensKey((k) => k + 1);
          setLensMounted(true);
          setLensActive(true);
        }, 16);
      }
    }, LENS_CLOSE_MS);
  }, []);
  useEffect(
    () => () => {
      if (lensClose.current.timer) clearTimeout(lensClose.current.timer);
    },
    [],
  );

  const hideNativeSplash = useCallback(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  // Launch cover: a plain LAUNCH_DARK view (no logo, no spinner) that replaces the native launch screen
  // pixel-for-pixel and stays over the WebView until the web splash reports its first complete frame
  // ("splash-ready"), then crossfades away. A safety timer drops it if that message never comes.
  const [covered, setCovered] = useState(true);
  const coverOpacity = useRef(new Animated.Value(1)).current;
  const revealed = useRef(false);
  const reveal = useCallback(() => {
    if (revealed.current) return;
    revealed.current = true;
    Animated.timing(coverOpacity, { toValue: 0, duration: LAUNCH_FADE_MS, useNativeDriver: true }).start(() => setCovered(false));
  }, [coverOpacity]);
  useEffect(() => {
    // Hard cap from launch so a stuck server can never leave a blank screen.
    const cap = setTimeout(reveal, 12000);
    return () => clearTimeout(cap);
  }, [reveal]);

  // Pick the web source once: the site bundled in this binary (served on
  // 127.0.0.1), or a hosted URL when no bundle is present (Expo Go / dev).
  useEffect(() => {
    let cancelled = false;
    const source = getWebSource();
    const root = source === "remote" ? null : bundledWebRoot();
    if (!root) {
      if (source === "bundle") {
        setLoading(false);
        hideNativeSplash();
        setError("This build is missing its bundled MODE web app.");
        return;
      }
      setModeUrl(getModeUrl());
      return;
    }
    const server = new LocalWebServer(root);
    serverRef.current = server;
    server
      .start()
      .then((url) => {
        if (!cancelled) setModeUrl(url);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoading(false);
        hideNativeSplash();
        setError(err instanceof Error ? err.message : "Could not start the bundled MODE web app.");
      });
    return () => {
      cancelled = true;
      void server.stop();
      serverRef.current = null;
    };
  }, [hideNativeSplash]);

  // Build 28 loudspeaker: camera closed -> playback. Camera open -> hands off (the capture session owns it).
  const lensWasOn = useRef(false);
  const lensOnRef = useRef(lensOn || lensMounted);
  lensOnRef.current = lensOn || lensMounted;
  const lensBusy = lensOn || lensMounted;
  useEffect(() => {
    if (lensBusy) {
      lensWasOn.current = true;
      return;
    }
    if (!lensWasOn.current) return;
    speakerPlayback();
    // AVCaptureSession tears down asynchronously and can re-apply its own session config; assert again.
    const t1 = setTimeout(speakerPlayback, 400);
    const t2 = setTimeout(speakerPlayback, 1500);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [lensBusy]);

  // iOS can tear down the listening socket while the app is suspended.
  useEffect(() => {
    let wasBackground = false;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") wasBackground = true;
      // Build 28: never come back on the earpiece. Build 29: but not while the camera is open - iOS fires "active"
      // right after the camera/microphone permission alerts, and switching to playback then cut the microphone
      // out from under the running capture session (every clip after the first grant failed).
      if (state === "active" && !lensOnRef.current) speakerPlayback();
      if (state === "active" && wasBackground) {
        wasBackground = false;
        void serverRef.current?.restart();
      }
    });
    return () => sub.remove();
  }, []);

  const retry = useCallback(() => {
    setError(null);
    setLoading(true);
    setReloadToken((n) => n + 1);
  }, []);

  // Safe-area insets, ONE source of truth: a native SafeAreaView probe sitting in the same box as the WebView. Its inner view's
  // layout.y is exactly how far the status bar / Dynamic Island overlaps the WebView's top (59 when the WebView is full screen,
  // 0 when the WebView already starts below the status bar); what remains below it is the home-indicator overlap. They go to the
  // web app as --mode-safe-top / --mode-safe-bottom. There is deliberately NO floor from Constants.statusBarHeight any more: when
  // the WebView frame already starts under the status bar that floor made the web pad a second time (build 43: header ~45px too low).
  // Until the probe has measured once, the WebView is not mounted (so the page never loads with a guessed inset).
  const [insets, setInsets] = useState<{ top: number; bottom: number; measured: boolean }>({ top: 0, bottom: 0, measured: false });
  const insetBox = useRef({ outer: 0, y: 0, h: 0 });
  const pushInsets = useCallback((next: { top: number; bottom: number }) => {
    webViewRef.current?.injectJavaScript(
      `(function(){var s=document.documentElement.style;s.setProperty('--mode-safe-top','${next.top}px');s.setProperty('--mode-safe-bottom','${next.bottom}px');})();true;`,
    );
  }, []);
  const measureInsets = useCallback(() => {
    const b = insetBox.current;
    if (!b.outer || !b.h) return;
    const top = Math.max(0, Math.round(b.y));
    const bottom = Math.max(0, Math.round(b.outer - b.y - b.h));
    setInsets((prev) => {
      if (prev.measured && prev.top === top && prev.bottom === bottom) return prev;
      pushInsets({ top, bottom });
      return { top, bottom, measured: true };
    });
  }, [pushInsets]);
  useEffect(() => {
    // Safety: never block the page if the probe somehow never lays out (the web then uses env() / its own fallback).
    const t = setTimeout(() => setInsets((prev) => (prev.measured ? prev : { ...prev, measured: true })), 1500);
    return () => clearTimeout(t);
  }, []);

  const onLoadEnd = useCallback(() => {
    pushInsets(insets);
    setLoading(false);
    setTimeout(reveal, LAUNCH_SAFETY_MS);
    void startVerificationIap().catch(() => undefined);
  }, [reveal, pushInsets, insets]);

  const onMessage = useCallback((event: { nativeEvent: { data: string } }) => {
    let parsed: { source?: string; kind?: string; style?: string; action?: "purchase" | "restore" | "status"; requestId?: string } | null = null;
    try {
      parsed = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (!parsed || parsed.source !== "mode") return;
    if (parsed.kind === "splash-ready") {
      reveal();
      return;
    }
    if (parsed.kind === "impact") {
      // Pass 50: light UIImpactFeedbackGenerator taps (water touch). The web side throttles them.
      const style =
        parsed.style === "rigid"
          ? Haptics.ImpactFeedbackStyle.Rigid
          : parsed.style === "light"
            ? Haptics.ImpactFeedbackStyle.Light
            : parsed.style === "medium"
              ? Haptics.ImpactFeedbackStyle.Medium
              : Haptics.ImpactFeedbackStyle.Soft;
      void Haptics.impactAsync(style).catch(() => undefined);
      return;
    }
    if (parsed.kind === "open-url") {
      // Affiliate product links open in Safari (App Store: physical goods leave the app). https only.
      const url = String((parsed as { url?: string }).url ?? "");
      if (/^https:\/\//i.test(url)) void Linking.openURL(url).catch(() => undefined);
      return;
    }
    if (parsed.kind === "haptic") {
      if (parsed.style === "heavy") Vibration.vibrate([0, 16, 42, 22]);
      else Vibration.vibrate(14);
      return;
    }
    if (parsed.kind === "camera") {
      const action = (parsed as { action?: string }).action;
      if (action === "open") {
        setLensFacing((parsed as { facing?: string }).facing === "user" ? "front" : "back");
        openLens();
        return;
      }
      if (action === "close") {
        closeLens();
        return;
      }
      if (action === "mode") {
        // Build 32: the web camera is in video mode (profile "Story video"): the mic joins right away.
        setLensVideo((parsed as { value?: number }).value === 1);
        return;
      }
      if (action === "seen") {
        // Build 32: what the web camera last received from us (handshake check for the diagnostic overlay).
        const seen = parsed as { phase?: string; ready?: boolean; lens?: string };
        lensDiag.set("web", `phase ${seen.phase ?? "none"} · ready ${seen.ready ? "yes" : "no"} · ${seen.lens ?? ""}`);
        return;
      }
      if (action === "facing") {
        setLensFacing((parsed as { facing?: string }).facing === "user" ? "front" : "back");
        return;
      }
      if (action === "settings") {
        // Camera denied with no system prompt left: iOS only lets Settings grant it now.
        void Linking.openSettings().catch(() => undefined);
        return;
      }
      if (action === "zoom" || action === "zoomBy" || action === "photo" || action === "start" || action === "stop" || action === "permission" || action === "flash") {
        if (action !== "zoom" && action !== "zoomBy") lensDiag.set("last", `${action} @${Date.now() - lensDiag.snapshot().openedAt}`);
        lensSeq.current += 1;
        setLensCommand({
          id: lensSeq.current,
          action,
          value: typeof (parsed as { value?: number }).value === "number" ? (parsed as { value?: number }).value : undefined,
        });
      }
      return;
    }
    if (parsed.kind === "auth-google" || parsed.kind === "auth-signout") {
      const requestId = parsed.requestId;
      if (parsed.kind === "auth-signout") {
        void nativeGoogleSignOut();
        return;
      }
      void nativeGoogleSignIn().then((result) => {
        const payload = JSON.stringify({ ...result, requestId });
        webViewRef.current?.injectJavaScript(
          `window.dispatchEvent(new CustomEvent("mode-native-auth",{detail:${payload}})); true;`,
        );
      });
      return;
    }
    if (parsed.kind !== "verification" || !parsed.action) return;
    const action = parsed.action;
    const requestId = parsed.requestId;
    void runVerificationIap(action, requestId).then((result) => {
      const payload = JSON.stringify({ ...result, requestId });
      webViewRef.current?.injectJavaScript(
        `window.dispatchEvent(new CustomEvent("mode-verification-result",{detail:${payload}})); true;`,
      );
    });
  }, [reveal, openLens, closeLens]);

  const onError = useCallback(() => {
    setLoading(false);
    hideNativeSplash();
    reveal();
    if (serverRef.current) {
      setError("The bundled MODE web app did not load. Try again.");
      void serverRef.current.restart();
      return;
    }
    setError(
      modeUrl && isLoopbackModeUrl(modeUrl)
        ? "Could not reach MODE. Start the Next.js app (`npm run dev` in the repo root) or point EXPO_PUBLIC_MODE_URL at a machine the phone can reach."
        : "Could not load MODE. Check EXPO_PUBLIC_MODE_URL and your network.",
    );
  }, [hideNativeSplash, modeUrl, reveal]);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <SafeAreaView pointerEvents="none" style={styles.insetProbe} onLayout={(e) => { insetBox.current.outer = e.nativeEvent.layout.height; measureInsets(); }}>
        <View style={styles.insetProbeInner} onLayout={(e) => { insetBox.current.y = e.nativeEvent.layout.y; insetBox.current.h = e.nativeEvent.layout.height; measureInsets(); }} />
      </SafeAreaView>
      {modeUrl && insets.measured ? (
      <WebView
        key={reloadToken}
        ref={webViewRef}
        source={{ uri: modeUrl }}
        style={[styles.webview, lensOn ? styles.webviewClear : null]}
        // react-native-webview wraps the native view in a container View and puts `style` on the
        // inner view, so the zIndex in styles.webview never reached the sibling level: NativeLens
        // (zIndex 1) sat ABOVE the whole WebView and, with no camera frame yet, showed a blank screen
        // with none of the web camera controls. The container carries the stacking order and the
        // launch black; both go transparent only while the native lens is open.
        containerStyle={[styles.webviewContainer, lensOn ? styles.webviewClear : null]}
        onLoadEnd={onLoadEnd}
        onError={onError}
        onMessage={onMessage}
        allowsBackForwardNavigationGestures={false}
        allowsInlineMediaPlayback
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        setSupportMultipleWindows={false}
        originWhitelist={["*"]}
        applicationNameForUserAgent="MODE/1.0"
        geolocationEnabled
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        onContentProcessDidTerminate={() => webViewRef.current?.reload()}
        allowsLinkPreview={false}
        injectedJavaScriptBeforeContentLoaded={`document.documentElement.style.setProperty('--mode-safe-top', '${insets.top}px'); document.documentElement.style.setProperty('--mode-safe-bottom', '${insets.bottom}px'); document.documentElement.dataset.native = '1'; window.__MODE_NATIVE__ = true; window.__MODE_NATIVE_AUTH__ = ['google']; true;`}
      />
      ) : null}

      {lensMounted ? (
        <View style={styles.lens} pointerEvents="none">
          <NativeLens
            key={lensKey}
            facing={lensFacing}
            command={lensCommand}
            active={lensActive}
            videoMode={lensVideo}
            onReady={(info) => {
              const detail = JSON.stringify({ action: "ready", ...info, zoomMin: info.minDisplay, zoomMax: info.maxDisplay });
              webViewRef.current?.injectJavaScript(
                `window.dispatchEvent(new CustomEvent("mode-native-camera",{detail:${detail}})); true;`,
              );
            }}
            onCapture={(shot) => void deliverCapture(webViewRef.current, serverRef.current, shot)}
            onStatus={(status) => {
              const detail = JSON.stringify({ action: "status", ...status });
              webViewRef.current?.injectJavaScript(
                `window.dispatchEvent(new CustomEvent("mode-native-camera",{detail:${detail}})); true;`,
              );
            }}
          />
        </View>
      ) : null}

      {lensMounted && lensOn ? <LensDiagOverlay top={Math.round(Constants.statusBarHeight || 44) + 58} /> : null}

      {covered && !error ? (
        <Animated.View
          style={[styles.cover, { opacity: coverOpacity }]}
          pointerEvents="none"
          onLayout={hideNativeSplash}
        />
      ) : null}

      {error ? (
        <SafeAreaView style={styles.overlay}>
          <Text style={styles.wordmark}>MODE</Text>
          <Text style={styles.errorTitle}>Atelier unreachable</Text>
          <Text style={styles.errorBody}>{error}</Text>
          {modeUrl ? (
            <Text style={styles.url} selectable>
              {modeUrl}
            </Text>
          ) : null}
          <Pressable onPress={retry} style={styles.retry}>
            <Text style={styles.retryLabel}>Try again</Text>
          </Pressable>
        </SafeAreaView>
      ) : null}
    </View>
  );
}

function postLens(web: WebView | null, detail: Record<string, unknown>) {
  web?.injectJavaScript(`window.dispatchEvent(new CustomEvent("mode-native-camera",{detail:${JSON.stringify(detail)}})); true;`);
}

/**
 * Build 29: hand the capture to the WebView as a same-origin URL on the bundled local server (the web fetches it
 * into a Blob). Only when there is no local server (Expo Go / remote dev) does it fall back to base64 chunks.
 */
async function deliverCapture(web: WebView | null, server: LocalWebServer | null, shot: LensCapture) {
  const meta = {
    mime: shot.mime,
    width: shot.width,
    height: shot.height,
    quality: shot.quality,
    zoomKind: shot.zoomKind,
    mediaType: shot.mediaType,
  };
  const url = server?.addCapture(shot.uri) ?? null;
  if (url) {
    postLens(web, { action: "file", id: `${Date.now()}`, url, ...meta });
    return;
  }
  let b64 = "";
  try {
    b64 = await FileSystem.readAsStringAsync(shot.uri, { encoding: FileSystem.EncodingType.Base64 });
  } catch (err) {
    postLens(web, {
      action: "status",
      permission: "granted",
      canAskAgain: true,
      mic: "granted",
      phase: "error",
      message: `The capture could not be read (${err instanceof Error ? err.message : "unknown"}).`,
    });
    return;
  } finally {
    void FileSystem.deleteAsync(shot.uri, { idempotent: true }).catch(() => undefined);
  }
  const id = `${Date.now()}`;
  const size = 180_000;
  const total = Math.max(1, Math.ceil(b64.length / size));
  for (let seq = 0; seq < total; seq += 1) {
    const detail = JSON.stringify({
      action: "chunk",
      id,
      seq,
      data: b64.slice(seq * size, (seq + 1) * size),
      done: seq === total - 1,
      mime: shot.mime,
      width: shot.width,
      height: shot.height,
      quality: shot.quality,
      zoomKind: shot.zoomKind,
      mediaType: shot.mediaType,
    });
    web?.injectJavaScript(`window.dispatchEvent(new CustomEvent("mode-native-camera",{detail:${detail}})); true;`);
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: LAUNCH_DARK,
  },
  insetProbe: { ...StyleSheet.absoluteFillObject, opacity: 0, zIndex: -1 },
  insetProbeInner: { flex: 1 },
  webview: {
    flex: 1,
    backgroundColor: LAUNCH_DARK,
    zIndex: 2,
  },
  cover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: LAUNCH_DARK,
    zIndex: 3,
  },
  webviewContainer: {
    flex: 1,
    backgroundColor: LAUNCH_DARK,
    zIndex: 2,
  },
  webviewClear: {
    backgroundColor: "transparent",
  },
  lens: {
    ...StyleSheet.absoluteFill,
    zIndex: 1,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: LAUNCH_DARK,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  wordmark: {
    color: "#F4EFE6",
    fontSize: 28,
    letterSpacing: 10,
    fontWeight: "300",
  },
  errorTitle: {
    marginTop: 20,
    color: "#F4EFE6",
    fontSize: 18,
    fontWeight: "500",
  },
  errorBody: {
    marginTop: 12,
    color: "#B8B3AA",
    fontSize: 15,
    lineHeight: 22,
    textAlign: "center",
  },
  url: {
    marginTop: 16,
    color: "#6E6A64",
    fontSize: 12,
    textAlign: "center",
  },
  retry: {
    marginTop: 28,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderColor: "#E8E4DC",
    borderWidth: StyleSheet.hairlineWidth,
  },
  retryLabel: {
    color: "#F4EFE6",
    fontSize: 14,
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
});
