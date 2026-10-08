import { dataMode } from "@/lib/data-layer";
import type { AtelierBadge, VerificationStatus } from "@/lib/types";
import { VERIFICATION_PRODUCT_ID } from "@/lib/verification";

export type VerificationBridgeResult = {
  ok: boolean;
  requestId?: string;
  action: "purchase" | "restore" | "status";
  status: VerificationStatus;
  productId: typeof VERIFICATION_PRODUCT_ID;
  source: "appstore" | "demo";
  expiresAt?: number | null;
  originalTransactionId?: string;
  error?: string;
};

type NativeRequest = {
  source: "mode";
  kind: "verification";
  action: "purchase" | "restore" | "status";
  tier?: AtelierBadge;
  requestId: string;
};

type WebViewBridge = {
  postMessage: (message: string) => void;
};

function nativeBridge(): WebViewBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as Window & { ReactNativeWebView?: WebViewBridge }).ReactNativeWebView;
  return bridge ?? null;
}

export function isNativeShell(): boolean {
  return nativeBridge() != null;
}

function demoResult(action: VerificationBridgeResult["action"]): VerificationBridgeResult {
  return {
    ok: true,
    action,
    status: "active",
    productId: VERIFICATION_PRODUCT_ID,
    source: "demo",
    expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 32,
    originalTransactionId: `demo-${Date.now()}`,
  };
}

export function requestVerification(
  action: "purchase" | "restore" | "status",
  tier?: AtelierBadge,
): Promise<VerificationBridgeResult> {
  const bridge = nativeBridge();
  if (!bridge) {
    if (dataMode() === "demo" && action !== "status") return Promise.resolve(demoResult(action));
    if (dataMode() === "demo" && action === "status") {
      return Promise.resolve({ ...demoResult(action), ok: true });
    }
    return Promise.resolve({
      ok: false,
      action,
      status: "none",
      productId: VERIFICATION_PRODUCT_ID,
      source: "demo",
      error: "Verification billing opens in the MODE iOS app through the App Store. This browser does not charge Apple.",
    });
  }

  const requestId = `verify-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const message: NativeRequest = { source: "mode", kind: "verification", action, tier, requestId };

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("mode-verification-result", onResult);
      resolve({
        ok: false,
        action,
        status: "failed",
        productId: VERIFICATION_PRODUCT_ID,
        source: "appstore",
        error: "The App Store did not answer. Try again.",
      });
    }, 120000);

    const onResult = (event: Event) => {
      const detail = (event as CustomEvent<VerificationBridgeResult & { requestId?: string }>).detail;
      if (!detail || detail.requestId !== requestId) return;
      window.clearTimeout(timer);
      window.removeEventListener("mode-verification-result", onResult);
      resolve(detail);
    };

    window.addEventListener("mode-verification-result", onResult);
    bridge.postMessage(JSON.stringify(message));
  });
}
