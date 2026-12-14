import Image from "next/image";
import Link from "next/link";
import type { Collection } from "@/lib/types";

export function CollectionTile({ collection, index }: { collection: Collection; index?: number }) {
  return (
    <Link href={`/collections/${collection.slug}`} className="group relative block aspect-[4/5] overflow-hidden border border-white/10 bg-charcoal grain">
      {collection.cover_image_url && (
        <Image src={collection.cover_image_url} alt="" fill sizes="(min-width:1024px) 25vw, 50vw" className="object-cover opacity-60 transition duration-500 group-hover:scale-105 group-hover:opacity-80" />
      )}
      <div className="absolute inset-0 flex flex-col justify-between p-4 sm:p-5">
        <span className="label text-ash">{index !== undefined ? String(index + 1).padStart(2, "0") : ""}</span>
        <div>
          <h3 className="display text-3xl leading-[0.9] sm:text-4xl" style={collection.accent_color ? { color: collection.accent_color } : undefined}>{collection.title}</h3>
          {collection.tagline && <p className="mt-2 text-xs text-fog sm:text-sm">{collection.tagline}</p>}
          <span className="label mt-3 inline-block text-bone opacity-0 transition group-hover:opacity-100">Enter →</span>
        </div>
      </div>
    </Link>
  );
}
