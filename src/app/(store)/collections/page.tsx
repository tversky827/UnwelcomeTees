import type { Metadata } from "next";
import { listCollections } from "@/lib/catalog";
import { CollectionTile } from "@/components/store/CollectionTile";
import { Container, PageTitle } from "@/components/store/Section";

export const revalidate = 300;
export const metadata: Metadata = { title: "Collections", description: "Find your people. UNWELCOME collections for every niche of disgruntled human.", alternates: { canonical: "/collections" } };

export default async function CollectionsPage() {
  const collections = await listCollections();
  return (
    <Container>
      <PageTitle eyebrow={`${collections.length} niches`} title="Collections">Pick your people. Or your grievance. Same thing.</PageTitle>
      {collections.length ? (
        <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {collections.map((c, i) => <CollectionTile key={c.id} collection={c} index={i} />)}
        </div>
      ) : (
        <p className="mt-10 text-ash">No collections published yet.</p>
      )}
    </Container>
  );
}
