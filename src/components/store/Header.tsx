"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { useCart } from "@/components/cart/CartProvider";
import { cn } from "@/lib/cn";

const NAV = [
  { href: "/shop", label: "Shop All" },
  { href: "/new-arrivals", label: "New Arrivals" },
  { href: "/best-sellers", label: "Best Sellers" },
  { href: "/collections", label: "Collections" },
  { href: "/about", label: "About" },
];

export function Header({ collections }: { collections: { slug: string; title: string }[] }) {
  const { count, setOpen, ready } = useCart();
  const pathname = usePathname();
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [q, setQ] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const nav = collections.length ? NAV : NAV.filter((n) => n.href !== "/collections");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) { setLastPath(pathname); setMenu(false); setSearch(false); }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
  };

  return (
    <header className={cn("sticky top-0 z-40 border-b transition-colors", scrolled ? "border-white/10 bg-ink/90 backdrop-blur" : "border-transparent bg-ink")}>
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-4 px-4 sm:h-16 sm:px-6">
        <button className="label -ml-1 p-1 text-fog lg:hidden" onClick={() => setMenu((m) => !m)} aria-expanded={menu} aria-label="Menu">
          {menu ? "Close" : "Menu"}
        </button>
        <Link href="/" className="shrink-0" aria-label="UNWELCOME home"><Logo className="text-2xl sm:text-[28px]" /></Link>
        <nav className="ml-6 hidden items-center gap-6 lg:flex" aria-label="Main">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className={cn("label transition hover:text-bone", pathname.startsWith(n.href) ? "text-bone" : "text-ash")}>{n.label}</Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-3">
          <button className="label px-2 py-1 text-fog hover:text-bone" onClick={() => setSearch((s) => !s)} aria-expanded={search}>Search</button>
          <Link href="/account" className="label hidden px-2 py-1 text-fog hover:text-bone sm:inline">Account</Link>
          <button onClick={() => setOpen(true)} className="label flex items-center gap-2 bg-bone px-3 py-2 text-ink hover:bg-white" aria-label={`Cart, ${count} items`}>
            Cart <span className="min-w-4 text-center">{ready ? count : 0}</span>
          </button>
        </div>
      </div>
      {search && (
        <form onSubmit={submit} className="border-t border-white/10 bg-ink px-4 py-3 sm:px-6">
          <div className="mx-auto flex max-w-[1440px] gap-2">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for something you shouldn't wear to work…"
              className="flex-1 border-b border-white/20 bg-transparent py-2 font-display text-2xl uppercase tracking-wide text-bone placeholder:text-smoke focus:border-bone focus:outline-none" aria-label="Search products" />
            <button className="label px-3 text-bone">Go →</button>
          </div>
        </form>
      )}
      {menu && (
        <div className="max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-t border-white/10 bg-ink px-4 pb-8 pt-4 lg:hidden">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="display block border-b border-white/10 py-3 text-4xl">{n.label}</Link>
          ))}
          <Link href="/account" className="display block border-b border-white/10 py-3 text-4xl">Account</Link>
          {collections.length > 0 && (
            <div className="mt-6">
              <div className="label mb-3 text-ash">Collections</div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                {collections.map((c) => <Link key={c.slug} href={`/collections/${c.slug}`} className="text-sm text-fog hover:text-bone">{c.title}</Link>)}
              </div>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
