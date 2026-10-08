import Constants from "expo-constants";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import * as SplashScreen from "expo-splash-screen";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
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

const CHARCOAL = "#0B0B0C";

export default function App() {
  const [modeUrl, setModeUrl] = useState<string | null>(null);
  const serverRef = useRef<LocalWebServer | null>(null);
  const webViewRef = useRef<WebView>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [lensOn, setLensOn] = useState(false);
  const [lensFacing, setLensFacing] = useState<"back" | "front">("back");
  const [lensCommand, setLensCommand] = useState<LensCommand | null>(null);
  const lensSeq = useRef(0);

  const hideNativeSplash = useCallback(() => {
    void SplashScreen.hideAsync();
  }, []);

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

  // iOS can tear down the listening socket while the app is suspended.
  useEffect(() => {
    let wasBackground = false;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") wasBackground = true;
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
    hideNativeSplash();
    void startVerificationIap().catch(() => undefined);
  }, [hideNativeSplash]);

  const onMessage = useCallback((event: { nativeEvent: { data: string } }) => {
    let parsed: { source?: string; kind?: string; style?: string; action?: "purchase" | "restore" | "status"; requestId?: string } | null = null;
    try {
      parsed = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (!parsed || parsed.source !== "mode") return;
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
      if (action === "zoom" || action === "zoomBy" || action === "photo" || action === "start" || action === "stop") {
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
  }, []);

  const onError = useCallback(() => {
    setLoading(false);
    hideNativeSplash();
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
  }, [hideNativeSplash, modeUrl]);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      {modeUrl ? (
      <WebView
        key={reloadToken}
        ref={webViewRef}
        source={{ uri: modeUrl }}
        style={[styles.webview, lensOn ? styles.webviewClear : null]}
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
            onCapture={(shot) => deliverCapture(webViewRef.current, shot)}
          />
        </View>
      ) : null}

      {loading && !error ? (
        <View style={styles.overlay} pointerEvents="none">
          <Text style={styles.wordmark}>MODE</Text>
          <ActivityIndicator color="#E8E4DC" style={styles.spinner} />
          <Text style={styles.caption}>Opening the atelier</Text>
        </View>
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

function deliverCapture(web: WebView | null, shot: LensCapture) {
  const id = `${Date.now()}`;
  const size = 180_000;
  const total = Math.max(1, Math.ceil(shot.b64.length / size));
  for (let seq = 0; seq < total; seq += 1) {
    const detail = JSON.stringify({
      action: "chunk",
      id,
      seq,
      data: shot.b64.slice(seq * size, (seq + 1) * size),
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
    backgroundColor: CHARCOAL,
  },
  webview: {
    flex: 1,
    backgroundColor: CHARCOAL,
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
    backgroundColor: CHARCOAL,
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
  spinner: {
    marginTop: 28,
  },
  caption: {
    marginTop: 16,
    color: "#8A8680",
    fontSize: 13,
    letterSpacing: 1,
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
