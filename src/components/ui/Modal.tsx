"use client";
import { useEffect } from "react";
import { cn } from "@/lib/cn";

export function Modal({ open, onClose, title, children, className, side = false }: {
  open: boolean; onClose: () => void; title?: React.ReactNode; children: React.ReactNode; className?: string; side?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
      <button aria-label="Close" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className={cn(
        "relative z-10 flex max-h-dvh flex-col overflow-hidden border-white/10 bg-charcoal shadow-2xl",
        side ? "ml-auto h-dvh w-full max-w-md border-l animate-fade-up" : "m-auto w-[min(94vw,640px)] max-h-[90dvh] rounded-sm border",
        className,
      )}>
        {title && (
          <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
            <div className="label text-bone">{title}</div>
            <button onClick={onClose} className="label text-ash hover:text-bone" aria-label="Close dialog">Close ✕</button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
