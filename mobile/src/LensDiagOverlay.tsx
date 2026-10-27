import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

import { lensDiag } from "./lensDiag";

/**
 * Build 32: the camera's open sequence drawn on screen (above the WebView, never touchable), so a screenshot of a
 * stalled camera says where it stopped.
 *
 * - Stage list with times since the web asked to open (open > perm > device > layout > armed > configured >
 *   started > preview ...), the negotiated format, permissions, app state, mic, last native error.
 * - "JS" clock: updated from JavaScript every 200 ms. If it stops, the React Native JS thread is blocked.
 * - The spinning gold tick runs on the native driver (UI thread). If it stops too, the main thread is frozen.
 * - Hides itself once live frames have been on screen for HEALTHY_HIDE_MS; comes back on any stall/error.
 */
const HEALTHY_HIDE_MS = 2500;

export function LensDiagOverlay({ top }: { top: number }) {
  const snap = useSyncExternalStore(lensDiag.subscribe, lensDiag.snapshot, lensDiag.snapshot);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, []);

  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin]);

  const healthyFor = snap.healthy ? now - snap.changedAt : 0;
  if (snap.healthy && healthyFor > HEALTHY_HIDE_MS) return null;

  const elapsed = ((now - snap.openedAt) / 1000).toFixed(1);
  const idle = ((now - snap.changedAt) / 1000).toFixed(1);
  const stages = snap.stages
    .slice(-14)
    .map((s) => `${s.name}${s.detail ? ` ${s.detail}` : ""} ${s.at}`)
    .join("  ›  ");
  const f = snap.fields;
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });

  return (
    <View style={[styles.box, { top }]} pointerEvents="none">
      <View style={styles.row}>
        <Animated.View style={[styles.spinner, { transform: [{ rotate }] }]} />
        <Text style={styles.title}>
          CAMERA CHECK · JS t+{elapsed}s · no change {idle}s{snap.healthy ? " · live" : ""}
        </Text>
      </View>
      <Text style={styles.line}>
        phase {f.phase ?? "?"} · cam {f.cam ?? "?"} · mic {f.mic ?? "?"} · audio {f.audio ?? "off"} · app {f.app ?? "?"} · active {f.active ?? "?"}
      </Text>
      <Text style={styles.line}>
        {f.device ?? "no device yet"}
        {f.view ? ` · view ${f.view}` : ""}
        {f.format ? ` · ${f.format}` : ""}
      </Text>
      {f.web ? <Text style={styles.line}>web {f.web}</Text> : null}
      {f.last ? <Text style={styles.line}>cmd {f.last}</Text> : null}
      <Text style={styles.stages}>{stages || "waiting for the first stage"}</Text>
      {snap.errors.length ? <Text style={styles.error}>{snap.errors[snap.errors.length - 1]}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    position: "absolute",
    left: 10,
    right: 10,
    zIndex: 6,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.62)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(225, 176, 91, 0.7)",
  },
  row: { flexDirection: "row", alignItems: "center" },
  spinner: {
    width: 10,
    height: 10,
    marginRight: 6,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: "rgba(225, 176, 91, 0.25)",
    borderTopColor: "#e1b05b",
  },
  title: { color: "#e1b05b", fontSize: 10, fontWeight: "600", letterSpacing: 0.4 },
  line: { color: "#F4EFE6", fontSize: 10, marginTop: 2 },
  stages: { color: "#CFC8BC", fontSize: 9.5, marginTop: 3, lineHeight: 13 },
  error: { color: "#FF8A80", fontSize: 10, marginTop: 3 },
});
