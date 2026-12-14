"use client";
import { useState } from "react";
import { Section } from "@/components/admin/ui";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";
import { copyText } from "./copy";

type Flags = Record<string, boolean | string>;
type Step = { key: string; label: string; required: boolean };
type PrintifyStatus = { connected: boolean; shops?: { id: number; title: string; sales_channel?: string }[]; shopId?: string | null; shopFound?: boolean; hint?: string | null; error?: string };

const STRIPE_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "charge.refunded",
  "charge.dispute.created",
];

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="w-28 shrink-0 text-ash">{label}</span>
      <code className="min-w-0 flex-1 truncate rounded-sm bg-ink px-2 py-1.5 font-mono text-fog">{value}</code>
      <button className="label text-ash hover:text-bone" onClick={() => copyText(value)}>Copy</button>
    </div>
  );
}

export function IntegrationsPanel({ flags, steps, stripeWebhookUrl, printifyWebhookUrl, cronUrls }: {
  flags: Flags; steps: Step[]; stripeWebhookUrl: string; printifyWebhookUrl: string; cronUrls: string[];
}) {
  const [status, setStatus] = useState<PrintifyStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [jobResult, setJobResult] = useState<unknown>(null);

  async function run<T>(key: string, fn: () => Promise<T>, after: (r: T) => void) {
    setBusy(key);
    try {
      after(await fn());
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Section title="Integrations">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <div className="label mb-2 text-fog">Environment</div>
          <ul className="space-y-1.5 text-sm">
            <li className="flex items-center justify-between gap-2">
              <span className="text-fog">Stripe mode</span>
              <Badge tone={flags.stripeMode === "live" ? "signal" : "info"}>{String(flags.stripeMode)}</Badge>
            </li>
            {steps.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-2">
                <span className="text-fog">{s.label}</span>
                {flags[s.key] ? <Badge tone="ok">✓ set</Badge> : s.required ? <Badge tone="bad">✕ missing</Badge> : <Badge tone="neutral">optional</Badge>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ash">Secrets live in environment variables (Vercel → Project → Settings → Environment Variables) and are never sent to the browser. See the deployment docs.</p>
        </div>

        <div className="space-y-5">
          <div>
            <div className="label mb-2 text-fog">Printify</div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" loading={busy === "test"} onClick={() => run("test", () => api<PrintifyStatus>("/api/admin/printify/status"), setStatus)}>Test connection</Button>
              <Button size="sm" variant="secondary" loading={busy === "hooks"} onClick={() => run("hooks", () => api<{ url: string; results: unknown }>("/api/admin/printify/webhooks", { method: "POST" }), (r) => toast(`Webhooks registered → ${r.url}`))}>Register webhooks</Button>
            </div>
            {status && (
              <div className="mt-3 space-y-1 text-xs">
                {status.connected ? <p className="text-ok">✓ Token valid.</p> : <p className="text-bad">✕ {status.error}</p>}
                {status.hint && <p className="text-warn">{status.hint}</p>}
                {status.shops?.map((s) => (
                  <p key={s.id} className="font-mono text-fog">{String(s.id) === status.shopId ? "→ " : "  "}{s.id} · {s.title}{s.sales_channel ? ` (${s.sales_channel})` : ""}</p>
                ))}
              </div>
            )}
            <div className="mt-3"><CopyRow label="Webhook URL" value={printifyWebhookUrl} /></div>
          </div>

          <div>
            <div className="label mb-2 text-fog">Stripe webhook</div>
            <CopyRow label="Endpoint URL" value={stripeWebhookUrl} />
            <p className="mt-2 text-xs text-ash">In Stripe → Developers → Webhooks, add the endpoint, select these events, then put the signing secret in STRIPE_WEBHOOK_SECRET:</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {STRIPE_EVENTS.map((e) => <code key={e} className="rounded-sm bg-ink px-1.5 py-0.5 font-mono text-[11px] text-fog">{e}</code>)}
            </div>
            <button className="label mt-2 text-ash hover:text-bone" onClick={() => copyText(STRIPE_EVENTS.join("\n"), "Event list copied")}>Copy event list</button>
          </div>

          <div>
            <div className="label mb-2 text-fog">Background jobs</div>
            <p className="mb-2 text-xs text-ash">Vercel Cron calls these with CRON_SECRET to retry fulfillment and reconcile payments/shipments. Run them now if you don&apos;t want to wait.</p>
            {cronUrls.map((u) => <div key={u} className="mb-1"><CopyRow label="Cron" value={u} /></div>)}
            <Button size="sm" variant="secondary" className="mt-2" loading={busy === "jobs"} onClick={() => run("jobs", () => api("/api/admin/jobs/run", { method: "POST" }), (r) => { setJobResult(r); toast("Jobs ran"); })}>Run jobs now</Button>
            {jobResult != null && <pre className="mt-2 max-h-48 overflow-auto rounded-sm bg-ink p-2 text-[11px] text-fog">{JSON.stringify(jobResult, null, 2)}</pre>}
          </div>
        </div>
      </div>
    </Section>
  );
}
