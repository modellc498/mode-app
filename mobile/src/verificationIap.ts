import { Platform } from "react-native";
import {
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  restorePurchases,
  type Purchase,
} from "expo-iap";

export const VERIFICATION_PRODUCT_ID = "mode.verification.monthly";

export type VerificationIapResult = {
  ok: boolean;
  requestId?: string;
  action: "purchase" | "restore" | "status";
  status: "active" | "grace" | "trial" | "expired" | "cancelled" | "failed" | "none";
  productId: typeof VERIFICATION_PRODUCT_ID;
  source: "appstore";
  expiresAt?: number | null;
  originalTransactionId?: string;
  error?: string;
};

let started = false;
let pending: ((purchase: Purchase | null, error?: string) => void) | null = null;

function expiresAtOf(purchase: Purchase): number | null {
  const raw = "expirationDateIOS" in purchase ? purchase.expirationDateIOS : null;
  if (raw == null) return Date.now() + 1000 * 60 * 60 * 24 * 32;
  return raw < 1e12 ? raw * 1000 : raw;
}

function fromPurchase(purchase: Purchase, action: VerificationIapResult["action"]): VerificationIapResult {
  const expiresAt = expiresAtOf(purchase);
  const active = purchase.purchaseState !== "pending" && (expiresAt == null || expiresAt > Date.now());
  return {
    ok: active,
    action,
    status: active ? "active" : "expired",
    productId: VERIFICATION_PRODUCT_ID,
    source: "appstore",
    expiresAt,
    originalTransactionId: purchase.transactionId ?? undefined,
  };
}

export async function startVerificationIap() {
  if (started || Platform.OS === "web") return;
  await initConnection();
  purchaseUpdatedListener((purchase) => {
    if (purchase.productId !== VERIFICATION_PRODUCT_ID) return;
    void finishTransaction({ purchase, isConsumable: false }).finally(() => {
      pending?.(purchase);
      pending = null;
    });
  });
  purchaseErrorListener((error) => {
    pending?.(null, error.message);
    pending = null;
  });
  started = true;
}

async function currentPurchase(): Promise<Purchase | null> {
  const purchases = await getAvailablePurchases();
  const match = purchases.find((item) => item.productId === VERIFICATION_PRODUCT_ID);
  return match ?? null;
}

export async function runVerificationIap(
  action: "purchase" | "restore" | "status",
  requestId?: string,
): Promise<VerificationIapResult> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") {
    return {
      ok: false,
      requestId,
      action,
      status: "failed",
      productId: VERIFICATION_PRODUCT_ID,
      source: "appstore",
      error: "App Store billing is only available in the iOS app.",
    };
  }
  try {
    await startVerificationIap();
  } catch (error) {
    return {
      ok: false,
      requestId,
      action,
      status: "failed",
      productId: VERIFICATION_PRODUCT_ID,
      source: "appstore",
      error: error instanceof Error ? error.message : "StoreKit is not available in this build.",
    };
  }

  if (action === "status" || action === "restore") {
    if (action === "restore") {
      try {
        await restorePurchases();
      } catch (error) {
        return {
          ok: false,
          requestId,
          action,
          status: "failed",
          productId: VERIFICATION_PRODUCT_ID,
          source: "appstore",
          error: error instanceof Error ? error.message : "Restore failed.",
        };
      }
    }
    const purchase = await currentPurchase();
    if (!purchase) {
      return {
        ok: false,
        requestId,
        action,
        status: "none",
        productId: VERIFICATION_PRODUCT_ID,
        source: "appstore",
        error: action === "restore" ? "No active verification subscription was found." : undefined,
      };
    }
    return { ...fromPurchase(purchase, action), requestId, ok: true, status: "active" };
  }

  const purchase = await new Promise<Purchase | null>((resolve, reject) => {
    pending = (next, error) => {
      if (error) reject(new Error(error));
      else resolve(next);
    };
    void requestPurchase({
      type: "subs",
      request: {
        apple: { sku: VERIFICATION_PRODUCT_ID },
        google: { skus: [VERIFICATION_PRODUCT_ID] },
      },
    }).catch((error: unknown) => {
      pending = null;
      reject(error instanceof Error ? error : new Error("Could not open the App Store sheet."));
    });
  }).catch((error: Error) => {
    return { error };
  });

  if (purchase && "error" in purchase) {
    return {
      ok: false,
      requestId,
      action,
      status: "failed",
      productId: VERIFICATION_PRODUCT_ID,
      source: "appstore",
      error: purchase.error.message,
    };
  }
  if (!purchase) {
    return {
      ok: false,
      requestId,
      action,
      status: "failed",
      productId: VERIFICATION_PRODUCT_ID,
      source: "appstore",
      error: "The App Store sheet closed without a subscription.",
    };
  }
  return { ...fromPurchase(purchase, action), requestId };
}
