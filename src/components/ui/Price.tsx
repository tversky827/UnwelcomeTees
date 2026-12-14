import { formatMoney } from "@/lib/money";

export function Price({ cents, compareAt, from, className }: { cents: number; compareAt?: number | null; from?: boolean; className?: string }) {
  return (
    <span className={className}>
      {from && <span className="mr-1 text-ash">from</span>}
      <span>{formatMoney(cents)}</span>
      {compareAt && compareAt > cents && <span className="ml-2 text-ash line-through">{formatMoney(compareAt)}</span>}
    </span>
  );
}
