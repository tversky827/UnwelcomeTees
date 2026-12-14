import type { Metadata } from "next";
import { listProducts } from "@/lib/catalog";
import { ProductGrid } from "@/components/store/ProductCard";
import { Container, PageTitle } from "@/components/store/Section";
import { ShopControls } from "@/components/store/ShopControls";
import { PRODUCT_TYPES } from "@/lib/pricing";

export const revalidate = 300;
export const metadata: Metadata = { title: "New Arrivals", description: "The newest UNWELCOME designs. Fresh offense, printed on demand.", alternates: { canonical: "/new-arrivals" } };

export default async function NewArrivalsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const type = PRODUCT_TYPES.some((t) => t.value === sp.type) ? sp.type : undefined;
  const { products } = await listProducts({ sort: "new", type, limit: 48 });
  return (
    <Container>
      <PageTitle eyebrow="Just dropped" title="New arrivals">Fresh designs, still warm from the bad-idea oven.</PageTitle>
      <div className="mt-8">
        <ShopControls base="/new-arrivals" type={type} />
        <ProductGrid products={products} />
      </div>
    </Container>
  );
}
