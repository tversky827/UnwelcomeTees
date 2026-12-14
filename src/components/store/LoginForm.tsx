"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import { cn } from "@/lib/cn";

type Mode = "magic" | "password" | "signup";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const rawNext = params.get("next") ?? "/account";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/account";
  const [mode, setMode] = useState<Mode>("magic");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(
    params.get("error") ? { tone: "bad", text: "That sign-in link expired or was invalid. Try again." } : null,
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return setMsg({ tone: "bad", text: "Authentication isn't configured yet." });
    setLoading(true);
    setMsg(null);
    const supabase = createClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    try {
      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        setMsg({ tone: "ok", text: "Check your inbox for a sign-in link. (Spam folder too. We get it.)" });
      } else if (mode === "password") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        if (data.session) { router.replace(next); router.refresh(); }
        else setMsg({ tone: "ok", text: "Account created. Confirm your email to finish signing in." });
      }
    } catch (err) {
      setMsg({ tone: "bad", text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-8">
      <div className="mb-6 flex gap-4 border-b border-white/10">
        {([["magic", "Email link"], ["password", "Password"], ["signup", "Create account"]] as [Mode, string][]).map(([m, l]) => (
          <button key={m} type="button" onClick={() => { setMode(m); setMsg(null); }}
            className={cn("label -mb-px border-b-2 pb-3", mode === m ? "border-bone text-bone" : "border-transparent text-ash hover:text-fog")}>{l}</button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4">
        <div><Label htmlFor="email">Email</Label><Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        {mode !== "magic" && (
          <div><Label htmlFor="password">Password</Label><Input id="password" type="password" required minLength={8} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        )}
        {msg && <p className={cn("text-sm", msg.tone === "ok" ? "text-ok" : "text-bad")} role="status">{msg.text}</p>}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          {mode === "magic" ? "Send sign-in link" : mode === "password" ? "Sign in" : "Create account"}
        </Button>
      </form>
    </div>
  );
}
