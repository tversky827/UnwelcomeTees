import type { Metadata } from "next";
import { listProducts, type SortKey } from "@/lib/catalog";
import { ProductGrid } from "@/components/store/ProductCard";
import { Container, PageTitle } from "@/components/store/Section";
import { Pagination, ShopControls } from "@/components/store/ShopControls";
import { PRODUCT_TYPES } from "@/lib/pricing";

export const revalidate = 300;
export const metadata: Metadata = {
  title: "Shop All",
  description: "Every tee, hoodie, hat and questionable decision in the UNWELCOME catalog.",
  alternates: { canonical: "/shop" },
};

const PER_PAGE = 24;
const SORTS: SortKey[] = ["new", "price_asc", "price_desc", "featured"];

export default async function ShopPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const type = PRODUCT_TYPES.some((t) => t.value === sp.type) ? sp.type : undefined;
  const sort = SORTS.includes(sp.sort as SortKey) ? (sp.sort as SortKey) : "new";
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const { products, total } = await listProducts({ type, sort, limit: PER_PAGE, offset: (page - 1) * PER_PAGE });
  return (
    <Container>
      <PageTitle eyebrow={`${total} items of questionable taste`} title="Shop all" />
      <div className="mt-8">
        <ShopControls base="/shop" type={type} sort={sp.sort} />
        <ProductGrid products={products} />
        <Pagination base="/shop" page={page} totalPages={Math.ceil(total / PER_PAGE)} params={{ type, sort: sp.sort }} />
      </div>
    </Container>
  );
}
