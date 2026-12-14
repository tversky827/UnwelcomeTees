import { cn } from "@/lib/cn";

const tones = {
  neutral: "bg-white/10 text-fog",
  ok: "bg-ok/15 text-ok",
  warn: "bg-warn/15 text-warn",
  bad: "bg-bad/15 text-bad",
  signal: "bg-signal text-ink",
  info: "bg-sky-500/15 text-sky-300",
} as const;

export type Tone = keyof typeof tones;

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cn("label inline-flex items-center rounded-sm px-1.5 py-0.5 !text-[10px]", tones[tone], className)}>{children}</span>;
}

export function statusTone(status: string): Tone {
  if (["active", "paid", "delivered", "shipped", "succeeded", "ready", "submitted", "in_production"].includes(status)) return "ok";
  if (["awaiting_approval", "pending_payment", "queued", "draft", "partially_shipped", "partially_refunded", "pending", "submitting", "fulfilling"].includes(status)) return "warn";
  if (["failed", "on_hold", "dead", "payment_failed", "cancelled", "refunded"].includes(status)) return "bad";
  return "neutral";
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={statusTone(status)}>{status.replace(/_/g, " ")}</Badge>;
}
