import { PageHeader } from "@/components/admin/ui";
import { SettingsForm } from "@/components/admin/ops/SettingsForm";
import { PricingRulesEditor } from "@/components/admin/ops/PricingRulesEditor";
import { IntegrationsPanel } from "@/components/admin/ops/IntegrationsPanel";
import { getPricingRules, getSettings } from "@/lib/settings";
import { integrationFlags, SETUP_STEPS } from "@/lib/admin/integrations";
import { siteUrl } from "@/lib/env";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [settings, rules] = await Promise.all([getSettings(), getPricingRules()]);
  const flags = integrationFlags();
  const base = siteUrl().replace(/\/$/, "");
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Store details, shipping, fees, pricing targets and integrations." />
      <SettingsForm initial={settings} />
      <PricingRulesEditor initial={rules} settings={settings} />
      <IntegrationsPanel
        flags={flags}
        steps={SETUP_STEPS.map((s) => ({ ...s }))}
        stripeWebhookUrl={`${base}/api/webhooks/stripe`}
        printifyWebhookUrl={`${base}/api/webhooks/printify`}
        cronUrls={[`${base}/api/cron/fulfillment`, `${base}/api/cron/reconcile`]}
      />
    </div>
  );
}
