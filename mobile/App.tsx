import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { WebView } from "react-native-webview";

import { getModeUrl, isLoopbackModeUrl } from "./src/modeUrl";

void SplashScreen.preventAutoHideAsync();

const CHARCOAL = "#0B0B0C";

export default function App() {
  const modeUrl = useMemo(() => getModeUrl(), []);
  const webViewRef = useRef<WebView>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const hideNativeSplash = useCallback(() => {
    void SplashScreen.hideAsync();
  }, []);

  const retry = useCallback(() => {
    setError(null);
    setLoading(true);
    setReloadToken((n) => n + 1);
  }, []);

  const onLoadEnd = useCallback(() => {
    setLoading(false);
    hideNativeSplash();
  }, [hideNativeSplash]);

  const onError = useCallback(() => {
    setLoading(false);
    hideNativeSplash();
    setError(
      isLoopbackModeUrl(modeUrl)
        ? "Could not reach MODE. Start the Next.js app (`npm run dev` in the repo root) or point EXPO_PUBLIC_MODE_URL at a machine the phone can reach."
        : "Could not load MODE. Check EXPO_PUBLIC_MODE_URL and your network.",
    );
  }, [hideNativeSplash, modeUrl]);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <WebView
        key={reloadToken}
        ref={webViewRef}
        source={{ uri: modeUrl }}
        style={styles.webview}
        onLoadEnd={onLoadEnd}
        onError={onError}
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
      />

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
          <Text style={styles.url} selectable>
            {modeUrl}
          </Text>
          <Pressable onPress={retry} style={styles.retry}>
            <Text style={styles.retryLabel}>Try again</Text>
          </Pressable>
        </SafeAreaView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: CHARCOAL,
  },
  webview: {
    flex: 1,
    backgroundColor: CHARCOAL,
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
