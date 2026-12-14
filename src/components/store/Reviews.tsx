"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { api } from "@/lib/fetcher";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import { cn } from "@/lib/cn";
import type { Review } from "@/lib/types";

export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex tracking-[0.1em]", className)} aria-label={`${value.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className={i <= Math.round(value) ? "text-bone" : "text-smoke"}>★</span>)}
    </span>
  );
}

export function Reviews({ productId, slug, reviews, average, count }: { productId: string; slug: string; reviews: Review[]; average: number; count: number }) {
  return (
    <section id="reviews" className="border-t border-white/10 pt-12">
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h2 className="display text-5xl">Reviews</h2>
        {count > 0 && <div className="flex items-center gap-3"><Stars value={average} className="text-xl" /><span className="text-sm text-ash">{average.toFixed(1)} · {count} review{count === 1 ? "" : "s"}</span></div>}
      </div>
      <div className="grid gap-12 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {reviews.length === 0 ? (
            <p className="text-ash">No reviews yet. Be the first to publicly admit you bought this.</p>
          ) : (
            <ul className="divide-y divide-white/10">
              {reviews.map((r) => (
                <li key={r.id} className="py-6">
                  <div className="flex items-center justify-between gap-3">
                    <Stars value={r.rating} />
                    <span className="text-xs text-ash">{new Date(r.created_at).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>
                  </div>
                  {r.title && <h3 className="mt-2 font-semibold">{r.title}</h3>}
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-fog">{r.body}</p>
                  <div className="mt-2 text-xs text-ash">— {r.author_name}{r.verified_purchase && <span className="ml-2 text-ok">Verified buyer</span>}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="lg:col-span-5"><ReviewForm productId={productId} slug={slug} /></div>
      </div>
    </section>
  );
}

function ReviewForm({ productId, slug }: { productId: string; slug: string }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(() => (process.env.NEXT_PUBLIC_SUPABASE_URL ? null : false));
  const [rating, setRating] = useState(5);
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return;
    createClient().auth.getUser().then(({ data }) => setSignedIn(Boolean(data.user))).catch(() => setSignedIn(false));
  }, []);

  if (signedIn === null) return null;
  if (!signedIn) {
    return (
      <div className="border border-white/10 p-6">
        <p className="display text-2xl">Got opinions?</p>
        <p className="mt-2 text-sm text-ash">Sign in to leave a review. Verified buyers get a badge and our undying respect.</p>
        <Link href={`/login?next=${encodeURIComponent(`/products/${slug}#reviews`)}`} className="label mt-4 inline-block text-bone underline underline-offset-4">Sign in →</Link>
      </div>
    );
  }
  if (state === "done") return <div className="border border-white/10 p-6"><p className="display text-2xl">Thanks.</p><p className="mt-2 text-sm text-ash">Your review is in moderation. We read every one, including the mean ones.</p></div>;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState("loading");
    setError(null);
    try {
      await api("/api/reviews", { method: "POST", json: { productId, rating, title: String(f.get("title") || "") || undefined, body: String(f.get("body") || ""), authorName: String(f.get("name") || "") } });
      setState("done");
    } catch (err) {
      setError((err as Error).message);
      setState("idle");
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4 border border-white/10 p-6">
      <p className="display text-2xl">Write a review</p>
      <div>
        <Label>Rating</Label>
        <div className="flex gap-1 text-2xl">
          {[1, 2, 3, 4, 5].map((i) => (
            <button type="button" key={i} onClick={() => setRating(i)} aria-label={`${i} stars`} className={i <= rating ? "text-bone" : "text-smoke"}>★</button>
          ))}
        </div>
      </div>
      <div><Label htmlFor="rv-name">Display name</Label><Input id="rv-name" name="name" required maxLength={60} /></div>
      <div><Label htmlFor="rv-title">Headline</Label><Input id="rv-title" name="title" maxLength={120} /></div>
      <div><Label htmlFor="rv-body">Review</Label><Textarea id="rv-body" name="body" required minLength={10} maxLength={4000} /></div>
      {error && <p className="text-sm text-bad">{error}</p>}
      <Button type="submit" loading={state === "loading"}>Submit review</Button>
    </form>
  );
}
