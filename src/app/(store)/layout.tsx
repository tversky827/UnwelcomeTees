import { getStoreSettings, listCollections } from "@/lib/catalog";
import { Header } from "@/components/store/Header";
import { Footer } from "@/components/store/Footer";
import { CartDrawer } from "@/components/store/CartDrawer";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [settings, collections] = await Promise.all([getStoreSettings(), listCollections()]);
  return (
    <div className="flex min-h-dvh flex-col">
      {settings.announcement && (
        <div className="label border-b border-white/10 bg-bone py-2 text-center !text-[10px] text-ink">{settings.announcement}</div>
      )}
      <Header collections={collections.slice(0, 12).map((c) => ({ slug: c.slug, title: c.title }))} />
      <main className="flex-1">{children}</main>
      <Footer settings={settings} hasCollections={collections.length > 0} />
      <CartDrawer settings={{ shipping_mode: settings.shipping_mode, free_shipping_threshold_cents: settings.free_shipping_threshold_cents, flat_shipping_cents: settings.flat_shipping_cents }} />
    </div>
  );
}
