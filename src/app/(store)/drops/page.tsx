import { isFuture } from "@/components/store/time";
import type { Metadata } from "next";
import Link from "next/link";
import { listLimitedDrops, listProducts } from "@/lib/catalog";
import { ProductGrid } from "@/components/store/ProductCard";
import { Container, PageTitle, SectionHeading } from "@/components/store/Section";
import { Countdown } from "@/components/store/Countdown";

export const revalidate = 300;
export const metadata: Metadata = { title: "Limited Drops", description: "Limited-run UNWELCOME designs. When they're gone, they're gone.", alternates: { canonical: "/drops" } };

export default async function DropsPage() {
  const [drops, limited] = await Promise.all([listLimitedDrops(), listProducts({ limited: true, limit: 48 })]);
  return (
    <Container>
      <PageTitle eyebrow="Here today, gone tomorrow" title="Limited drops">Short runs of our worst ideas. Miss it and you&apos;ll have to live with that.</PageTitle>
      {drops.length > 0 && (
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {drops.map((d) => (
            <Link key={d.id} href={`/collections/${d.slug}`} className="group border border-white/10 bg-charcoal p-6 hover:border-bone/50">
              <div className="flex items-center justify-between">
                <span className="label text-signal">Drop</span>
                {d.drop_starts_at && isFuture(d.drop_starts_at)
                  ? <Countdown to={d.drop_starts_at} label="Starts in" />
                  : d.drop_ends_at ? <Countdown to={d.drop_ends_at} /> : null}
              </div>
              <h2 className="display mt-4 text-5xl group-hover:underline">{d.title}</h2>
              {d.tagline && <p className="mt-2 text-fog">{d.tagline}</p>}
            </Link>
          ))}
        </div>
      )}
      <div className="mt-16">
        <SectionHeading title="Limited pieces" />
        <ProductGrid products={limited.products} empty={<p className="display text-3xl text-fog">No live drops. Join the newsletter so you don&apos;t miss the next one.</p>} />
      </div>
    </Container>
  );
}
