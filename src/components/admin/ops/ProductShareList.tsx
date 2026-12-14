"use client";
import Image from "next/image";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";
import { formatMoney } from "@/lib/money";
import { copyText } from "./copy";

export interface ShareProduct {
  id: string; slug: string; title: string; description: string; productType: string; priceCents: number;
  tags: string[]; image: string | null; collections: string[];
}

type Platform = "instagram" | "tiktok" | "reddit" | "x" | "none";
const UTM: Record<Exclude<Platform, "none">, { source: string; medium: string }> = {
  instagram: { source: "instagram", medium: "social" },
  tiktok: { source: "tiktok", medium: "social" },
  reddit: { source: "reddit", medium: "community" },
  x: { source: "x", medium: "social" },
};

interface Captions { instagram: string; tiktok: string; x: string; reddit: string }

export function ProductShareList({ products, baseUrl, referralCodes }: { products: ShareProduct[]; baseUrl: string; referralCodes: string[] }) {
  const [q, setQ] = useState("");
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [ref, setRef] = useState("");
  const [campaign, setCampaign] = useState("");
  const filtered = useMemo(() => {
    const t = q.toLowerCase().trim();
    return t ? products.filter((p) => `${p.title} ${p.collections.join(" ")} ${p.tags.join(" ")}`.toLowerCase().includes(t)) : products;
  }, [q, products]);

  const linkFor = (p: ShareProduct, plat: Platform = platform) => {
    const u = new URL(`/products/${p.slug}`, baseUrl);
    if (plat !== "none") {
      u.searchParams.set("utm_source", UTM[plat].source);
      u.searchParams.set("utm_medium", UTM[plat].medium);
      u.searchParams.set("utm_campaign", campaign.trim() || p.slug);
    }
    if (ref) u.searchParams.set("ref", ref);
    return u.toString();
  };

  if (!products.length) return <p className="py-6 text-center text-sm text-ash">No active products yet. Publish something first.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-full sm:w-64"><Input placeholder="Filter products…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter products" /></div>
        <Select className="w-auto" value={platform} onChange={(e) => setPlatform(e.target.value as Platform)} aria-label="Link platform preset">
          <option value="instagram">Instagram UTM</option>
          <option value="tiktok">TikTok UTM</option>
          <option value="reddit">Reddit UTM</option>
          <option value="x">X UTM</option>
          <option value="none">Plain link</option>
        </Select>
        <Select className="w-auto" value={ref} onChange={(e) => setRef(e.target.value)} aria-label="Referral code">
          <option value="">No referral code</option>
          {referralCodes.map((c) => <option key={c} value={c}>ref={c}</option>)}
        </Select>
        <div className="w-44"><Input placeholder="utm_campaign (optional)" value={campaign} onChange={(e) => setCampaign(e.target.value)} aria-label="Campaign" /></div>
      </div>
      <ul className="divide-y divide-white/5">
        {filtered.slice(0, 60).map((p) => <ShareRow key={p.id} product={p} link={linkFor(p)} linkFor={(pl) => linkFor(p, pl)} />)}
      </ul>
      {filtered.length > 60 && <p className="text-xs text-ash">Showing 60 of {filtered.length}. Narrow the filter.</p>}
    </div>
  );
}

function ShareRow({ product: p, link, linkFor }: { product: ShareProduct; link: string; linkFor: (p: Platform) => string }) {
  const [open, setOpen] = useState(false);
  const [captions, setCaptions] = useState<Captions | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    try {
      const res = await api<{ captions: Captions; source: string }>("/api/admin/copy", {
        method: "POST",
        json: { designTitle: p.title.replace(/\s+(Tee|Hoodie|Crewneck|Long Sleeve|Heavyweight Tee|Hat)$/i, ""), productType: p.productType, collections: p.collections, tags: p.tags, useAI: true },
      });
      setCaptions(res.captions);
      setSource(res.source);
      setOpen(true);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const xIntent = `https://twitter.com/intent/tweet?text=${encodeURIComponent(captions?.x ?? p.title)}&url=${encodeURIComponent(linkFor("x"))}`;
  const redditIntent = `https://www.reddit.com/submit?url=${encodeURIComponent(linkFor("reddit"))}&title=${encodeURIComponent(p.title)}`;
  const fbIntent = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(linkFor("none"))}`;

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-sm bg-graphite">
          {p.image && <Image src={p.image} alt="" fill sizes="56px" className="object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{p.title}</div>
          <div className="truncate text-xs text-ash">{formatMoney(p.priceCents)} · {p.collections.join(", ") || "no collection"}</div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" onClick={() => copyText(link, "Link copied")}>Copy link</Button>
          <Button size="sm" variant="secondary" onClick={() => copyText(p.description, "Description copied")}>Description</Button>
          <Button size="sm" variant="secondary" loading={busy} onClick={() => (captions ? setOpen((o) => !o) : generate())}>{captions ? (open ? "Hide captions" : "Captions") : "Captions"}</Button>
          <a href={xIntent} target="_blank" rel="noreferrer" className="label rounded-sm border border-white/15 px-2 py-2 text-fog hover:text-bone">X</a>
          <a href={redditIntent} target="_blank" rel="noreferrer" className="label rounded-sm border border-white/15 px-2 py-2 text-fog hover:text-bone">Reddit</a>
          <a href={fbIntent} target="_blank" rel="noreferrer" className="label rounded-sm border border-white/15 px-2 py-2 text-fog hover:text-bone">FB</a>
          {p.image && <a href={p.image} target="_blank" rel="noreferrer" download className="label rounded-sm border border-white/15 px-2 py-2 text-fog hover:text-bone">Mockup ↓</a>}
        </div>
      </div>
      {open && captions && (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {(Object.keys(captions) as (keyof Captions)[]).map((k) => (
            <div key={k} className="rounded-sm border border-white/10 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="label text-fog">{k}</span>
                <button className="label text-ash hover:text-bone" onClick={() => copyText(k === "reddit" ? captions[k] : `${captions[k]}\n\n${k === "instagram" || k === "tiktok" ? "" : linkFor(k)}`.trim(), `${k} caption copied`)}>Copy</button>
              </div>
              <Textarea readOnly value={captions[k]} className="min-h-20 text-xs" aria-label={`${k} caption`} />
            </div>
          ))}
          <div className="text-xs text-ash md:col-span-2">
            Source: {source === "ai" ? "AI (Claude)" : "brand template"}. <button className="underline" onClick={generate}>Regenerate</button>
          </div>
        </div>
      )}
    </li>
  );
}
