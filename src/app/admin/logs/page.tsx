import Link from "next/link";
import { PageHeader, Section } from "@/components/admin/ui";
import { Badge, type Tone } from "@/components/ui/Badge";
import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/cn";

export const dynamic = "force-dynamic";
export const metadata = { title: "Logs" };

const LEVEL_TONE: Record<string, Tone> = { debug: "neutral", info: "info", warn: "warn", error: "bad" };
const TABS = [["app", "App logs"], ["webhooks", "Webhooks"], ["jobs", "Fulfillment jobs"]] as const;

function fmt(ts: string) {
  return new Date(ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function Json({ value }: { value: unknown }) {
  if (value == null) return null;
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-xs text-ash hover:text-bone">context</summary>
      <pre className="mt-1 max-h-80 overflow-auto rounded-sm bg-ink p-3 text-[11px] leading-relaxed text-fog">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}

type SP = { tab?: string; level?: string; scope?: string; source?: string; status?: string };

export default async function LogsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "app";
  return (
    <div className="space-y-6">
      <PageHeader title="Logs" description="Server-side errors, incoming webhooks and the fulfillment job queue. Newest first, last 200 rows." />
      <nav className="flex gap-1 border-b border-white/10">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/admin/logs?tab=${k}`} className={cn("label -mb-px border-b-2 px-3 py-2", tab === k ? "border-signal text-bone" : "border-transparent text-ash hover:text-bone")}>{label}</Link>
        ))}
      </nav>
      {tab === "app" && <AppLogs level={sp.level} scope={sp.scope} />}
      {tab === "webhooks" && <Webhooks source={sp.source} status={sp.status} />}
      {tab === "jobs" && <Jobs status={sp.status} />}
    </div>
  );
}

async function AppLogs({ level, scope }: { level?: string; scope?: string }) {
  let q = createAdminClient().from("app_logs").select("*").order("created_at", { ascending: false }).limit(200);
  if (level && ["debug", "info", "warn", "error"].includes(level)) q = q.eq("level", level);
  if (scope) q = q.ilike("scope", `${scope.replace(/[%_]/g, "")}%`);
  const { data } = await q;
  const rows = (data ?? []) as { id: number; level: string; scope: string; message: string; context: unknown; created_at: string }[];
  return (
    <Section title="App logs">
      <form className="mb-4 flex flex-wrap items-end gap-2" action="/admin/logs">
        <input type="hidden" name="tab" value="app" />
        <select name="level" defaultValue={level ?? ""} className="admin-input w-auto" aria-label="Level">
          <option value="">All levels</option><option value="error">Error</option><option value="warn">Warn</option><option value="info">Info</option><option value="debug">Debug</option>
        </select>
        <input name="scope" defaultValue={scope ?? ""} placeholder="Scope prefix, e.g. stripe" className="admin-input w-56" aria-label="Scope" />
        <button className="label rounded-sm border border-white/15 px-3 py-2 text-fog hover:text-bone">Filter</button>
      </form>
      <ul className="divide-y divide-white/5 font-mono text-xs">
        {rows.map((r) => (
          <li key={r.id} className="py-2">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-ash">{fmt(r.created_at)}</span>
              <Badge tone={LEVEL_TONE[r.level] ?? "neutral"}>{r.level}</Badge>
              <Link href={`/admin/logs?tab=app&scope=${encodeURIComponent(r.scope)}`} className="text-fog hover:text-bone">{r.scope}</Link>
              <span className="break-all text-bone">{r.message}</span>
            </div>
            <Json value={r.context} />
          </li>
        ))}
        {!rows.length && <li className="py-10 text-center font-sans text-sm text-ash">No log entries match.</li>}
      </ul>
    </Section>
  );
}

async function Webhooks({ source, status }: { source?: string; status?: string }) {
  let q = createAdminClient().from("webhook_events").select("id, source, event_id, type, processed_at, error, attempts, created_at, payload").order("created_at", { ascending: false }).limit(200);
  if (source === "stripe" || source === "printify") q = q.eq("source", source);
  if (status === "failed") q = q.not("error", "is", null);
  if (status === "unprocessed") q = q.is("processed_at", null);
  const { data } = await q;
  const rows = (data ?? []) as { id: number; source: string; event_id: string; type: string; processed_at: string | null; error: string | null; attempts: number; created_at: string; payload: unknown }[];
  const chip = (k: string, v: string | undefined, label: string, cur: string | undefined, other: Record<string, string | undefined>) => {
    const params = new URLSearchParams({ tab: "webhooks", ...Object.fromEntries(Object.entries({ ...other, [k]: v }).filter(([, x]) => x)) as Record<string, string> });
    return <Link key={`${k}${v}`} href={`/admin/logs?${params}`} className={cn("label rounded-sm px-2 py-1", cur === v ? "bg-white/10 text-bone" : "text-ash hover:text-bone")}>{label}</Link>;
  };
  return (
    <Section title="Webhook events">
      <div className="mb-4 flex flex-wrap gap-4">
        <div className="flex gap-1">{[[undefined, "All"], ["stripe", "Stripe"], ["printify", "Printify"]].map(([v, l]) => chip("source", v, l!, source, { status }))}</div>
        <div className="flex gap-1">{[[undefined, "Any status"], ["failed", "Errored"], ["unprocessed", "Unprocessed"]].map(([v, l]) => chip("status", v, l!, status, { source }))}</div>
      </div>
      <ul className="divide-y divide-white/5 text-xs">
        {rows.map((r) => (
          <li key={r.id} className="py-2">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-mono text-ash">{fmt(r.created_at)}</span>
              <Badge tone="neutral">{r.source}</Badge>
              <span className="font-mono text-bone">{r.type}</span>
              {r.error ? <Badge tone="bad">error</Badge> : r.processed_at ? <Badge tone="ok">processed</Badge> : <Badge tone="warn">pending</Badge>}
              {r.attempts > 1 && <span className="text-ash">{r.attempts} attempts</span>}
              <span className="font-mono text-ash">{r.event_id}</span>
            </div>
            {r.error && <p className="mt-1 font-mono text-bad">{r.error}</p>}
            <Json value={r.payload} />
          </li>
        ))}
        {!rows.length && <li className="py-10 text-center text-sm text-ash">No webhook events yet. Register endpoints in Settings → Integrations.</li>}
      </ul>
    </Section>
  );
}

async function Jobs({ status }: { status?: string }) {
  const valid = ["pending", "running", "succeeded", "failed", "dead"];
  const filter = status && valid.includes(status) ? status : "problems";
  let q = createAdminClient().from("fulfillment_jobs").select("id, order_id, kind, status, attempts, max_attempts, next_run_at, last_error, updated_at, orders(order_number)").order("updated_at", { ascending: false }).limit(200);
  q = filter === "problems" ? q.in("status", ["failed", "dead"]) : q.eq("status", filter);
  const { data } = await q;
  const rows = (data ?? []) as unknown as { id: string; order_id: string; kind: string; status: string; attempts: number; max_attempts: number; next_run_at: string; last_error: string | null; updated_at: string; orders: { order_number: number } | null }[];
  const tone: Record<string, Tone> = { pending: "neutral", running: "info", succeeded: "ok", failed: "warn", dead: "bad" };
  return (
    <Section title="Fulfillment jobs">
      <div className="mb-4 flex flex-wrap gap-1">
        {["problems", ...valid].map((s) => (
          <Link key={s} href={`/admin/logs?tab=jobs&status=${s}`} className={cn("label rounded-sm px-2 py-1", filter === s ? "bg-white/10 text-bone" : "text-ash hover:text-bone")}>{s === "problems" ? "Failed + dead" : s}</Link>
        ))}
      </div>
      <p className="mb-3 text-xs text-ash">Failed jobs retry automatically with backoff. Dead jobs exhausted their retries — open the order and use Retry after fixing the cause.</p>
      <ul className="divide-y divide-white/5 text-xs">
        {rows.map((j) => (
          <li key={j.id} className="py-2">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-mono text-ash">{fmt(j.updated_at)}</span>
              <Badge tone={tone[j.status] ?? "neutral"}>{j.status}</Badge>
              <span className="font-mono text-bone">{j.kind}</span>
              <Link href={`/admin/orders/${j.order_id}`} className="text-fog underline hover:text-bone">Order #{j.orders?.order_number ?? "?"}</Link>
              <span className="text-ash">attempt {j.attempts}/{j.max_attempts}</span>
              {(j.status === "failed" || j.status === "pending") && <span className="text-ash">next run {fmt(j.next_run_at)}</span>}
            </div>
            {j.last_error && <p className="mt-1 break-all font-mono text-bad">{j.last_error}</p>}
          </li>
        ))}
        {!rows.length && <li className="py-10 text-center text-sm text-ash">No jobs in this state.</li>}
      </ul>
    </Section>
  );
}
