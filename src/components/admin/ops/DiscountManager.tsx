"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select, Toggle } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";
import { dollarsToCents, formatMoney } from "@/lib/money";
import type { DiscountCode } from "@/lib/types";
import { copyText } from "./copy";

export function DiscountManager({ initial }: { initial: DiscountCode[] }) {
  const [codes, setCodes] = useState(initial);
  const [form, setForm] = useState({ code: "", description: "", kind: "percent" as "percent" | "fixed", value: "15", min: "", max: "", expires: "" });
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { discount } = await api<{ discount: DiscountCode }>("/api/admin/discounts", {
        method: "POST",
        json: {
          code: form.code,
          description: form.description || null,
          kind: form.kind,
          value: form.kind === "percent" ? Number(form.value) : dollarsToCents(form.value),
          min_subtotal_cents: form.min ? dollarsToCents(form.min) : 0,
          max_redemptions: form.max ? Number(form.max) : null,
          expires_at: form.expires ? new Date(`${form.expires}T23:59:59`).toISOString() : null,
        },
      });
      setCodes((c) => [discount, ...c]);
      setForm({ ...form, code: "", description: "" });
      toast(`Code ${discount.code} created in Stripe`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(d: DiscountCode, active: boolean) {
    try {
      await api(`/api/admin/discounts/${d.id}`, { method: "PATCH", json: { is_active: active } });
      setCodes((c) => c.map((x) => (x.id === d.id ? { ...x, is_active: active } : x)));
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={create} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div><Label htmlFor="dc-code">Code</Label><Input id="dc-code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "") })} placeholder="UNWELCOME15" /></div>
        <div><Label htmlFor="dc-kind">Type</Label>
          <Select id="dc-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as "percent" | "fixed" })}>
            <option value="percent">% off</option><option value="fixed">$ off</option>
          </Select>
        </div>
        <div><Label htmlFor="dc-value">{form.kind === "percent" ? "Percent" : "Amount ($)"}</Label><Input id="dc-value" required inputMode="decimal" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /></div>
        <div><Label htmlFor="dc-min">Min. order ($)</Label><Input id="dc-min" inputMode="decimal" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} placeholder="none" /></div>
        <div><Label htmlFor="dc-max">Max uses</Label><Input id="dc-max" inputMode="numeric" value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} placeholder="unlimited" /></div>
        <div><Label htmlFor="dc-exp">Expires</Label><Input id="dc-exp" type="date" value={form.expires} onChange={(e) => setForm({ ...form, expires: e.target.value })} /></div>
        <div className="col-span-2"><Label htmlFor="dc-desc">Note</Label><Input id="dc-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="e.g. TikTok launch" /></div>
        <div className="flex items-end"><Button type="submit" loading={busy} className="w-full">Create code</Button></div>
      </form>
      <p className="text-xs text-ash">Codes are created as Stripe coupons + promotion codes, so customers can enter them in the cart or on Stripe Checkout.</p>
      <ul className="divide-y divide-white/5 text-sm">
        {codes.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-3 py-2.5">
            <button onClick={() => copyText(d.code, "Code copied")} className="font-mono font-bold hover:text-signal" title="Copy">{d.code}</button>
            <span className="text-fog">{d.kind === "percent" ? `${d.value}% off` : `${formatMoney(d.value)} off`}</span>
            <span className="text-xs text-ash">
              {d.times_redeemed} used{d.max_redemptions ? ` / ${d.max_redemptions}` : ""}
              {d.min_subtotal_cents ? ` · min ${formatMoney(d.min_subtotal_cents)}` : ""}
              {d.expires_at ? ` · expires ${new Date(d.expires_at).toLocaleDateString()}` : ""}
              {d.description ? ` · ${d.description}` : ""}
            </span>
            <span className="ml-auto"><Toggle checked={d.is_active} onChange={(v) => toggle(d, v)} label={d.is_active ? "Active" : "Off"} /></span>
          </li>
        ))}
        {!codes.length && <li className="py-6 text-center text-ash">No codes yet.</li>}
      </ul>
    </div>
  );
}
