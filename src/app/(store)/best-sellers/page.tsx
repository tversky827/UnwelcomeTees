import type { Metadata } from "next";
import { getBestSellers } from "@/lib/catalog";
import { ProductGrid } from "@/components/store/ProductCard";
import { Container, PageTitle } from "@/components/store/Section";

export const revalidate = 300;
export const metadata: Metadata = { title: "Best Sellers", description: "The UNWELCOME designs people actually had the nerve to buy.", alternates: { canonical: "/best-sellers" } };

export default async function BestSellersPage() {
  const products = await getBestSellers(24);
  return (
    <Container>
      <PageTitle eyebrow="Proven offenders" title="Best sellers">What everyone else had the nerve to wear. Peer pressure, but make it apparel.</PageTitle>
      <div className="mt-10"><ProductGrid products={products} /></div>
    </Container>
  );
}
