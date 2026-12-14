import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/store/LoginForm";
import { Container } from "@/components/store/Section";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function LoginPage() {
  return (
    <Container className="flex min-h-[70dvh] max-w-md flex-col justify-center py-16">
      <div className="label mb-3 text-signal">Members only. Ish.</div>
      <h1 className="display text-6xl">Sign in</h1>
      <p className="mt-2 text-sm text-ash">Track orders, leave reviews, and feel briefly important.</p>
      <Suspense><LoginForm /></Suspense>
    </Container>
  );
}
