import { cn } from "@/lib/cn";

/**
 * UNWELCOME wordmark. The "UN" sits behind a redaction bar — the brand's
 * signature device (something you weren't supposed to see).
 */
export function Logo({ className, mono = false }: { className?: string; mono?: boolean }) {
  return (
    <span className={cn("display inline-flex items-baseline select-none tracking-[0.04em]", className)} aria-label="UNWELCOME">
      <span aria-hidden className={cn("px-[0.08em]", mono ? "bg-current" : "bg-bone text-ink")}>
        <span className={mono ? "text-ink mix-blend-difference" : ""}>UN</span>
      </span>
      <span aria-hidden>WELCOME</span>
    </span>
  );
}

/** Prohibition mark — square app icon / favicon / social avatar. */
export function Mark({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden>
      <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeWidth="6" />
      <path d="M17 47 47 17" stroke="#ff3b1f" strokeWidth="6" strokeLinecap="square" />
    </svg>
  );
}
