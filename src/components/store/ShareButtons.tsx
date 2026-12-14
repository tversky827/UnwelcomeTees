"use client";
import { track } from "@/lib/analytics/client";
import { toast } from "@/components/ui/Toast";

export function ShareButtons({ url, title, image, productId }: { url: string; title: string; image?: string | null; productId: string }) {
  const text = `${title} — Not for everyone. Thankfully.`;
  const u = encodeURIComponent(url);
  const links = [
    { label: "X", href: `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${u}` },
    { label: "Reddit", href: `https://www.reddit.com/submit?url=${u}&title=${encodeURIComponent(title)}` },
    { label: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { label: "Pinterest", href: `https://pinterest.com/pin/create/button/?url=${u}&description=${encodeURIComponent(text)}${image ? `&media=${encodeURIComponent(image)}` : ""}` },
  ];
  const share = (method: string) => track("share", { productId, method });
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast("Link copied. Go cause trouble."); share("copy"); } catch { toast.error("Couldn't copy."); }
  };
  const native = async () => {
    if (navigator.share) {
      try { await navigator.share({ title, text, url }); share("native"); } catch {}
    } else copy();
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="label text-ash">Share</span>
      <button onClick={native} className="label text-fog hover:text-bone sm:hidden">Share…</button>
      <button onClick={copy} className="label text-fog hover:text-bone">Copy link</button>
      {links.map((l) => (
        <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" onClick={() => share(l.label.toLowerCase())} className="label text-fog hover:text-bone">{l.label}</a>
      ))}
    </div>
  );
}
