"use client";
import { CHECKERBOARD, type Placement } from "./types";

/**
 * Client-side preview of artwork on the print area, using Printify's
 * placement semantics: x/y = artwork center (0..1) within the print area,
 * scale = artwork width relative to print-area width.
 */
export function PlacementPreview({ imageUrl, placement, area, garmentColor, className }: {
  imageUrl: string | null;
  placement: Placement;
  area?: { width: number; height: number } | null;
  garmentColor?: string;
  className?: string;
}) {
  const ratio = area && area.width && area.height ? area.width / area.height : 4500 / 5400;
  return (
    <div className={className} style={{ background: garmentColor ?? "#1b1b1b" }}>
      <div className="flex h-full w-full items-center justify-center p-[10%]">
        <div className="relative w-full overflow-hidden outline outline-1 outline-dashed outline-white/30" style={{ aspectRatio: String(ratio), maxHeight: "100%", ...(garmentColor ? {} : CHECKERBOARD) }}>
          {imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt="Design placement preview"
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{
                left: `${placement.x * 100}%`,
                top: `${placement.y * 100}%`,
                width: `${placement.scale * 100}%`,
                transform: `translate(-50%, -50%) rotate(${placement.angle}deg)`,
              }}
            />
          )}
          {area && <div className="label absolute bottom-1 right-1 !text-[9px] text-white/50">{area.width}×{area.height}</div>}
        </div>
      </div>
    </div>
  );
}

export function PlacementControls({ value, onChange }: { value: Placement; onChange: (p: Placement) => void }) {
  const row = (key: keyof Placement, label: string, min: number, max: number, step: number, fmt: (n: number) => string) => (
    <label className="grid grid-cols-[72px_1fr_48px] items-center gap-2 text-xs text-fog">
      <span className="label !text-[10px] text-ash">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value[key]} onChange={(e) => onChange({ ...value, [key]: Number(e.target.value) })} className="accent-signal" />
      <span className="text-right tabular-nums">{fmt(value[key])}</span>
    </label>
  );
  return (
    <div className="space-y-1.5">
      {row("scale", "Scale", 0.1, 1.5, 0.01, (n) => `${Math.round(n * 100)}%`)}
      {row("x", "Horizontal", 0, 1, 0.005, (n) => `${Math.round(n * 100)}%`)}
      {row("y", "Vertical", 0, 1, 0.005, (n) => `${Math.round(n * 100)}%`)}
      {row("angle", "Rotate", -45, 45, 1, (n) => `${n}°`)}
      <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-ash">
        <button type="button" className="hover:text-bone" onClick={() => onChange({ ...value, x: 0.5 })}>Center H</button>
        <button type="button" className="hover:text-bone" onClick={() => onChange({ ...value, x: 0.5, y: 0.42, scale: 0.85, angle: 0 })}>Chest default</button>
        <button type="button" className="hover:text-bone" onClick={() => onChange({ ...value, x: 0.5, y: 0.5, scale: 1, angle: 0 })}>Full</button>
        <button type="button" className="hover:text-bone" onClick={() => onChange({ ...value, x: 0.72, y: 0.22, scale: 0.28, angle: 0 })}>Left chest</button>
      </div>
    </div>
  );
}
