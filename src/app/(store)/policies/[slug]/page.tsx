import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container, PageTitle } from "@/components/store/Section";
import { POLICIES } from "@/components/store/policies";

export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(POLICIES).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = POLICIES[slug];
  return p ? { title: p.title, alternates: { canonical: `/policies/${slug}` } } : {};
}

export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const policy = POLICIES[slug];
  if (!policy) notFound();
  return (
    <Container>
      <PageTitle eyebrow={`Updated ${policy.updated}`} title={policy.title} />
      <div className="mt-10 grid gap-10 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <ul className="space-y-2">
            {Object.entries(POLICIES).map(([s, p]) => (
              <li key={s}><Link href={`/policies/${s}`} className={s === slug ? "label text-bone" : "label text-ash hover:text-bone"}>{p.title}</Link></li>
            ))}
          </ul>
        </aside>
        <article className="prose-store max-w-3xl lg:col-span-9" dangerouslySetInnerHTML={{ __html: policy.body }} />
      </div>
    </Container>
  );
}
