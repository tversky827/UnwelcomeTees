import type { Metadata } from "next";
import { searchProducts } from "@/lib/catalog";
import { ProductGrid } from "@/components/store/ProductCard";
import { Container, PageTitle } from "@/components/store/Section";

export const metadata: Metadata = { title: "Search", robots: { index: false, follow: true } };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const results = q ? await searchProducts(q, 48) : [];
  return (
    <Container>
      <PageTitle eyebrow={q ? `${results.length} results` : "Search"} title={q ? `“${q.slice(0, 40)}”` : "Search"} />
      <form action="/search" className="mt-8 flex max-w-2xl border-b border-white/20 focus-within:border-bone">
        <input name="q" defaultValue={q} placeholder="hoodie, gym, dad, finance…" aria-label="Search"
          className="flex-1 bg-transparent py-3 font-display text-2xl uppercase text-bone placeholder:text-smoke focus:outline-none" />
        <button className="label px-3 text-bone">Search →</button>
      </form>
      <div className="mt-10">
        {q ? (
          <ProductGrid products={results} empty={<><p className="display text-3xl text-fog">No matches.</p><p className="mt-2 text-sm text-ash">Even we haven&apos;t gone that far. Yet. Try another word.</p></>} />
        ) : <p className="text-ash">Type something. We won&apos;t judge. (We will.)</p>}
      </div>
    </Container>
  );
}
