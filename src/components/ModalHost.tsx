"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { useModal } from "@/contexts/modal-context";
import { Button } from "./ui/button";
import { cn } from "@/lib/utils";

const accent: Record<string, string> = {
  error: "from-[var(--accent-magenta)] to-[var(--accent-orange)]",
  success: "from-[var(--accent-teal)] to-[var(--accent-blue)]",
  confirm: "from-[var(--accent-gold)] to-[var(--accent-orange)]",
  prompt: "from-[var(--accent-blue)] to-[var(--accent-magenta)]",
  info: "from-[var(--accent-blue)] to-[var(--accent-teal)]",
};

export function ModalHost() {
  const { current, close } = useModal();
  const dismissible = current?.dismissible !== false;
  const isConfirm =
    current?.variant === "confirm" || current?.variant === "prompt";

  useEffect(() => {
    if (!current || !dismissible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, dismissible, close]);

  useEffect(() => {
    if (current?.variant !== "success") return;
    const id = window.setTimeout(() => close(true), 1600);
    return () => window.clearTimeout(id);
  }, [current, close]);

  return (
    <AnimatePresence>
      {current && (
        <motion.div
          className="fixed inset-0 z-[220] flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/55 backdrop-blur-md"
            onClick={() => dismissible && close(false)}
            aria-label="Dismiss"
          />
          <motion.div
            role="dialog"
            aria-modal
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0 }}
            transition={{ type: "spring", stiffness: 280, damping: 26 }}
            className="relative z-10 w-full max-w-sm overflow-hidden rounded-[28px] border border-white/10 bg-[var(--bg-elevated)] shadow-[0_30px_80px_rgba(0,0,0,0.45)]"
          >
            <div
              className={cn(
                "h-1 w-full bg-gradient-to-r",
                accent[current.variant ?? "info"],
              )}
            />
            <div className="p-6">
              <p className="font-[family-name:var(--font-display)] text-[13px] tracking-[0.38em] text-[var(--text-muted)]">
                MODE
              </p>
              <h2 className="mt-2 font-[family-name:var(--font-display)] text-2xl tracking-tight">
                {current.title}
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-[var(--text-muted)]">
                {current.message}
              </p>
              {current.extra}
              <div className="mt-6 flex gap-2">
                {isConfirm && (
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => close(false)}
                  >
                    {current.cancelLabel ?? "Cancel"}
                  </Button>
                )}
                <Button
                  variant={current.variant === "error" ? "accent" : "default"}
                  className="flex-1"
                  onClick={() => close(true)}
                >
                  {current.confirmLabel ?? (isConfirm ? "Confirm" : "OK")}
                </Button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
