import Link from "next/link";
import { getBestSellers, getStoreSettings, listCollections, listLimitedDrops, listProducts } from "@/lib/catalog";
import { ProductGrid } from "@/components/store/ProductCard";
import { CollectionTile } from "@/components/store/CollectionTile";
import { Container, Marquee, SectionHeading } from "@/components/store/Section";
import { Newsletter } from "@/components/store/Newsletter";
import { Countdown } from "@/components/store/Countdown";
import { ButtonLink } from "@/components/ui/Button";

export const revalidate = 300;

export default async function HomePage() {
  const [newArrivals, bestSellers, collections, featured, drops, limited, settings] = await Promise.all([
    listProducts({ sort: "new", limit: 8 }),
    getBestSellers(8),
    listCollections(),
    listProducts({ featured: true, limit: 4 }),
    listLimitedDrops(),
    listProducts({ limited: true, limit: 4 }),
    getStoreSettings(),
  ]);
  const featuredCollections = collections.filter((c) => c.is_featured);
  const shownCollections = (featuredCollections.length >= 4 ? featuredCollections : collections).slice(0, 8);
  const drop = drops[0];
  const socials = [
    { label: "Instagram", href: settings.instagram_url },
    { label: "TikTok", href: settings.tiktok_url },
    { label: "X", href: settings.x_url },
    { label: "Reddit", href: settings.reddit_url },
  ].filter((s) => s.href) as { label: string; href: string }[];

  return (
    <>
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-white/10 grain">
        <Container className="relative flex min-h-[78dvh] flex-col justify-end pb-10 pt-16 sm:pb-14">
          <div className="label mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-ash">
            <span>Est. 2026</span><span>Printed on demand</span><span>Zero apologies</span>
          </div>
          <h1 className="display distressed select-none text-[17vw] leading-[0.8] 2xl:text-[15rem]" aria-label="UNWELCOME">
            <span className="redact">UN</span>WELCOME
          </h1>
          <div className="mt-8 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <p className="max-w-md text-lg text-fog sm:text-xl">
              Not for everyone. <span className="text-bone">Thankfully.</span>
              <br /><span className="text-sm text-ash">Sarcastic, abrasive, mildly inappropriate apparel for people who stopped apologizing.</span>
            </p>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href="/new-arrivals" size="lg">Shop new arrivals</ButtonLink>
              {collections.length > 0 ? (
                <ButtonLink href="/collections" size="lg" variant="secondary">Find your people</ButtonLink>
              ) : (
                <ButtonLink href="/shop" size="lg" variant="secondary">Shop everything</ButtonLink>
              )}
            </div>
          </div>
        </Container>
      </section>

      <Marquee items={["You weren't supposed to like us", "Consider yourself warned", "Wear something inappropriate", "Making people uncomfortable since 2026", "Not for everyone. Thankfully."]} />

      <Container className="mt-20 space-y-24 sm:mt-28 sm:space-y-32">
        <section>
          <SectionHeading eyebrow="Fresh offense" title="New arrivals" href="/new-arrivals" />
          <ProductGrid products={newArrivals.products} />
        </section>

        {shownCollections.length > 0 && (
          <section>
            <SectionHeading eyebrow="Pick your niche" title="Shop by collection" href="/collections" linkLabel="All collections" />
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {shownCollections.map((c, i) => <CollectionTile key={c.id} collection={c} index={i} />)}
            </div>
          </section>
        )}

        <section>
          <SectionHeading eyebrow="Crowd favorites" title="Best sellers" href="/best-sellers" />
          <ProductGrid products={bestSellers} />
        </section>

        {(drop || limited.products.length > 0) && (
          <section className="relative border border-white/10 bg-charcoal p-5 sm:p-10 grain">
            <div className="relative mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="label mb-2 text-signal">Limited drop</div>
                <h2 className="display text-5xl sm:text-7xl">{drop?.title ?? "Gone soon"}</h2>
                <p className="mt-3 max-w-lg text-fog">{drop?.tagline ?? "Limited runs. When they're gone, they're gone. Like your patience."}</p>
              </div>
              <div className="flex flex-col items-start gap-3 sm:items-end">
                {drop?.drop_ends_at && <Countdown to={drop.drop_ends_at} />}
                <ButtonLink href={drop ? `/collections/${drop.slug}` : "/drops"} variant="signal">Shop the drop</ButtonLink>
              </div>
            </div>
            <ProductGrid products={limited.products} />
          </section>
        )}

        {featured.products.length > 0 && (
          <section>
            <SectionHeading eyebrow="Staff picks (we have no staff)" title="Featured designs" href="/shop?sort=featured" />
            <ProductGrid products={featured.products} />
          </section>
        )}

        <section className="grid gap-10 border-t border-white/10 pt-16 lg:grid-cols-2">
          <div>
            <h2 className="display text-5xl sm:text-7xl">Get warned <span className="text-signal">first.</span></h2>
            <p className="mt-4 max-w-md text-fog">New drops, limited runs, and the occasional discount code. No spam. We&apos;re too lazy for that.</p>
          </div>
          <div className="flex flex-col justify-end gap-8">
            <Newsletter source="home" />
            {socials.length > 0 && (
              <div className="flex flex-wrap gap-6">
                {socials.map((s) => (
                  <a key={s.label} href={s.href} target="_blank" rel="noopener noreferrer" className="display text-3xl text-fog hover:text-bone">{s.label} ↗</a>
                ))}
              </div>
            )}
            <Link href="/about" className="label text-ash hover:text-bone">Who are these people? →</Link>
          </div>
        </section>
      </Container>
    </>
  );
}
