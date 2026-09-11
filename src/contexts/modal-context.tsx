"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ModalVariant = "error" | "success" | "prompt" | "confirm" | "info";

export type ModalRequest = {
  title: string;
  message: string;
  variant?: ModalVariant;
  confirmLabel?: string;
  cancelLabel?: string;
  dismissible?: boolean;
  extra?: ReactNode;
};

type Internal = ModalRequest & {
  resolve: (ok: boolean) => void;
};

type ModalContextValue = {
  show: (req: ModalRequest) => Promise<boolean>;
  current: Internal | null;
  close: (ok: boolean) => void;
};

const ModalContext = createContext<ModalContextValue | null>(null);

export function ModalProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<Internal[]>([]);
  const current = stack[0] ?? null;

  const close = useCallback((ok: boolean) => {
    setStack((s) => {
      const [first, ...rest] = s;
      first?.resolve(ok);
      return rest;
    });
  }, []);

  const show = useCallback((req: ModalRequest) => {
    return new Promise<boolean>((resolve) => {
      setStack((s) => [...s, { ...req, resolve }]);
    });
  }, []);

  const value = useMemo(
    () => ({ show, current, close }),
    [show, current, close],
  );

  return (
    <ModalContext.Provider value={value}>{children}</ModalContext.Provider>
  );
}

export function useModal() {
  const ctx = useContext(ModalContext);
  if (!ctx) throw new Error("useModal outside provider");
  return ctx;
}
