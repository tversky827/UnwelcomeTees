import type { Metadata } from "next";
import Link from "next/link";
import { getStoreSettings } from "@/lib/catalog";
import { Container, PageTitle } from "@/components/store/Section";

export const revalidate = 300;
export const metadata: Metadata = { title: "Contact", description: "Get in touch with UNWELCOME about orders, collabs, or complaints.", alternates: { canonical: "/contact" } };

export default async function ContactPage() {
  const s = await getStoreSettings();
  const email = s.support_email ?? "support@unwelcome.shop";
  return (
    <Container>
      <PageTitle eyebrow="We'll answer. Eventually." title="Contact" />
      <div className="mt-12 grid gap-10 md:grid-cols-3">
        <div>
          <div className="label mb-2 text-ash">Orders & support</div>
          <a href={`mailto:${email}`} className="display text-3xl hover:text-signal">{email}</a>
          <p className="mt-3 text-sm text-ash">Include your order number (e.g. #1042). We reply within 1–2 business days.</p>
        </div>
        <div>
          <div className="label mb-2 text-ash">Order status</div>
          <p className="text-fog">Signed in? Track everything in <Link href="/account" className="underline underline-offset-4">your account</Link>. Tracking links are also emailed the moment your order ships.</p>
        </div>
        <div>
          <div className="label mb-2 text-ash">Misprint or damage?</div>
          <p className="text-fog">Email a photo within 30 days of delivery and we&apos;ll reprint or refund. See our <Link href="/policies/returns" className="underline underline-offset-4">returns policy</Link>.</p>
        </div>
      </div>
    </Container>
  );
}
