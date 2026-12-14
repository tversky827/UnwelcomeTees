"use client";
import { useState } from "react";
import type { ProductImage } from "@/lib/types";
import { cn } from "@/lib/cn";

export function MockupGallery({ images, className }: { images: ProductImage[]; className?: string }) {
  const [active, setActive] = useState(0);
  const sorted = [...images].sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.sort_order - b.sort_order);
  const main = sorted[Math.min(active, sorted.length - 1)];
  if (!sorted.length) {
    return <div className={cn("flex aspect-square items-center justify-center rounded-sm border border-dashed border-white/15 text-xs text-ash", className)}>Mockups still rendering — resync in a moment.</div>;
  }
  return (
    <div className={className}>
      <div className="relative aspect-square overflow-hidden rounded-sm bg-[#e9e6df]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={main.src} alt={main.position ?? "Mockup"} className="absolute inset-0 h-full w-full object-contain" />
        {main.color && <span className="label absolute bottom-2 left-2 rounded-sm bg-ink/80 px-1.5 py-0.5 !text-[10px]">{main.color} · {main.position}</span>}
      </div>
      {sorted.length > 1 && (
        <div className="mt-2 flex gap-1.5 overflow-x-auto scrollbar-none">
          {sorted.slice(0, 24).map((img, i) => (
            <button key={img.id} onClick={() => setActive(i)} className={cn("relative h-14 w-14 shrink-0 overflow-hidden rounded-sm border bg-[#e9e6df]", i === active ? "border-signal" : "border-transparent")} aria-label={`Show mockup ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.src} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
