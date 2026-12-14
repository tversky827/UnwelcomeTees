import Link from "next/link";
import { cn } from "@/lib/cn";

export function PageHeader({ title, description, actions, back }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {back && <Link href={back.href} className="label mb-2 inline-block text-ash hover:text-bone">← {back.label}</Link>}
        <h1 className="display text-4xl sm:text-5xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm text-ash">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "ok" | "bad" | "warn" }) {
  return (
    <div className="admin-card p-4">
      <div className="label text-ash">{label}</div>
      <div className={cn("mt-2 font-display text-3xl tracking-wide", tone === "ok" && "text-ok", tone === "bad" && "text-bad", tone === "warn" && "text-warn")}>{value}</div>
      {sub && <div className="mt-1 text-xs text-ash">{sub}</div>}
    </div>
  );
}

export function Section({ title, actions, children, className }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("admin-card", className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <h2 className="label text-bone">{title}</h2>
          {actions}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-sm border border-dashed border-white/15 px-6 py-14 text-center">
      <div className="display text-2xl text-fog">{title}</div>
      {children && <div className="mt-2 max-w-md text-sm text-ash">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[640px] text-left text-sm [&_td]:border-t [&_td]:border-white/5 [&_td]:px-3 [&_td]:py-2.5 [&_th]:label [&_th]:px-3 [&_th]:py-2 [&_th]:font-normal [&_th]:text-ash">
        {children}
      </table>
    </div>
  );
}
