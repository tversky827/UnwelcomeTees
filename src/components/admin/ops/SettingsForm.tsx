"use client";
import { useState } from "react";
import { Section } from "@/components/admin/ui";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select, Toggle } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";
import { dollarsToCents } from "@/lib/money";
import type { StoreSettings } from "@/lib/types";

const centsToInput = (c: number) => (c / 100).toFixed(2);

const SHIPPING_HELP: Record<StoreSettings["shipping_mode"], string> = {
  customer_pays: "Customers pay Printify's real shipping rate at checkout. Your margin is untouched by shipping.",
  free: "Customers pay $0 shipping. You absorb the full provider shipping cost — the pricing engine raises retail prices to keep your target profit.",
  flat: "Customers pay a flat rate. If the provider charges more, you pay the difference (shown as shipping subsidy on each order).",
  free_over_threshold: "Customers pay real shipping below the threshold and $0 above it. Above the threshold you absorb shipping.",
};

export function SettingsForm({ initial }: { initial: StoreSettings }) {
  const [s, setS] = useState({
    store_name: initial.store_name,
    support_email: initial.support_email ?? "",
    announcement: initial.announcement ?? "",
    instagram_url: initial.instagram_url ?? "",
    tiktok_url: initial.tiktok_url ?? "",
    x_url: initial.x_url ?? "",
    reddit_url: initial.reddit_url ?? "",
    stripe_fee_percent: String(initial.stripe_fee_percent),
    stripe_fee_fixed: centsToInput(initial.stripe_fee_fixed_cents),
    shipping_mode: initial.shipping_mode,
    flat_shipping: centsToInput(initial.flat_shipping_cents),
    free_threshold: centsToInput(initial.free_shipping_threshold_cents),
    shipping_countries: initial.shipping_countries.join(", "),
    auto_submit_orders: initial.auto_submit_orders,
    discount_buffer: String(initial.default_discount_buffer_percent),
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof s>(k: K, v: (typeof s)[K]) => setS((x) => ({ ...x, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/admin/settings", {
        method: "PATCH",
        json: {
          settings: {
            store_name: s.store_name,
            support_email: s.support_email,
            announcement: s.announcement.trim() || null,
            instagram_url: s.instagram_url, tiktok_url: s.tiktok_url, x_url: s.x_url, reddit_url: s.reddit_url,
            stripe_fee_percent: Number(s.stripe_fee_percent),
            stripe_fee_fixed_cents: dollarsToCents(s.stripe_fee_fixed),
            shipping_mode: s.shipping_mode,
            flat_shipping_cents: dollarsToCents(s.flat_shipping),
            free_shipping_threshold_cents: dollarsToCents(s.free_threshold),
            shipping_countries: s.shipping_countries.split(/[\s,]+/).map((c) => c.trim().toUpperCase()).filter(Boolean),
            auto_submit_orders: s.auto_submit_orders,
            default_discount_buffer_percent: Number(s.discount_buffer),
          },
        },
      });
      toast("Settings saved");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Store">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="s-name">Store name</Label><Input id="s-name" value={s.store_name} onChange={(e) => set("store_name", e.target.value)} /></div>
            <div><Label htmlFor="s-email">Support email</Label><Input id="s-email" type="email" value={s.support_email} onChange={(e) => set("support_email", e.target.value)} /></div>
            <div className="sm:col-span-2"><Label htmlFor="s-ann">Announcement bar</Label><Input id="s-ann" maxLength={200} value={s.announcement} onChange={(e) => set("announcement", e.target.value)} placeholder="Leave empty to hide" /></div>
            <div><Label htmlFor="s-ig">Instagram URL</Label><Input id="s-ig" type="url" value={s.instagram_url} onChange={(e) => set("instagram_url", e.target.value)} /></div>
            <div><Label htmlFor="s-tt">TikTok URL</Label><Input id="s-tt" type="url" value={s.tiktok_url} onChange={(e) => set("tiktok_url", e.target.value)} /></div>
            <div><Label htmlFor="s-x">X URL</Label><Input id="s-x" type="url" value={s.x_url} onChange={(e) => set("x_url", e.target.value)} /></div>
            <div><Label htmlFor="s-rd">Reddit URL</Label><Input id="s-rd" type="url" value={s.reddit_url} onChange={(e) => set("reddit_url", e.target.value)} /></div>
          </div>
        </Section>

        <Section title="Orders & fees">
          <div className="space-y-4">
            <div>
              <Toggle checked={s.auto_submit_orders} onChange={(v) => set("auto_submit_orders", v)} label="Auto-submit paid orders to Printify" />
              <p className="mt-1.5 text-xs leading-relaxed text-ash">
                {s.auto_submit_orders
                  ? "On: paid orders are sent to Printify and into production automatically. Fastest shipping, no manual step."
                  : "Off: paid orders wait in Orders → Needs approval until you approve them. Recommended while you're testing or want to eyeball each order."}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><Label htmlFor="s-fp">Stripe fee %</Label><Input id="s-fp" inputMode="decimal" value={s.stripe_fee_percent} onChange={(e) => set("stripe_fee_percent", e.target.value)} /></div>
              <div><Label htmlFor="s-ff">Stripe fee fixed ($)</Label><Input id="s-ff" inputMode="decimal" value={s.stripe_fee_fixed} onChange={(e) => set("stripe_fee_fixed", e.target.value)} /></div>
              <div><Label htmlFor="s-db">Discount buffer %</Label><Input id="s-db" inputMode="decimal" value={s.discount_buffer} onChange={(e) => set("discount_buffer", e.target.value)} /></div>
            </div>
            <p className="text-xs text-ash">Fees are used for profit estimates (Stripe US default: 2.9% + $0.30). The discount buffer prices products so your target profit still holds if a customer uses a discount of that size.</p>
          </div>
        </Section>
      </div>

      <Section title="Shipping">
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <div className="space-y-3">
            <div><Label htmlFor="s-sm">Who pays shipping?</Label>
              <Select id="s-sm" value={s.shipping_mode} onChange={(e) => set("shipping_mode", e.target.value as StoreSettings["shipping_mode"])}>
                <option value="customer_pays">Customer pays actual rate</option>
                <option value="free">Free shipping (I absorb it)</option>
                <option value="flat">Flat rate</option>
                <option value="free_over_threshold">Free over a threshold</option>
              </Select>
            </div>
            {s.shipping_mode === "flat" && <div><Label htmlFor="s-flat">Flat rate ($)</Label><Input id="s-flat" inputMode="decimal" value={s.flat_shipping} onChange={(e) => set("flat_shipping", e.target.value)} /></div>}
            {s.shipping_mode === "free_over_threshold" && <div><Label htmlFor="s-thr">Free over ($)</Label><Input id="s-thr" inputMode="decimal" value={s.free_threshold} onChange={(e) => set("free_threshold", e.target.value)} /></div>}
            <div><Label htmlFor="s-cc">Ship to countries (ISO codes)</Label><Input id="s-cc" value={s.shipping_countries} onChange={(e) => set("shipping_countries", e.target.value)} placeholder="US, CA, GB" /></div>
          </div>
          <div className="rounded-sm border border-white/10 bg-white/[0.02] p-4 text-sm leading-relaxed text-fog">{SHIPPING_HELP[s.shipping_mode]}</div>
        </div>
      </Section>

      <div className="flex justify-end"><Button type="submit" loading={busy}>Save settings</Button></div>
    </form>
  );
}
