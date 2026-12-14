import { PageHeader, Section, StatCard } from "@/components/admin/ui";
import { ProductShareList, type ShareProduct } from "@/components/admin/ops/ProductShareList";
import { DiscountManager } from "@/components/admin/ops/DiscountManager";
import { ReferralManager } from "@/components/admin/ops/ReferralManager";
import { createAdminClient } from "@/lib/supabase/admin";
import { daysAgoUtc, reportReferrals, tomorrowIso } from "@/lib/admin/reports";
import { siteUrl } from "@/lib/env";
import type { DiscountCode, ReferralCode } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Marketing" };

export default async function MarketingPage() {
  const db = createAdminClient();
  const [{ data: products }, { data: discounts }, { data: referrals }, refReport, subs, subs30] = await Promise.all([
    db.from("products")
      .select("id, slug, title, description, product_type, price_cents, tags, product_images(src, is_default, sort_order), product_collections(collections(title))")
      .eq("status", "active").order("published_at", { ascending: false }).limit(300),
    db.from("discount_codes").select("*").order("created_at", { ascending: false }),
    db.from("referral_codes").select("*").order("created_at", { ascending: false }),
    reportReferrals(daysAgoUtc(89), tomorrowIso()),
    db.from("newsletter_subscribers").select("id", { count: "exact", head: true }).is("unsubscribed_at", null),
    db.from("newsletter_subscribers").select("id", { count: "exact", head: true }).is("unsubscribed_at", null).gte("created_at", daysAgoUtc(30)),
  ]);

  type Raw = { id: string; slug: string; title: string; description: string | null; product_type: string; price_cents: number; tags: string[];
    product_images: { src: string; is_default: boolean; sort_order: number }[]; product_collections: { collections: { title: string } | null }[] };
  const shareProducts: ShareProduct[] = ((products ?? []) as unknown as Raw[]).map((p) => {
    const imgs = [...(p.product_images ?? [])].sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.sort_order - b.sort_order);
    return {
      id: p.id, slug: p.slug, title: p.title, description: p.description ?? "", productType: p.product_type, priceCents: p.price_cents,
      tags: p.tags ?? [], image: imgs[0]?.src ?? null,
      collections: (p.product_collections ?? []).map((c) => c.collections?.title).filter(Boolean) as string[],
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Marketing" description="Copy links, captions and descriptions in one click. Run discount codes and track referral partners." />

      <div className="rounded-sm border border-white/10 bg-white/[0.02] px-4 py-3 text-xs leading-relaxed text-ash">
        Automated posting is intentionally not built in. Platforms penalize bot-posted content and it reads as spam — post natively,
        use these tools to make it take seconds. Links include UTM tags so sales show up in Analytics → Traffic sources.
      </div>

      <Section title="Share products">
        <ProductShareList products={shareProducts} baseUrl={siteUrl()} referralCodes={((referrals ?? []) as ReferralCode[]).filter((r) => r.is_active).map((r) => r.code)} />
      </Section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Discount codes">
          <DiscountManager initial={(discounts ?? []) as DiscountCode[]} />
        </Section>
        <Section title="Referral partners">
          <ReferralManager initial={(referrals ?? []) as ReferralCode[]} baseUrl={siteUrl()} performance={refReport} />
        </Section>
      </div>

      <Section title="Newsletter" actions={<a href="/api/admin/newsletter" className="label text-ash hover:text-bone">Export CSV ↓</a>}>
        <div className="grid max-w-xl grid-cols-2 gap-3">
          <StatCard label="Active subscribers" value={(subs.count ?? 0).toLocaleString()} />
          <StatCard label="New (30 days)" value={(subs30.count ?? 0).toLocaleString()} />
        </div>
        <p className="mt-3 text-xs text-ash">Import the CSV into your email tool (Klaviyo, Mailchimp, Resend Audiences…). Signups come from the homepage and footer forms.</p>
      </Section>
    </div>
  );
}
