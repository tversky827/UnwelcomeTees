"use client";
import { useRef, useState } from "react";
import { cn } from "@/lib/cn";

export function Dropzone({ onFiles, multiple = true, disabled, children, className }: {
  onFiles: (files: File[]) => void; multiple?: boolean; disabled?: boolean; children?: React.ReactNode; className?: string;
}) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      role="button"
      tabIndex={0}
      aria-disabled={disabled}
      onClick={() => !disabled && input.current?.click()}
      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !disabled) { e.preventDefault(); input.current?.click(); } }}
      onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (disabled) return;
        const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
        if (files.length) onFiles(multiple ? files : files.slice(0, 1));
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center rounded-sm border-2 border-dashed px-6 py-10 text-center transition",
        over ? "border-signal bg-signal/5" : "border-white/15 hover:border-white/35",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      <input
        ref={input}
        type="file"
        hidden
        multiple={multiple}
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length) onFiles(files);
          e.target.value = "";
        }}
      />
      {children ?? (
        <>
          <div className="display text-2xl">Drop artwork here</div>
          <div className="mt-2 text-sm text-ash">Transparent PNG, 4500px+ wide recommended. JPG / WebP / SVG accepted.</div>
        </>
      )}
    </div>
  );
}
