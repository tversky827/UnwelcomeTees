import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { AdminSidebar } from "@/components/admin/AdminSidebar";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin · UNWELCOME" }, robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  return (
    <div className="min-h-dvh bg-ink text-bone lg:flex">
      <AdminSidebar email={user.email} />
      <main className="min-w-0 flex-1 px-4 pb-24 pt-4 sm:px-6 lg:px-10 lg:pt-8">{children}</main>
    </div>
  );
}
