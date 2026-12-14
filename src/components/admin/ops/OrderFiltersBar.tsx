"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Input, Select } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";

const ORDER_STATUSES = ["paid", "fulfilling", "partially_shipped", "shipped", "delivered", "cancelled", "refunded", "payment_failed", "pending_payment", "expired"];
const PAYMENT = ["paid", "unpaid", "partially_refunded", "refunded", "failed"];
const FULFILLMENT = ["queued", "submitting", "awaiting_approval", "submitted", "in_production", "partially_shipped", "shipped", "delivered", "on_hold", "failed", "cancelled"];

export function OrderFiltersBar() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");

  function set(key: string, value: string) {
    const p = new URLSearchParams(sp.toString());
    if (value) p.set(key, value); else p.delete(key);
    p.delete("page");
    router.push(`${pathname}?${p.toString()}`);
  }

  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
      <div className="w-full sm:w-64">
        <Input placeholder="Search email, name or #order" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" />
      </div>
      <Select className="w-auto" value={sp.get("status") ?? ""} onChange={(e) => set("status", e.target.value)} aria-label="Order status">
        <option value="">Any status</option>
        {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
      </Select>
      <Select className="w-auto" value={sp.get("payment") ?? ""} onChange={(e) => set("payment", e.target.value)} aria-label="Payment status">
        <option value="">Any payment</option>
        {PAYMENT.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
      </Select>
      <Select className="w-auto" value={sp.get("fulfillment") ?? ""} onChange={(e) => set("fulfillment", e.target.value)} aria-label="Fulfillment status">
        <option value="">Any fulfillment</option>
        {FULFILLMENT.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
      </Select>
      <Input type="date" className="w-auto" value={sp.get("from") ?? ""} onChange={(e) => set("from", e.target.value)} aria-label="From date" />
      <Input type="date" className="w-auto" value={sp.get("to") ?? ""} onChange={(e) => set("to", e.target.value)} aria-label="To date" />
      <Button type="submit" size="sm" variant="secondary">Search</Button>
      {(sp.get("q") || sp.get("status") || sp.get("payment") || sp.get("fulfillment") || sp.get("from") || sp.get("to")) && (
        <button type="button" className="label text-ash hover:text-bone" onClick={() => router.push(`${pathname}${sp.get("tab") ? `?tab=${sp.get("tab")}` : ""}`)}>Clear</button>
      )}
    </form>
  );
}
