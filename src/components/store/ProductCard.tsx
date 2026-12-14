import Image from "next/image";
import Link from "next/link";
import type { ProductCard as Card } from "@/lib/catalog";
import { Price } from "@/components/ui/Price";

export function ProductCard({ product, priority = false }: { product: Card; priority?: boolean }) {
  return (
    <Link href={`/products/${product.slug}`} className="group block">
      <div className="relative aspect-[4/5] overflow-hidden bg-graphite">
        {product.image ? (
          <>
            <Image src={product.image} alt={product.title} fill priority={priority}
              sizes="(min-width:1280px) 25vw, (min-width:768px) 33vw, 50vw"
              className="object-cover transition duration-500 group-hover:scale-[1.03]" />
            {product.hoverImage && (
              <Image src={product.hoverImage} alt="" fill sizes="(min-width:1280px) 25vw, (min-width:768px) 33vw, 50vw"
                className="object-cover opacity-0 transition duration-500 group-hover:opacity-100" />
            )}
          </>
        ) : (
          <div className="display flex h-full items-center justify-center text-3xl text-smoke">No image</div>
        )}
        {product.is_limited && <span className="label absolute left-2 top-2 bg-signal px-1.5 py-0.5 !text-[10px] text-ink">Limited</span>}
        {product.compare_at_price_cents && product.compare_at_price_cents > product.price_cents && (
          <span className="label absolute right-2 top-2 bg-bone px-1.5 py-0.5 !text-[10px] text-ink">Sale</span>
        )}
      </div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <h3 className="text-sm font-semibold leading-snug group-hover:underline group-hover:underline-offset-4">{product.title}</h3>
        <Price cents={product.price_cents} compareAt={product.compare_at_price_cents} className="shrink-0 text-sm tabular-nums" />
      </div>
      {product.colors.length > 1 && (
        <div className="mt-2 flex items-center gap-1">
          {product.colors.slice(0, 6).map((c) => (
            <span key={c.name} title={c.name} className="h-2.5 w-2.5 rounded-full border border-white/25" style={{ background: c.hex ?? "#555" }} />
          ))}
          {product.colors.length > 6 && <span className="text-[10px] text-ash">+{product.colors.length - 6}</span>}
        </div>
      )}
    </Link>
  );
}

export function ProductGrid({ products, empty }: { products: Card[]; empty?: React.ReactNode }) {
  if (!products.length) {
    return (
      <div className="border border-dashed border-white/15 px-6 py-20 text-center">
        {empty ?? (
          <>
            <p className="display text-3xl text-fog">Nothing here. Yet.</p>
            <p className="mt-2 text-sm text-ash">We&apos;re cooking up something deeply inappropriate. Check back soon.</p>
          </>
        )}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-10 sm:gap-x-5 md:grid-cols-3 xl:grid-cols-4">
      {products.map((p, i) => <ProductCard key={p.id} product={p} priority={i < 4} />)}
    </div>
  );
}
