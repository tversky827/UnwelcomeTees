"use client";
import { useEffect, useState } from "react";

export function Countdown({ to, label = "Ends in" }: { to: string; label?: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);
  const target = new Date(to).getTime();
  if (now === null) return <span className="label text-ash">{label} —</span>;
  const diff = Math.max(0, target - now);
  if (diff === 0) return <span className="label text-ash">Ended</span>;
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  return (
    <span className="label tabular-nums text-bone">
      {label} {d > 0 && `${d}d `}{String(h).padStart(2, "0")}:{String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
    </span>
  );
}
