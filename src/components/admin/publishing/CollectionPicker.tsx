"use client";
import { cn } from "@/lib/cn";
import type { Collection } from "./types";

export function CollectionPicker({ collections, value, onChange }: { collections: Pick<Collection, "id" | "title">[]; value: string[]; onChange: (ids: string[]) => void }) {
  if (!collections.length) return <p className="text-xs text-ash">No collections yet — create them in Collections.</p>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {collections.map((c) => {
        const on = value.includes(c.id);
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== c.id) : [...value, c.id])}
            className={cn("rounded-sm border px-2 py-1 text-xs transition", on ? "border-bone bg-bone text-ink" : "border-white/15 text-fog hover:border-white/40")}
          >
            {c.title}
          </button>
        );
      })}
    </div>
  );
}

export function ChipSelect({ options, value, onChange, swatch }: { options: string[]; value: string[]; onChange: (v: string[]) => void; swatch?: (o: string) => string }) {
  const all = value.length === 0;
  return (
    <div>
      <div className="mb-1.5 flex gap-3 text-[11px] text-ash">
        <button type="button" className="hover:text-bone" onClick={() => onChange([])}>All{all ? " ✓" : ""}</button>
        <button type="button" className="hover:text-bone" onClick={() => onChange(options.slice())}>Select each</button>
        <span>{all ? `all ${options.length}` : `${value.length} selected`}</span>
      </div>
      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
        {options.map((o) => {
          const on = all || value.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={on}
              onClick={() => {
                const base = all ? options.slice() : value;
                const next = base.includes(o) ? base.filter((x) => x !== o) : [...base, o];
                onChange(next.length === options.length ? [] : next);
              }}
              className={cn("inline-flex items-center gap-1.5 rounded-sm border px-2 py-1 text-xs transition", on ? "border-bone/70 bg-white/10 text-bone" : "border-white/10 text-ash line-through hover:text-fog")}
            >
              {swatch && <span className="h-3 w-3 rounded-full border border-white/20" style={{ background: swatch(o) }} />}
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}
