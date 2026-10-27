"use client";

import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import * as React from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-[13px] font-medium tracking-[0.04em] uppercase transition-all duration-300 disabled:pointer-events-none disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-gold)]/60",
  {
    variants: {
      variant: {
        default:
          "bg-[var(--text)] text-[var(--bg)] hover:opacity-90 shadow-[0_10px_30px_rgba(0,0,0,0.18)]",
        accent:
          "text-[#14110c] bg-[var(--accent-gold-base,var(--mode-gold))] hover:brightness-105 shadow-[0_0_24px_color-mix(in_srgb,_var(--mode-gold)_22%,_transparent)]",
        ghost:
          "bg-transparent text-[var(--text)] hover:bg-[var(--text)]/6",
        outline:
          "border border-[var(--line)] bg-[var(--glass)] text-[var(--text)] backdrop-blur-xl hover:border-[var(--text)]/25",
        gold: "bg-[var(--accent-gold-base,var(--mode-gold))] text-[#1a1408] hover:brightness-105",
      },
      size: {
        default: "h-11 px-5",
        sm: "h-9 px-3.5 text-[11px]",
        lg: "h-13 px-7 text-sm h-12",
        icon: "h-11 w-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}
