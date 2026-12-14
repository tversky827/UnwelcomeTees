"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input, Label, Toggle } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";
import { formatMoney } from "@/lib/money";
import type { ReferralCode } from "@/lib/types";
import { copyText } from "./copy";

export function ReferralManager({ initial, baseUrl, performance }: {
  initial: ReferralCode[]; baseUrl: string; performance: { code: string; orders: number; revenue_cents: number; profit_cents: number }[];
}) {
  const [refs, setRefs] = useState(initial);
  const [form, setForm] = useState({ code: "", name: "", email: "", commission: "10" });
  const [busy, setBusy] = useState(false);
  const perf = new Map(performance.map((p) => [p.code, p]));

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { referral } = await api<{ referral: ReferralCode }>("/api/admin/referrals", {
        method: "POST",
        json: { code: form.code, name: form.name, email: form.email || null, commission_percent: Number(form.commission) || 0 },
      });
      setRefs((r) => [referral, ...r]);
      setForm({ code: "", name: "", email: "", commission: form.commission });
      toast("Referral partner added");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(r: ReferralCode, active: boolean) {
    try {
      await api(`/api/admin/referrals/${r.id}`, { method: "PATCH", json: { is_active: active } });
      setRefs((x) => x.map((y) => (y.id === r.id ? { ...y, is_active: active } : y)));
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={create} className="grid grid-cols-2 gap-3">
        <div><Label htmlFor="rf-name">Partner name</Label><Input id="rf-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value, code: form.code || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20) })} /></div>
        <div><Label htmlFor="rf-code">Code</Label><Input id="rf-code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })} placeholder="creatorname" /></div>
        <div><Label htmlFor="rf-email">Email</Label><Input id="rf-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        <div><Label htmlFor="rf-comm">Commission %</Label><Input id="rf-comm" inputMode="decimal" value={form.commission} onChange={(e) => setForm({ ...form, commission: e.target.value })} /></div>
        <div className="col-span-2"><Button type="submit" loading={busy}>Add partner</Button></div>
      </form>
      <ul className="divide-y divide-white/5 text-sm">
        {refs.map((r) => {
          const p = perf.get(r.code);
          const link = `${baseUrl.replace(/\/$/, "")}/?ref=${r.code}`;
          return (
            <li key={r.id} className="py-2.5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium">{r.name}</span>
                <button onClick={() => copyText(link, "Referral link copied")} className="font-mono text-xs text-fog hover:text-signal">{link}</button>
                <span className="ml-auto"><Toggle checked={r.is_active} onChange={(v) => toggle(r, v)} label={r.is_active ? "Active" : "Off"} /></span>
              </div>
              <div className="mt-1 text-xs text-ash">
                {p ? <>{p.orders} orders · {formatMoney(p.revenue_cents)} revenue · {formatMoney(p.profit_cents)} profit</> : "No orders yet"} (90d)
                {Number(r.commission_percent) > 0 && p && <> · owes ≈ {formatMoney(Math.round((p.revenue_cents * Number(r.commission_percent)) / 100))} at {Number(r.commission_percent)}%</>}
              </div>
            </li>
          );
        })}
        {!refs.length && <li className="py-6 text-center text-ash">No referral partners yet. Links look like <code>/?ref=code</code> and attribute orders for 30 days.</li>}
      </ul>
    </div>
  );
}
