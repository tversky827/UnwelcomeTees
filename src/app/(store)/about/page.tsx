import type { Metadata } from "next";
import { Container, Marquee } from "@/components/store/Section";
import { ButtonLink } from "@/components/ui/Button";

export const metadata: Metadata = { title: "About", description: "UNWELCOME is an independent apparel brand for people who say the quiet part out loud.", alternates: { canonical: "/about" } };

export default function AboutPage() {
  return (
    <>
      <Container className="pb-16 pt-12 sm:pt-20">
        <div className="label mb-4 text-signal">About us (unfortunately)</div>
        <h1 className="display distressed max-w-5xl text-6xl sm:text-8xl lg:text-[9rem]">You weren&apos;t supposed to like us.</h1>
        <div className="mt-14 grid gap-12 lg:grid-cols-12">
          <div className="space-y-6 text-lg leading-relaxed text-fog lg:col-span-7">
            <p><span className="text-bone">UNWELCOME</span> started the way most bad ideas do: someone said something out loud in a meeting that everyone else was only thinking. The room went quiet. Then somebody laughed. That laugh is the whole business model.</p>
            <p>We make apparel for the people who process life through jokes they can&apos;t tell at work. The corporate survivors. The gym degenerates. The dads who&apos;ve fully surrendered to the thermostat. The finance gamblers, the introverts, the founders running on delusion and cold brew.</p>
            <p>Everything is printed on demand — made when you order it, not before. No warehouses full of unsold regret. Less waste, more attitude.</p>
            <p>We punch up, sideways and at ourselves. Never down. If a shirt makes you uncomfortable, it probably wasn&apos;t for you. That&apos;s fine. <span className="text-bone">Not for everyone. Thankfully.</span></p>
          </div>
          <div className="space-y-4 lg:col-span-5">
            {[
              ["01", "Made to order", "Every piece is printed after you buy it. Nothing sits on a shelf."],
              ["02", "Equal-opportunity satire", "No team, no side. Everyone gets roasted eventually."],
              ["03", "Quality blanks", "Soft, durable garments from established apparel brands."],
              ["04", "Zero apologies", "We will not be releasing a statement."],
            ].map(([n, t, d]) => (
              <div key={n} className="border-t border-white/10 pt-4">
                <div className="label text-ash">{n}</div>
                <div className="display mt-1 text-3xl">{t}</div>
                <p className="mt-1 text-sm text-ash">{d}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-16"><ButtonLink href="/shop" size="lg">See what we mean</ButtonLink></div>
      </Container>
      <Marquee items={["Irreverent", "Sarcastic", "Abrasive", "Self-aware", "Slightly inappropriate"]} />
    </>
  );
}
