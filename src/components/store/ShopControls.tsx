import Link from "next/link";
import { PRODUCT_TYPES } from "@/lib/pricing";
import { cn } from "@/lib/cn";

const SORTS = [
  { value: "new", label: "Newest" },
  { value: "featured", label: "Featured" },
  { value: "price_asc", label: "Price ↑" },
  { value: "price_desc", label: "Price ↓" },
];

function href(base: string, params: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

export function ShopControls({ base, type, sort, showTypes = true }: { base: string; type?: string; sort?: string; showTypes?: boolean }) {
  return (
    <div className="mb-8 flex flex-col gap-4 border-b border-white/10 pb-4 lg:flex-row lg:items-center lg:justify-between">
      {showTypes ? (
        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          <Link href={href(base, { sort })} className={cn("label shrink-0 border px-3 py-1.5", !type ? "border-bone bg-bone text-ink" : "border-white/15 text-fog hover:border-bone")}>All</Link>
          {PRODUCT_TYPES.filter((t) => t.value !== "other").map((t) => (
            <Link key={t.value} href={href(base, { type: t.value, sort })}
              className={cn("label shrink-0 border px-3 py-1.5", type === t.value ? "border-bone bg-bone text-ink" : "border-white/15 text-fog hover:border-bone")}>
              {t.label}s
            </Link>
          ))}
        </div>
      ) : <div />}
      <div className="flex items-center gap-4">
        <span className="label text-ash">Sort</span>
        {SORTS.map((s) => (
          <Link key={s.value} href={href(base, { type, sort: s.value === "new" ? undefined : s.value })}
            className={cn("label", (sort ?? "new") === s.value ? "text-bone underline underline-offset-4" : "text-ash hover:text-bone")}>{s.label}</Link>
        ))}
      </div>
    </div>
  );
}

export function Pagination({ base, page, totalPages, params }: { base: string; page: number; totalPages: number; params: Record<string, string | undefined> }) {
  if (totalPages <= 1) return null;
  return (
    <nav className="mt-16 flex items-center justify-center gap-6" aria-label="Pagination">
      {page > 1 ? <Link className="label text-fog hover:text-bone" href={href(base, { ...params, page: page > 2 ? String(page - 1) : undefined })}>← Prev</Link> : <span className="label text-smoke">← Prev</span>}
      <span className="label text-ash">{page} / {totalPages}</span>
      {page < totalPages ? <Link className="label text-fog hover:text-bone" href={href(base, { ...params, page: String(page + 1) })}>Next →</Link> : <span className="label text-smoke">Next →</span>}
    </nav>
  );
}
