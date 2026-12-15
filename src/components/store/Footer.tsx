import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { Newsletter } from "./Newsletter";
import type { StoreSettings } from "@/lib/types";

export function Footer({ settings, hasCollections = true }: { settings: StoreSettings; hasCollections?: boolean }) {
  const socials = [
    { label: "Instagram", href: settings.instagram_url },
    { label: "TikTok", href: settings.tiktok_url },
    { label: "X", href: settings.x_url },
    { label: "Reddit", href: settings.reddit_url },
  ].filter((s) => s.href) as { label: string; href: string }[];
  return (
    <footer className="mt-24 border-t border-white/10 bg-ink">
      <div className="mx-auto grid max-w-[1440px] gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <Logo className="text-5xl sm:text-6xl" />
          <p className="mt-4 max-w-sm text-sm text-ash">Not for everyone. Thankfully. Edgy, sarcastic apparel printed on demand — made when you order it, not before.</p>
          <div className="mt-8 max-w-md">
            <div className="label mb-2 text-fog">Get warned first</div>
            <Newsletter compact source="footer" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
          <FooterCol title="Shop" links={[["Shop all", "/shop"], ["New arrivals", "/new-arrivals"], ["Best sellers", "/best-sellers"], ...(hasCollections ? [["Collections", "/collections"] as [string, string]] : []), ["Limited drops", "/drops"]]} />
          <FooterCol title="Help" links={[["Shipping", "/policies/shipping"], ["Returns", "/policies/returns"], ["Privacy", "/policies/privacy"], ["Terms", "/policies/terms"], ["Contact", "/contact"]]} />
          <div>
            <div className="label mb-4 text-ash">Follow</div>
            <ul className="space-y-2 text-sm">
              {socials.length ? socials.map((s) => (
                <li key={s.label}><a href={s.href} target="_blank" rel="noopener noreferrer" className="text-fog hover:text-bone">{s.label} ↗</a></li>
              )) : <li className="text-ash">Socials coming soon.</li>}
              <li><Link href="/about" className="text-fog hover:text-bone">About</Link></li>
              {settings.support_email && <li><a href={`mailto:${settings.support_email}`} className="text-fog hover:text-bone">{settings.support_email}</a></li>}
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="label mx-auto flex max-w-[1440px] flex-col gap-2 px-4 py-5 text-ash sm:flex-row sm:justify-between sm:px-6">
          <span>© {new Date().getFullYear()} UNWELCOME. Making people uncomfortable since 2026.</span>
          <span>Consider yourself warned.</span>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <div className="label mb-4 text-ash">{title}</div>
      <ul className="space-y-2 text-sm">
        {links.map(([l, h]) => <li key={h}><Link href={h} className="text-fog hover:text-bone">{l}</Link></li>)}
      </ul>
    </div>
  );
}
