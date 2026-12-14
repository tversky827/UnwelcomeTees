import Link from "next/link";
import { cn } from "@/lib/cn";

export function Container({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mx-auto max-w-[1440px] px-4 sm:px-6", className)}>{children}</div>;
}

export function SectionHeading({ eyebrow, title, href, linkLabel = "View all" }: { eyebrow?: string; title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-8 flex items-end justify-between gap-4 border-b border-white/10 pb-4">
      <div>
        {eyebrow && <div className="label mb-2 text-signal">{eyebrow}</div>}
        <h2 className="display text-4xl sm:text-6xl">{title}</h2>
      </div>
      {href && <Link href={href} className="label shrink-0 text-fog hover:text-bone">{linkLabel} →</Link>}
    </div>
  );
}

export function PageTitle({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="border-b border-white/10 pb-8 pt-10 sm:pt-16">
      {eyebrow && <div className="label mb-3 text-signal">{eyebrow}</div>}
      <h1 className="display distressed text-6xl sm:text-8xl lg:text-9xl">{title}</h1>
      {children && <div className="mt-4 max-w-2xl text-fog">{children}</div>}
    </div>
  );
}

export function Marquee({ items, className }: { items: string[]; className?: string }) {
  const row = [...items, ...items];
  return (
    <div className={cn("overflow-hidden border-y border-white/10 py-3", className)} aria-hidden>
      <div className="flex w-max animate-marquee gap-10 whitespace-nowrap">
        {row.map((t, i) => (
          <span key={i} className="display flex items-center gap-10 text-2xl sm:text-3xl">
            {t}<span className="text-signal">✕</span>
          </span>
        ))}
      </div>
    </div>
  );
}
