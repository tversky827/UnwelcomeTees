"use client";
import { useState } from "react";
import { api } from "@/lib/fetcher";
import { toast } from "@/components/ui/Toast";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { Toggle } from "@/components/ui/Field";
import { EmptyState } from "@/components/admin/ui";
import { TemplateForm, draftFromTemplate } from "./TemplateForm";
import { TYPE_LABELS, dollars, type Collection, type PricingRule, type ProductTemplate } from "./types";

export function TemplatesManager({ initial, collections, rules }: { initial: ProductTemplate[]; collections: Pick<Collection, "id" | "title">[]; rules: PricingRule[] }) {
  const [templates, setTemplates] = useState(initial);
  const [editing, setEditing] = useState<ProductTemplate | null>(null);

  const ruleProfit = (type: string) => rules.find((r) => r.product_type === type)?.target_profit_cents ?? rules.find((r) => r.product_type === "other")?.target_profit_cents;

  async function patch(id: string, body: Partial<ProductTemplate>) {
    const prev = templates;
    setTemplates((ts) => ts.map((t) => (t.id === id ? { ...t, ...body } : t)));
    try {
      await api(`/api/admin/templates/${id}`, { method: "PATCH", json: body });
    } catch (e) {
      setTemplates(prev);
      toast.error((e as Error).message);
    }
  }

  async function move(index: number, dir: -1 | 1) {
    const j = index + dir;
    if (j < 0 || j >= templates.length) return;
    const next = [...templates];
    [next[index], next[j]] = [next[j], next[index]];
    const withOrder = next.map((t, i) => ({ ...t, sort_order: i }));
    setTemplates(withOrder);
    try {
      await Promise.all([withOrder[index], withOrder[j]].map((t) => api(`/api/admin/templates/${t.id}`, { method: "PATCH", json: { sort_order: t.sort_order } })));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function remove(t: ProductTemplate) {
    if (!confirm(`Delete template "${t.name}"? Products already published from it are not affected.`)) return;
    try {
      await api(`/api/admin/templates/${t.id}`, { method: "DELETE" });
      setTemplates((ts) => ts.filter((x) => x.id !== t.id));
      toast("Template deleted");
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (!templates.length) {
    return (
      <EmptyState title="No templates yet" action={<ButtonLink href="/admin/catalog" variant="signal">Browse Printify catalog</ButtonLink>}>
        A template is a blank you sell over and over: a specific garment from a specific print provider, with default colors, sizes, placement and target profit.
        Suggested starter set: a heavyweight tee (e.g. Comfort Colors 1717), a standard tee (Bella+Canvas 3001), a hoodie (Gildan 18500), a crewneck (Gildan 18000) and a dad hat.
      </EmptyState>
    );
  }

  return (
    <>
      <div className="admin-card divide-y divide-white/5">
        {templates.map((t, i) => (
          <div key={t.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
            <div className="flex flex-col">
              <button onClick={() => move(i, -1)} disabled={i === 0} className="text-ash hover:text-bone disabled:opacity-20" aria-label="Move up">▲</button>
              <button onClick={() => move(i, 1)} disabled={i === templates.length - 1} className="text-ash hover:text-bone disabled:opacity-20" aria-label="Move down">▼</button>
            </div>
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-sm bg-[#e9e6df]">
              {t.preview_image_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={t.preview_image_url} alt="" className="absolute inset-0 h-full w-full object-contain p-1" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-semibold">{t.name}</span>
                <Badge>{TYPE_LABELS[t.product_type] ?? t.product_type}</Badge>
              </div>
              <div className="truncate text-xs text-ash">
                {t.blueprint_title} · {t.print_provider_title} · {t.colors.length || "all"} colors · {t.sizes.length || "all"} sizes · {t.print_position}
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="text-bone">${dollars(t.target_profit_cents ?? ruleProfit(t.product_type) ?? 0)}</div>
              <div className="text-ash">{t.target_profit_cents != null ? "target profit" : "rule default"}</div>
            </div>
            <Toggle checked={t.is_active} onChange={(v) => patch(t.id, { is_active: v })} label={<span className="text-xs">Active</span>} />
            <div className="flex gap-1">
              <Button size="sm" variant="secondary" onClick={() => setEditing(t)}>Edit</Button>
              <Button size="sm" variant="ghost" onClick={() => remove(t)}>Delete</Button>
            </div>
          </div>
        ))}
      </div>
      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} side title={editing ? `Edit ${editing.name}` : ""} className="max-w-3xl">
        {editing && (
          <TemplateForm key={editing.id} initial={draftFromTemplate(editing)} collections={collections} onCancel={() => setEditing(null)}
            onSaved={(saved) => { setTemplates((ts) => ts.map((x) => (x.id === saved.id ? saved : x))); setEditing(null); }} />
        )}
      </Modal>
    </>
  );
}
