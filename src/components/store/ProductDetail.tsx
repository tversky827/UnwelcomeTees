"use client";
import Image from "next/image";
import { useMemo, useState } from "react";
import { useCart } from "@/components/cart/CartProvider";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/cn";
import type { ProductImage, ProductVariant, SizeChartRow } from "@/lib/types";

const SIZE_ORDER = ["XS", "S", "M", "L", "XL", "2XL", "XXL", "3XL", "4XL", "5XL", "OS", "One size"];
const sizeRank = (s: string) => { const i = SIZE_ORDER.indexOf(s); return i === -1 ? 99 : i; };

export interface ProductDetailProps {
  product: { id: string; slug: string; title: string; compare_at_price_cents: number | null; product_type: string };
  variants: ProductVariant[];
  images: ProductImage[];
  sizeChart: SizeChartRow[] | null;
  children?: React.ReactNode; // info slot rendered under the buy box (shipping, share...)
}

export function ProductDetail({ product, variants, images, sizeChart, children }: ProductDetailProps) {
  const cart = useCart();
  const colors = useMemo(() => {
    const m = new Map<string, string | null>();
    for (const v of variants) if (v.color && !m.has(v.color)) m.set(v.color, v.color_hex);
    return [...m.entries()].map(([name, hex]) => ({ name, hex }));
  }, [variants]);
  const sizes = useMemo(() => [...new Set(variants.map((v) => v.size).filter(Boolean) as string[])].sort((a, b) => sizeRank(a) - sizeRank(b)), [variants]);

  const defaultColor = (() => {
    const def = images.find((i) => i.is_default)?.color;
    return def && colors.some((c) => c.name === def) ? def : colors[0]?.name ?? null;
  })();
  const [color, setColor] = useState<string | null>(defaultColor);
  const [size, setSize] = useState<string | null>(sizes.length === 1 ? sizes[0] : null);
  const [imgIdx, setImgIdx] = useState(0);
  const [chartOpen, setChartOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const colorImages = useMemo(() => {
    const variantIds = new Set(variants.filter((v) => !color || v.color === color).map((v) => Number(v.provider_variant_id)));
    const matched = images.filter((i) => i.color === color || i.provider_variant_ids?.some((id) => variantIds.has(Number(id))));
    return matched.length ? matched : images;
  }, [images, variants, color]);
  const current = colorImages[Math.min(imgIdx, colorImages.length - 1)];

  const variant = variants.find((v) => (colors.length ? v.color === color : true) && (sizes.length ? v.size === size : true));
  const displayPrice = variant?.price_cents ?? Math.min(...variants.filter((v) => !color || v.color === color).map((v) => v.price_cents));
  const isAvailable = (s: string) => variants.some((v) => v.size === s && (!color || v.color === color) && v.is_available);

  const add = () => {
    if (sizes.length && !size) return setError("Pick a size. We can't read minds. Yet.");
    if (!variant || !variant.is_available) return setError("That combo's unavailable.");
    setError(null);
    cart.add({
      variantId: variant.id,
      productId: product.id,
      slug: product.slug,
      title: product.title,
      variantTitle: [variant.color, variant.size].filter(Boolean).join(" / ") || variant.title,
      image: current?.src ?? images[0]?.src ?? null,
      priceCents: variant.price_cents,
    });
  };

  return (
    <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
      {/* Gallery */}
      <div className="lg:col-span-7">
        <div className="relative aspect-[4/5] overflow-hidden bg-graphite">
          {current ? (
            <Image key={current.src} src={current.src} alt={`${product.title}${color ? ` — ${color}` : ""}`} fill priority sizes="(min-width:1024px) 58vw, 100vw" className="object-cover animate-fade-up" />
          ) : <div className="display flex h-full items-center justify-center text-4xl text-smoke">No image</div>}
        </div>
        {colorImages.length > 1 && (
          <div className="scrollbar-none mt-3 flex gap-2 overflow-x-auto">
            {colorImages.map((img, i) => (
              <button key={img.id} onClick={() => setImgIdx(i)} aria-label={`Image ${i + 1}`}
                className={cn("relative aspect-square w-20 shrink-0 overflow-hidden border bg-graphite sm:w-24", i === imgIdx ? "border-bone" : "border-transparent opacity-70 hover:opacity-100")}>
                <Image src={img.src} alt="" fill sizes="96px" className="object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Buy box */}
      <div className="lg:col-span-5">
        <div className="lg:sticky lg:top-24">
          <h1 className="display text-5xl sm:text-6xl">{product.title}</h1>
          <div className="mt-3 flex items-baseline gap-3 text-xl tabular-nums">
            <span>{Number.isFinite(displayPrice) ? formatMoney(displayPrice) : ""}</span>
            {product.compare_at_price_cents && product.compare_at_price_cents > displayPrice && (
              <span className="text-base text-ash line-through">{formatMoney(product.compare_at_price_cents)}</span>
            )}
          </div>

          {colors.length > 0 && (
            <div className="mt-8">
              <div className="label mb-3 text-fog">Color — <span className="text-bone">{color}</span></div>
              <div className="flex flex-wrap gap-2">
                {colors.map((c) => (
                  <button key={c.name} title={c.name} aria-label={c.name} aria-pressed={c.name === color}
                    onClick={() => { setColor(c.name); setImgIdx(0); }}
                    className={cn("h-9 w-9 rounded-full border-2 p-0.5 transition", c.name === color ? "border-bone" : "border-transparent hover:border-white/40")}>
                    <span className="block h-full w-full rounded-full border border-white/20" style={{ background: c.hex ?? "#555" }} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {sizes.length > 0 && (
            <div className="mt-6">
              <div className="mb-3 flex items-center justify-between">
                <span className="label text-fog">Size{size ? <> — <span className="text-bone">{size}</span></> : ""}</span>
                {sizeChart && <button onClick={() => setChartOpen(true)} className="label text-ash underline underline-offset-4 hover:text-bone">Size chart</button>}
              </div>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {sizes.map((s) => {
                  const ok = isAvailable(s);
                  return (
                    <button key={s} disabled={!ok} onClick={() => { setSize(s); setError(null); }} aria-pressed={s === size}
                      className={cn("h-11 border text-sm font-semibold transition", s === size ? "border-bone bg-bone text-ink" : "border-white/20 hover:border-bone",
                        !ok && "cursor-not-allowed text-smoke line-through hover:border-white/20")}>
                      {s}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <Button size="lg" className="mt-8 w-full" onClick={add}>
            {variant && !variant.is_available ? "Sold out" : `Add to cart${variant ? ` — ${formatMoney(variant.price_cents)}` : ""}`}
          </Button>
          {error && <p className="mt-2 text-sm text-signal" role="alert">{error}</p>}
          {children}
        </div>
      </div>

      {sizeChart && (
        <Modal open={chartOpen} onClose={() => setChartOpen(false)} title="Size chart">
          <div className="p-5">
            <table className="w-full text-sm">
              <thead><tr>{Object.keys(sizeChart[0]).map((k) => <th key={k} className="label border-b border-white/10 py-2 text-left font-normal text-ash">{k === "size" ? "Size" : k}</th>)}</tr></thead>
              <tbody>
                {sizeChart.map((row) => (
                  <tr key={String(row.size)}>{Object.values(row).map((v, i) => <td key={i} className="border-b border-white/5 py-2 tabular-nums">{v}</td>)}</tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-xs text-ash">Garment measurements laid flat. Unisex fit — size down for a closer fit, up for the oversized “I don&apos;t care” look. Tolerance ±1&quot;.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
