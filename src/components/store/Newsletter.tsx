"use client";
import { useState } from "react";
import { api } from "@/lib/fetcher";
import { track } from "@/lib/analytics/client";
import { cn } from "@/lib/cn";

export function Newsletter({ source = "footer", compact = false }: { source?: string; compact?: boolean }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("loading");
    try {
      await api("/api/newsletter", { method: "POST", json: { email, source } });
      track("newsletter_signup");
      setState("done");
      setMsg("You're in. We'll be in touch. Unfortunately for you.");
    } catch (err) {
      setState("error");
      setMsg((err as Error).message || "That didn't work.");
    }
  };
  if (state === "done") return <p className={cn("text-bone", compact ? "text-sm" : "display text-3xl")}>{msg}</p>;
  return (
    <form onSubmit={submit} className="w-full">
      <div className="flex border-b border-bone/40 focus-within:border-bone">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="your@email.com" aria-label="Email address"
          className={cn("min-w-0 flex-1 bg-transparent py-3 text-bone placeholder:text-ash focus:outline-none", compact ? "text-sm" : "text-lg")} />
        <button disabled={state === "loading"} className="label px-2 text-bone hover:text-signal disabled:opacity-40">{state === "loading" ? "…" : "Subscribe →"}</button>
      </div>
      {state === "error" && <p className="mt-2 text-xs text-bad">{msg}</p>}
    </form>
  );
}
