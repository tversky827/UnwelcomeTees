"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { Input } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";

const PRESETS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "mtd", label: "Month to date" },
  { key: "90d", label: "90 days" },
  { key: "365d", label: "12 months" },
];

/** Date range control: presets first, custom range after. Scopes everything on the page. */
export function RangeFilter({ active }: { active: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [from, setFrom] = useState(sp.get("from") ?? "");
  const [to, setTo] = useState(sp.get("to") ?? "");
  const go = (params: Record<string, string>) => router.push(`${pathname}?${new URLSearchParams(params).toString()}`);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap rounded-sm border border-white/10 p-0.5">
        {PRESETS.map((p) => (
          <button key={p.key} onClick={() => go({ range: p.key })}
            className={cn("rounded-sm px-3 py-1.5 text-xs", active === p.key ? "bg-bone font-semibold text-ink" : "text-fog hover:bg-white/5")}>
            {p.label}
          </button>
        ))}
      </div>
      <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); if (from && to) go({ from, to }); }}>
        <Input type="date" className="w-auto py-1.5 text-xs" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Custom range start" />
        <span className="text-ash">–</span>
        <Input type="date" className="w-auto py-1.5 text-xs" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Custom range end" />
        <Button size="sm" variant={active === "custom" ? "primary" : "secondary"} disabled={!from || !to}>Apply</Button>
      </form>
    </div>
  );
}
