"use client";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

type ToastItem = { id: number; message: string; tone: "ok" | "bad" | "info" };
type Listener = (t: ToastItem) => void;
const listeners = new Set<Listener>();
let counter = 0;

/** Fire-and-forget toasts: toast("Saved"), toast.error("Nope") */
export function toast(message: string) {
  const t = { id: ++counter, message, tone: "ok" as const };
  listeners.forEach((l) => l(t));
}
toast.error = (message: string) => {
  const t = { id: ++counter, message, tone: "bad" as const };
  listeners.forEach((l) => l(t));
};
toast.info = (message: string) => {
  const t = { id: ++counter, message, tone: "info" as const };
  listeners.forEach((l) => l(t));
};

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    const l: Listener = (t) => {
      setItems((prev) => [...prev.slice(-3), t]);
      setTimeout(() => setItems((prev) => prev.filter((x) => x.id !== t.id)), t.tone === "bad" ? 7000 : 3500);
    };
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-[100] flex w-[min(92vw,420px)] -translate-x-1/2 flex-col gap-2" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={cn(
          "pointer-events-auto animate-fade-up rounded-sm border px-4 py-3 text-sm shadow-2xl",
          t.tone === "bad" ? "border-bad/50 bg-[#2a0f0f] text-red-200" : t.tone === "info" ? "border-white/15 bg-charcoal text-bone" : "border-bone/20 bg-bone text-ink",
        )}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
