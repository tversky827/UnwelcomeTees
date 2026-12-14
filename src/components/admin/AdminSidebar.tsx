"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { cn } from "@/lib/cn";

export const ADMIN_NAV = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/quick-publish", label: "Quick Publish", accent: true },
  { href: "/admin/designs", label: "Design Library" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/catalog", label: "Printify Catalog" },
  { href: "/admin/templates", label: "Product Templates" },
  { href: "/admin/collections", label: "Collections" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/analytics", label: "Analytics" },
  { href: "/admin/marketing", label: "Marketing" },
  { href: "/admin/reviews", label: "Reviews" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/logs", label: "Logs" },
] as const;

export function AdminSidebar({ email }: { email: string | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
  return (
    <>
      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-white/10 bg-ink/95 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/admin"><Logo className="text-xl" /></Link>
        <button onClick={() => setOpen((o) => !o)} className="label text-fog" aria-expanded={open}>{open ? "Close" : "Menu"}</button>
      </div>
      <aside className={cn(
        "fixed inset-y-0 left-0 z-50 w-64 shrink-0 flex-col border-r border-white/10 bg-charcoal transition-transform lg:sticky lg:top-0 lg:flex lg:h-dvh lg:translate-x-0",
        open ? "flex translate-x-0" : "-translate-x-full lg:flex",
      )}>
        <div className="px-5 pb-4 pt-6">
          <Link href="/admin" onClick={() => setOpen(false)}><Logo className="text-2xl" /></Link>
          <div className="label mt-2 text-ash">Control room</div>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 pb-4">
          {ADMIN_NAV.map((item) => (
            <Link key={item.href} href={item.href} onClick={() => setOpen(false)}
              className={cn(
                "mb-0.5 flex items-center justify-between rounded-sm px-3 py-2 text-sm transition",
                isActive(item.href, "exact" in item ? item.exact : false) ? "bg-bone text-ink" : "text-fog hover:bg-white/5 hover:text-bone",
              )}>
              {item.label}
              {"accent" in item && item.accent && <span className="h-1.5 w-1.5 rounded-full bg-signal" />}
            </Link>
          ))}
        </nav>
        <div className="border-t border-white/10 px-5 py-4 text-xs text-ash">
          <div className="truncate">{email}</div>
          <div className="mt-2 flex gap-3">
            <Link href="/" className="hover:text-bone">View store ↗</Link>
            <form action="/auth/signout" method="post"><button className="hover:text-bone">Sign out</button></form>
          </div>
        </div>
      </aside>
      {open && <button aria-label="Close menu" className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setOpen(false)} />}
    </>
  );
}
