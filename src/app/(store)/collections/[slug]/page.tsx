import { isFuture } from "@/components/store/time";
import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getCollectionBySlug, listCollections, listProducts, type SortKey } from "@/lib/catalog";
import { ProductGrid } from "@/components/store/ProductCard";
import { Container } from "@/components/store/Section";
import { ShopControls } from "@/components/store/ShopControls";
import { Countdown } from "@/components/store/Countdown";
import { CollectionView } from "@/components/store/TrackView";
import { PRODUCT_TYPES } from "@/lib/pricing";

export const revalidate = 300;

export async function generateStaticParams() {
  const collections = await listCollections();
  return collections.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = await getCollectionBySlug(slug);
  if (!c) return { title: "Collection not found" };
  const title = c.seo_title ?? `${c.title} Apparel`;
  const description = c.seo_description ?? c.description ?? c.tagline ?? undefined;
  return {
    title: { absolute: title.includes("UNWELCOME") ? title : `${title} | UNWELCOME` },
    description,
    alternates: { canonical: `/collections/${c.slug}` },
    openGraph: { title, description, images: c.cover_image_url ? [{ url: c.cover_image_url }] : undefined },
  };
}

const SORTS: SortKey[] = ["new", "price_asc", "price_desc", "featured"];

export default async function CollectionPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const collection = await getCollectionBySlug(slug);
  if (!collection) notFound();
  const type = PRODUCT_TYPES.some((t) => t.value === sp.type) ? sp.type : undefined;
  const sort = SORTS.includes(sp.sort as SortKey) ? (sp.sort as SortKey) : "featured";
  const { products, total } = await listProducts({ collectionId: collection.id, type, sort, limit: 96 });
  const accent = collection.accent_color ?? undefined;
  const upcoming = isFuture(collection.drop_starts_at);

  return (
    <>
      <CollectionView collectionId={collection.id} />
      <section className="relative overflow-hidden border-b border-white/10 grain">
        {collection.cover_image_url && (
          <Image src={collection.cover_image_url} alt="" fill priority sizes="100vw" className="object-cover opacity-40" />
        )}
        <Container className="relative flex min-h-[46dvh] flex-col justify-end py-12">
          <div className="label mb-3" style={{ color: accent ?? "var(--color-signal)" }}>
            Collection · {total} {total === 1 ? "item" : "items"}{collection.is_limited ? " · Limited" : ""}
          </div>
          <h1 className="display distressed text-6xl sm:text-8xl lg:text-[9rem]">{collection.title}</h1>
          {collection.tagline && <p className="mt-4 text-xl text-bone sm:text-2xl">{collection.tagline}</p>}
          {collection.description && <p className="mt-3 max-w-2xl text-fog">{collection.description}</p>}
          {collection.is_limited && collection.drop_ends_at && !upcoming && <div className="mt-4"><Countdown to={collection.drop_ends_at} /></div>}
          {upcoming && <div className="mt-4"><Countdown to={collection.drop_starts_at!} label="Drops in" /></div>}
        </Container>
      </section>
      <Container className="mt-8">
        <ShopControls base={`/collections/${collection.slug}`} type={type} sort={sp.sort} />
        <ProductGrid products={upcoming ? [] : products} empty={upcoming ? <p className="display text-3xl text-fog">Not yet. Patience.</p> : undefined} />
      </Container>
    </>
  );
}
