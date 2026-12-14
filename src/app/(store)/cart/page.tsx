import type { Metadata } from "next";
import { Suspense } from "react";
import { getStoreSettings } from "@/lib/catalog";
import { CartView } from "@/components/store/CartView";
import { Container, PageTitle } from "@/components/store/Section";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };
export const revalidate = 300;

export default async function CartPage() {
  const s = await getStoreSettings();
  return (
    <Container>
      <PageTitle title="Your cart" />
      <Suspense fallback={<div className="py-24" />}>
        <CartView settings={{ shipping_mode: s.shipping_mode, free_shipping_threshold_cents: s.free_shipping_threshold_cents, flat_shipping_cents: s.flat_shipping_cents }} />
      </Suspense>
    </Container>
  );
}
