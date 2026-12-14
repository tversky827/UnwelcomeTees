import Link from "next/link";
import { Logo } from "@/components/brand/Logo";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center grain relative">
      <Link href="/" aria-label="Home"><Logo className="text-3xl" /></Link>
      <h1 className="display distressed mt-10 text-[28vw] leading-none sm:text-[14rem]">404</h1>
      <p className="mt-2 text-xl text-fog">This page is unwelcome. Even by our standards.</p>
      <div className="mt-8 flex gap-6">
        <Link href="/shop" className="label text-bone underline underline-offset-4">Shop all</Link>
        <Link href="/" className="label text-ash hover:text-bone">Home</Link>
      </div>
    </div>
  );
}
