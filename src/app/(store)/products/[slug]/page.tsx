import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProductBySlug, getProductReviews, getRelatedProducts, getStoreSettings, listProducts } from "@/lib/catalog";
import { ProductDetail } from "@/components/store/ProductDetail";
import { ShareButtons } from "@/components/store/ShareButtons";
import { Reviews } from "@/components/store/Reviews";
import { ProductGrid } from "@/components/store/ProductCard";
import { Container, SectionHeading } from "@/components/store/Section";
import { ProductView } from "@/components/store/TrackView";
import { defaultSizeChart } from "@/components/store/sizeCharts";
import { deliveryWindow, shippingMessage } from "@/components/store/shipping";
import { rateFor } from "@/lib/pricing";

export const revalidate = 300;

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

export async function generateStaticParams() {
  const { products } = await listProducts({ limit: 100, sort: "new" });
  return products.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProductBySlug(slug);
  if (!p) return { title: "Product not found" };
  const title = p.seo_title ?? `${p.title} | UNWELCOME`;
  const description = p.seo_description ?? p.description?.split("\n")[0]?.slice(0, 155) ?? undefined;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: { type: "website", title, description, url: `/products/${p.slug}` },
    twitter: { card: "summary_large_image", title, description },
    other: { "product:price:amount": (p.price_cents / 100).toFixed(2), "product:price:currency": "USD" },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();
  const [settings, reviews, related] = await Promise.all([getStoreSettings(), getProductReviews(product.id), getRelatedProducts(product, 4)]);

  const firstItem = rateFor(product.shipping_profile ?? {}, "US")?.first_item;
  const sizeChart = product.size_chart?.length ? product.size_chart : defaultSizeChart(product.product_type);
  const url = `${SITE}/products/${product.slug}`;
  const prices = product.product_variants.map((v) => v.price_cents);
  const inStock = product.product_variants.some((v) => v.is_available);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.description ?? undefined,
    image: product.product_images.slice(0, 6).map((i) => i.src),
    sku: product.id,
    brand: { "@type": "Brand", name: "UNWELCOME" },
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "USD",
      lowPrice: prices.length ? (Math.min(...prices) / 100).toFixed(2) : undefined,
      highPrice: prices.length ? (Math.max(...prices) / 100).toFixed(2) : undefined,
      offerCount: product.product_variants.length,
      availability: inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      url,
    },
    ...(reviews.count > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: reviews.average.toFixed(1), reviewCount: reviews.count } } : {}),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <ProductView productId={product.id} designId={product.design_id} name={product.title} valueCents={product.price_cents} />
      <Container className="pt-6">
        <nav className="label mb-6 flex flex-wrap gap-2 text-ash" aria-label="Breadcrumb">
          <Link href="/shop" className="hover:text-bone">Shop</Link><span>/</span>
          {product.collections[0] && <><Link href={`/collections/${product.collections[0].slug}`} className="hover:text-bone">{product.collections[0].title}</Link><span>/</span></>}
          <span className="text-fog">{product.title}</span>
        </nav>
        <ProductDetail
          product={{ id: product.id, slug: product.slug, title: product.title, compare_at_price_cents: product.compare_at_price_cents, product_type: product.product_type }}
          variants={product.product_variants}
          images={product.product_images}
          sizeChart={sizeChart}
        >
          <div className="mt-8 space-y-3 border-y border-white/10 py-5 text-sm">
            <div className="flex justify-between gap-4"><span className="label text-ash">Shipping</span><span className="text-right text-fog">{shippingMessage(settings, undefined, firstItem)}</span></div>
            <div className="flex justify-between gap-4"><span className="label text-ash">Arrives</span><span className="text-right text-fog">{deliveryWindow()} (US)</span></div>
            <div className="flex justify-between gap-4"><span className="label text-ash">Made</span><span className="text-right text-fog">Printed on demand, just for you</span></div>
            {reviews.count > 0 && <a href="#reviews" className="flex justify-between gap-4"><span className="label text-ash">Rated</span><span className="text-fog">★ {reviews.average.toFixed(1)} ({reviews.count})</span></a>}
          </div>
          {product.description && <div className="mt-6 whitespace-pre-line text-sm leading-relaxed text-fog">{product.description}</div>}
          {product.collections.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-2">
              {product.collections.map((c) => <Link key={c.id} href={`/collections/${c.slug}`} className="label border border-white/15 px-2 py-1 text-fog hover:border-bone">{c.title}</Link>)}
            </div>
          )}
          <div className="mt-6"><ShareButtons url={url} title={product.title} image={product.product_images[0]?.src} productId={product.id} /></div>
        </ProductDetail>

        <div className="mt-24 space-y-24">
          <Reviews productId={product.id} slug={product.slug} reviews={reviews.reviews} average={reviews.average} count={reviews.count} />
          {related.length > 0 && (
            <section>
              <SectionHeading eyebrow="You might also offend people in" title="Related" />
              <ProductGrid products={related} />
            </section>
          )}
        </div>
      </Container>
    </>
  );
}
