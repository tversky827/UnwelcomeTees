import { ANON_KEY, SERVICE_KEY } from "./jwt.mjs";
export const APP_URL = "http://localhost:3000";
export const env = {
  NEXT_PUBLIC_SITE_URL: APP_URL,
  NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  STRIPE_SECRET_KEY: "sk_test_e2e_fake",
  STRIPE_WEBHOOK_SECRET: "whsec_e2e",
  STRIPE_API_BASE: "http://localhost:12111",
  PRINTIFY_API_TOKEN: "pf_test_token",
  PRINTIFY_SHOP_ID: "777",
  PRINTIFY_WEBHOOK_SECRET: "pf_whsec_e2e",
  PRINTIFY_API_BASE: "http://localhost:4010",
  CRON_SECRET: "e2e-cron-secret-0123456789",
  ADMIN_EMAILS: "admin@unwelcome.test",
  E2E: "1",
  APP_URL,
};
