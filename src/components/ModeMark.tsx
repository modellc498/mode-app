import { cn } from "@/lib/utils";

/** Lens + plume only — transparent plate, no opaque box. */
export function ModeMark({
  className,
  size = 40,
  alt = "MODE",
}: {
  className?: string;
  size?: number;
  alt?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/mode-mark.png"
      alt={alt}
      width={size}
      height={size}
      className={cn("bg-transparent object-contain", className)}
      style={{ background: "transparent" }}
    />
  );
}
