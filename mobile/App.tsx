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
import { NativeLens, type LensCapture, type LensCommand } from "./src/NativeLens";
import { runVerificationIap, startVerificationIap } from "./src/verificationIap";

void SplashScreen.preventAutoHideAsync();

// Build 23 silence: WKWebView Web Audio follows the app's AVAudioSession, whose default category
// (soloAmbient) is muted by the Ring/Silent switch. Use playback so the splash hum, water tap, drag
// swish and lens enter are heard with the switch on silent; mix with whatever else is playing.
// Build 28 loudspeaker: the camera (expo-camera video mode with the microphone) runs an AVCaptureSession, which
// by default reconfigures the app's shared AVAudioSession to playAndRecord WITHOUT defaultToSpeaker; that
// category stays after the camera closes, so iOS routes every later sound (the WKWebView's Web Audio included)
// to the quiet earpiece receiver. We put the playback category (always the loudspeaker) back when it closes and
// whenever the app returns.
// Build 29: while the camera is open JS never touches the audio session (no RECORDING_MODE on open, no playback on
// foreground). The patched expo-camera owns it then (playAndRecord + defaultToSpeaker, identical to WebKit's
// "play-and-record"), because every mid-capture rewrite of the shared AVAudioSession aborted the clip.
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

export default function App() {
  const [modeUrl, setModeUrl] = useState<string | null>(null);
  const serverRef = useRef<LocalWebServer | null>(null);
  const webViewRef = useRef<WebView>(null);
  const [, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [lensOn, setLensOn] = useState(false);
  const [lensFacing, setLensFacing] = useState<"back" | "front">("back");
  const [lensCommand, setLensCommand] = useState<LensCommand | null>(null);
  const lensSeq = useRef(0);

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

  // Build 28 loudspeaker: camera closed -> playback. Build 29: camera open -> hands off (expo-camera owns it).
  const lensWasOn = useRef(false);
  const lensOnRef = useRef(lensOn);
  lensOnRef.current = lensOn;
  useEffect(() => {
    if (lensOn) {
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
  }, [lensOn]);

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

  const onLoadEnd = useCallback(() => {
    setLoading(false);
    setTimeout(reveal, LAUNCH_SAFETY_MS);
    void startVerificationIap().catch(() => undefined);
  }, [reveal]);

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
    if (parsed.kind === "haptic") {
      if (parsed.style === "heavy") Vibration.vibrate([0, 16, 42, 22]);
      else Vibration.vibrate(14);
      return;
    }
    if (parsed.kind === "camera") {
      const action = (parsed as { action?: string }).action;
      if (action === "open") {
        setLensFacing((parsed as { facing?: string }).facing === "user" ? "front" : "back");
        setLensOn(true);
        return;
      }
      if (action === "close") {
        setLensOn(false);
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
        lensSeq.current += 1;
        setLensCommand({
          id: lensSeq.current,
          action,
          value: typeof (parsed as { value?: number }).value === "number" ? (parsed as { value?: number }).value : undefined,
        });
      }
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
  }, [reveal]);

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
      {modeUrl ? (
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
        allowsBackForwardNavigationGestures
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
        injectedJavaScriptBeforeContentLoaded={`document.documentElement.style.setProperty('--mode-safe-top', '${Math.round(Constants.statusBarHeight || 0)}px'); window.__MODE_NATIVE__ = true; true;`}
      />
      ) : null}

      {lensOn ? (
        <View style={styles.lens} pointerEvents="none">
          <NativeLens
            facing={lensFacing}
            command={lensCommand}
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
