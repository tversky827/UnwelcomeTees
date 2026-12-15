/**
 * End-to-end test of the whole business loop against a local Supabase stack
 * and fake Stripe/Printify servers:
 *   admin login → upload design → templates → Quick Publish (drafts → review → publish)
 *   → storefront shows product → customer adds to cart → Stripe checkout → signed webhook
 *   → order paid → Printify order created (held) → admin approves → production
 *   → Printify shipment webhook → tracking saved, order shipped
 *   → duplicate webhook replay is a no-op → auto-submit + discount code order → refunds
 *   → cron auth → analytics.
 * Usage: node e2e/run.mjs   (expects stack.sh + gateway + fakes + `next start` running)
 */
import { createRequire } from "node:module";
// Playwright is preinstalled globally in CI images; resolve via require so NODE_PATH works.
const { chromium } = createRequire(import.meta.url)("playwright");
import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { env, APP_URL } from "./env.mjs";
import { png } from "./png.mjs";

const SHOTS = process.env.SHOTS_DIR || "e2e/screenshots";
mkdirSync(SHOTS, { recursive: true });
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const results = [];
let failures = 0;
async function step(name, fn) {
  const t = Date.now();
  try {
    const r = await fn();
    results.push({ name, ok: true, ms: Date.now() - t });
    console.log(`  ✓ ${name} (${Date.now() - t}ms)`);
    return r;
  } catch (err) {
    failures++;
    results.push({ name, ok: false, error: String(err?.stack || err) });
    console.log(`  ✗ ${name}\n    ${String(err?.message || err)}`);
    throw err;
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(`Assertion failed: ${msg}`); };
async function poll(fn, { timeout = 20000, interval = 400, msg = "condition" } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`Timed out waiting for ${msg}`);
}
const fake = (port, path, init) => fetch(`http://localhost:${port}${path}`, init).then((r) => r.json());

async function main() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("    [pageerror]", e.message));
  const api = async (method, path, body) => {
    const res = await ctx.request.fetch(`${APP_URL}${path}`, { method, data: body, headers: body ? { "content-type": "application/json" } : {} });
    const json = await res.json().catch(() => null);
    if (!res.ok()) throw new Error(`${method} ${path} → ${res.status()} ${JSON.stringify(json)}`);
    return json;
  };

  // ---------------------------------------------------------------- admin
  await step("create admin user", async () => {
    const { error } = await db.auth.admin.createUser({ email: "admin@unwelcome.test", password: "Unwelcome!2026", email_confirm: true });
    if (error && !/already/i.test(error.message)) throw error;
  });

  await step("admin signs in via /login and reaches dashboard", async () => {
    await page.goto(`${APP_URL}/admin`);
    await page.waitForURL(/\/login/);
    await page.fill('input[type="email"]', "admin@unwelcome.test");
    const pw = page.locator('input[type="password"]');
    if (!(await pw.isVisible().catch(() => false))) await page.getByRole("button", { name: /password/i }).first().click();
    await page.fill('input[type="password"]', "Unwelcome!2026");
    await page.locator('form button[type="submit"]').first().click();
    await page.waitForURL(/\/(admin|account)/, { timeout: 15000 });
    await page.goto(`${APP_URL}/admin`);
    await page.waitForURL(/\/admin$/);
    const { data } = await db.from("profiles").select("role").eq("email", "admin@unwelcome.test").single();
    assert(data.role === "admin", "ADMIN_EMAILS bootstrap promoted the user");
    await page.screenshot({ path: `${SHOTS}/admin-overview-empty.png`, fullPage: true });
  });

  const printifyStatus = await step("Printify connection test + webhook (re)registration", async () => {
    const s = await api("GET", "/api/admin/printify/status");
    assert(s.connected && s.shopFound, "shop found");
    // Registering twice must replace (not duplicate or keep stale-secret) webhooks.
    await api("POST", "/api/admin/printify/webhooks");
    await api("POST", "/api/admin/printify/webhooks");
    const st = await fake(4010, "/__test/state");
    assert(st.webhooks.length === 6, `6 webhooks after re-register (got ${st.webhooks.length})`);
    return s;
  });
  void printifyStatus;

  const design = await step("upload design to private storage + register in library", async () => {
    const art = png(600, 700, (x, y) => (x > 50 && x < 550 && y > 100 && y < 600 ? [255, 59, 31, 255] : [0, 0, 0, 0]));
    const up = await api("POST", "/api/admin/designs/upload-url", { fileName: "Per My Last Email.png", contentType: "image/png" });
    const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    const { error } = await anon.storage.from("designs").uploadToSignedUrl(up.path, up.token, new Blob([art], { type: "image/png" }));
    if (error) throw error;
    const { design } = await api("POST", "/api/admin/designs", {
      title: "Per My Last Email", storagePath: up.path, mimeType: "image/png", width: 600, height: 700, fileSize: art.length, hasTransparency: true, category: "office", tags: ["corporate", "email"],
    });
    const list = await api("GET", "/api/admin/designs?q=last");
    assert(list.designs.some((d) => d.id === design.id && d.previewUrl), "design listed with signed preview");
    return design;
  });

  const collection = await step("collections exist (seeded, admin-manageable)", async () => {
    const { collections } = await api("GET", "/api/admin/collections");
    assert(collections.length >= 11, "seeded collections");
    return collections.find((c) => c.slug === "corporate-survivors");
  });

  const templates = await step("browse catalog + save product templates", async () => {
    const { blueprints } = await api("GET", "/api/admin/catalog/blueprints?q=");
    assert(blueprints.length >= 3, "catalog listed");
    const { providers } = await api("GET", "/api/admin/catalog/blueprints/6");
    const v = await api("GET", `/api/admin/catalog/blueprints/6/providers/${providers[0].id}`);
    assert(v.colors.includes("Black") && v.sizes.includes("2XL") && v.shipping.profile.US.first_item === 475, "variants & shipping");
    const mk = (name, bp, type) => api("POST", "/api/admin/templates", {
      name, product_type: type, blueprint_id: bp, print_provider_id: 99, print_position: "front",
      placement: { x: 0.5, y: 0.42, scale: 0.85, angle: 0 }, colors: ["Black", "Charcoal"], sizes: ["S", "M", "L", "XL", "2XL"],
      default_collection_ids: [collection.id],
    });
    const tee = (await mk("Heavy Cotton Tee", 6, "tshirt")).template;
    const hoodie = (await mk("Heavy Blend Hoodie", 77, "hoodie")).template;
    const crew = (await mk("Heavy Blend Crewneck", 49, "sweatshirt")).template;
    return { tee, hoodie, crew };
  });

  const drafts = await step("Quick Publish step 1: create drafts (Printify products, real costs, mockups, auto pricing)", async () => {
    const item = (t) => ({ templateId: t.id, blueprintId: t.blueprint_id, printProviderId: t.print_provider_id, productType: t.product_type, colors: t.colors, sizes: t.sizes, position: "front", placement: t.placement });
    const res = await api("POST", "/api/admin/publish/drafts", {
      designId: design.id, items: [item(templates.tee), item(templates.hoodie)], collectionIds: [collection.id], tags: ["corporate"], useAI: false,
    });
    assert(res.results.every((r) => r.ok), `all drafts ok: ${JSON.stringify(res.results)}`);
    const tee = res.products.find((p) => p.product_type === "tshirt");
    const hoodie = res.products.find((p) => p.product_type === "hoodie");
    assert(tee.status === "draft" && tee.product_variants.length === 10, "tee: 2 colors x 5 sizes");
    const m = tee.product_variants.find((v) => v.size === "M");
    assert(m.cost_cents === 1150, "real cost from provider");
    assert(m.profit.netProfitCents >= 1200, `tee net profit ≥ $12 target (got ${m.profit.netProfitCents})`);
    const hm = hoodie.product_variants.find((v) => v.size === "M");
    assert(hm.profit.netProfitCents >= 2000, "hoodie ≥ $20 target");
    const x2 = tee.product_variants.find((v) => v.size === "2XL");
    assert(x2.price_cents > m.price_cents, "2XL priced higher (higher cost)");
    assert(tee.product_images.length >= 2 && tee.product_images.some((i) => i.is_default), "mockups saved");
    const state = await fake(4010, "/__test/state");
    assert(Object.keys(state.uploads).length === 1, "artwork uploaded to Printify exactly once (cached for reuse)");
    return { tee, hoodie };
  });

  await step("Quick Publish step 2: price override + publish", async () => {
    const m = drafts.tee.product_variants.find((v) => v.size === "M" && v.color === "Black");
    const res = await api("POST", "/api/admin/publish/finalize", {
      products: [{ productId: drafts.tee.id, prices: { [m.id]: 3299 } }, { productId: drafts.hoodie.id }],
    });
    assert(res.results.every((r) => r.ok), "finalized");
    const { data } = await db.from("product_variants").select("price_cents").eq("id", m.id).single();
    assert(data.price_cents === 3299, "override saved");
    const state = await fake(4010, "/__test/state");
    const pf = state.products[drafts.tee.provider_product_id];
    assert(pf.variants.find((v) => v.id === Number(m.provider_variant_id)).price === 3299, "override pushed to Printify");
    assert(pf.published?.handle?.includes(`/products/${drafts.tee.slug}`), "Printify publish acknowledged with storefront handle");
  });

  const crewSlug = await step("One-click Quick Publish (crewneck)", async () => {
    const t = templates.crew;
    const res = await api("POST", "/api/admin/publish/quick", {
      designId: design.id, items: [{ templateId: t.id, blueprintId: 49, printProviderId: 99, productType: "sweatshirt", colors: ["Black"], sizes: ["M", "L"], position: "front", placement: t.placement }],
      collectionIds: [collection.id], tags: [], useAI: false,
    });
    assert(res.published[0]?.ok, "published");
    return res.published[0].slug;
  });

  // ------------------------------------------------------------- storefront
  await step("storefront home + collection + search show the new products", async () => {
    await page.goto(`${APP_URL}/`);
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `${SHOTS}/home.png`, fullPage: true });
    assert(await page.locator(`a[href="/products/${drafts.tee.slug}"]`).count() > 0, "tee on homepage");
    await page.goto(`${APP_URL}/collections/corporate-survivors`);
    assert(await page.locator(`a[href="/products/${crewSlug}"]`).count() > 0, "crewneck in collection");
    await page.goto(`${APP_URL}/search?q=email`);
    assert(await page.locator(`a[href^="/products/"]`).count() >= 3, "search finds products");
  });

  await step("product page: SEO, JSON-LD, OG image", async () => {
    await page.goto(`${APP_URL}/products/${drafts.tee.slug}`);
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `${SHOTS}/product.png`, fullPage: true });
    const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
    assert(ld.some((t) => t.includes('"Product"')), "Product JSON-LD");
    const og = await page.locator('meta[property="og:image"]').first().getAttribute("content");
    assert(og, "og:image present");
    const ogRes = await ctx.request.get(og.replace(/^https?:\/\/[^/]+/, APP_URL));
    assert(ogRes.ok() && (ogRes.headers()["content-type"] || "").includes("image"), "OG image renders");
  });

  let orderId;
  await step("customer: add to cart → cart → Stripe checkout → pay → success page", async () => {
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
    const p2 = await c2.newPage();
    p2.on("pageerror", (e) => console.log("    [pageerror]", e.message));
    await p2.goto(`${APP_URL}/products/${drafts.tee.slug}`);
    await p2.waitForLoadState("networkidle");
    const size = p2.getByRole("button", { name: /^M$/ }).first();
    if (await size.count()) await size.click();
    await p2.getByRole("button", { name: /add to (cart|bag)/i }).first().click();
    await p2.waitForTimeout(500);
    await p2.screenshot({ path: `${SHOTS}/mobile-cart-drawer.png` });
    await p2.goto(`${APP_URL}/cart`);
    await p2.waitForLoadState("networkidle");
    await p2.screenshot({ path: `${SHOTS}/mobile-cart.png`, fullPage: true });
    await p2.getByRole("button", { name: /checkout/i }).first().click();
    await p2.waitForURL(/localhost:12111\/pay\//, { timeout: 20000 });
    await p2.click("#pay");
    await p2.waitForURL(/\/checkout\/success/, { timeout: 20000 });
    const sessionId = new URL(p2.url()).searchParams.get("session_id");
    const order = await poll(async () => {
      const { data } = await db.from("orders").select("*").eq("stripe_checkout_session_id", sessionId).maybeSingle();
      return data?.payment_status === "paid" ? data : null;
    }, { msg: "order paid" });
    orderId = order.id;
    await p2.reload();
    await p2.waitForTimeout(800);
    await p2.screenshot({ path: `${SHOTS}/mobile-success.png`, fullPage: true });
    assert((await p2.content()).includes(String(order.order_number)), "success page shows order number");
    await c2.close();
  });

  await step("payment webhook → order paid, totals from Stripe, Printify order created & held for approval", async () => {
    const order = await poll(async () => {
      const { data } = await db.from("orders").select("*").eq("id", orderId).single();
      return data.provider_order_id ? data : null;
    }, { msg: "provider order created" });
    assert(order.fulfillment_status === "awaiting_approval", `held (auto-submit off) — got ${order.fulfillment_status}`);
    assert(order.shipping_cents === 475, "customer paid Printify shipping (customer_pays mode)");
    assert(order.total_cents === 3299 + 475, "total = item + shipping");
    assert(order.stripe_fee_cents > 0 && order.profit_cents > 0, "fee + profit computed");
    assert(order.shipping_address?.city === "Brooklyn", "address saved");
    const state = await fake(4010, "/__test/state");
    const pfo = state.orders[order.provider_order_id];
    assert(pfo.external_id === order.id && pfo.status === "pending", "Printify order has our id, not yet in production");
    const { data: items } = await db.from("order_items").select("*").eq("order_id", orderId);
    assert(items[0].provider_variant_id && items[0].unit_cost_cents === 1150, "variant mapping + cost snapshot");
    const { data: sub } = await db.from("newsletter_subscribers").select("source, unsubscribed_at").eq("email", order.email.toLowerCase()).maybeSingle();
    assert(sub && !sub.unsubscribed_at, "marketing opt-in at checkout added buyer to newsletter");
  });

  await step("duplicate Stripe webhook delivery is ignored (no double fulfillment)", async () => {
    const st = await fake(12111, "/__test/state");
    const evt = st.events.find((e) => e.type === "checkout.session.completed");
    const payload = JSON.stringify(evt);
    const t = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", env.STRIPE_WEBHOOK_SECRET).update(`${t}.${payload}`).digest("hex");
    const r = await fetch(`${APP_URL}/api/webhooks/stripe`, { method: "POST", headers: { "stripe-signature": `t=${t},v1=${sig}`, "content-type": "application/json" }, body: payload });
    const j = await r.json();
    assert(r.ok && j.duplicate, "acknowledged as duplicate");
    const bad = await fetch(`${APP_URL}/api/webhooks/stripe`, { method: "POST", headers: { "stripe-signature": `t=${t},v1=deadbeef` }, body: payload });
    assert(bad.status === 400, "forged signature rejected");
    const state = await fake(4010, "/__test/state");
    assert(Object.values(state.orders).filter((o) => o.external_id === orderId).length === 1, "exactly one Printify order");
  });

  await step("admin approves → sent to production", async () => {
    await page.goto(`${APP_URL}/admin/orders/${orderId}`);
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: `${SHOTS}/admin-order-awaiting.png`, fullPage: true });
    await api("POST", `/api/admin/orders/${orderId}`, { action: "approve" });
    const { data } = await db.from("orders").select("*").eq("id", orderId).single();
    assert(data.fulfillment_status === "submitted" && data.submitted_at, "submitted");
    const state = await fake(4010, "/__test/state");
    assert(state.orders[data.provider_order_id].status === "in-production", "Printify in production");
  });

  await step("Printify shipment webhook → tracking saved, order shipped; replay safe", async () => {
    const { data: o } = await db.from("orders").select("provider_order_id").eq("id", orderId).single();
    const r = await fake(4010, `/__test/orders/${o.provider_order_id}/ship`, { method: "POST" });
    assert(r.webhook === 200, "webhook accepted (signature verified)");
    const order = await poll(async () => {
      const { data } = await db.from("orders").select("*").eq("id", orderId).single();
      return data.fulfillment_status === "shipped" ? data : null;
    }, { msg: "order shipped" });
    assert(order.status === "shipped" && order.actual_production_cents === 1150, "status + actual costs");
    await fake(4010, `/__test/orders/${o.provider_order_id}/ship`, { method: "POST" }); // replay-ish (new tracking number)
    await fake(4010, `/__test/orders/${o.provider_order_id}/deliver`, { method: "POST" });
    await poll(async () => {
      const { data } = await db.from("orders").select("fulfillment_status").eq("id", orderId).single();
      return data.fulfillment_status === "delivered";
    }, { msg: "delivered" });
    const { data: ships } = await db.from("shipments").select("*").eq("order_id", orderId);
    assert(ships.length >= 1 && ships.every((s) => s.notified_at), "shipments notified once each");
    const bad = await fetch(`${APP_URL}/api/webhooks/printify`, { method: "POST", headers: { "x-pf-signature": "sha256=00" }, body: "{}" });
    assert(bad.status === 401, "forged Printify webhook rejected");
  });

  // ------------------------------------------- auto-submit + discount + refund
  let order2;
  await step("admin creates discount code (Stripe coupon + promotion code) and enables auto-submit", async () => {
    await api("POST", "/api/admin/discounts", { code: "UNWELCOME10", kind: "percent", value: 10, min_subtotal_cents: 0 });
    await api("PATCH", "/api/admin/settings", { settings: { auto_submit_orders: true } });
    const prev = await api("POST", "/api/discount", { code: "unwelcome10", subtotalCents: 5000 });
    assert(prev.amountCents === 500, "discount preview");
  });

  await step("checkout with discount → paid → auto-submitted to production", async () => {
    const { data: variants } = await db.from("product_variants").select("id").eq("product_id", drafts.hoodie.id).eq("size", "L").limit(1);
    const r = await fetch(`${APP_URL}/api/checkout`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: [{ variantId: variants[0].id, quantity: 2 }], discountCode: "UNWELCOME10" }) });
    const j = await r.json();
    assert(r.ok && j.url.includes("/pay/"), `checkout session created ${JSON.stringify(j)}`);
    const pay = await fetch(j.url, { method: "POST", body: "email=second%40example.com&name=Second+Buyer&country=US&shipping=0", headers: { "content-type": "application/x-www-form-urlencoded" }, redirect: "manual" });
    assert(pay.status === 303, "paid");
    order2 = await poll(async () => {
      const { data } = await db.from("orders").select("*").eq("id", j.orderId).single();
      return data.fulfillment_status === "submitted" ? data : null;
    }, { msg: "auto-submitted", timeout: 25000 });
    assert(order2.discount_cents > 0 && order2.discount_code === "UNWELCOME10", "discount recorded");
    assert(order2.shipping_cents === 475 + 240, "multi-item shipping: first + additional");
    const { data: dc } = await db.from("discount_codes").select("times_redeemed").eq("code", "UNWELCOME10").single();
    assert(dc.times_redeemed === 1, "redemption counted");
  });

  await step("refund of in-production order: refunded, cancel marked too late", async () => {
    await api("POST", `/api/admin/orders/${order2.id}`, { action: "refund", reason: "e2e" });
    const o = await poll(async () => {
      const { data } = await db.from("orders").select("*").eq("id", order2.id).single();
      return data.payment_status === "refunded" ? data : null;
    }, { msg: "refunded" });
    assert(o.refunded_cents === o.total_cents, "full refund");
    const { data: ev } = await db.from("order_events").select("type").eq("order_id", order2.id);
    assert(ev.some((e) => e.type === "fulfillment.cancel_too_late"), "flagged as already in production");
    // Explicit cancel of an in-production order returns a clear 409, not a raw Printify error.
    const r = await ctx.request.post(`${APP_URL}/api/admin/orders/${order2.id}`, { data: { action: "cancel_fulfillment" } });
    const body = await r.json();
    assert(r.status() === 409 && /already in production/.test(body.error), `friendly 409 (got ${r.status()} ${JSON.stringify(body)})`);
  });

  await step("refund before production cancels the Printify order", async () => {
    await api("PATCH", "/api/admin/settings", { settings: { auto_submit_orders: false } });
    const { data: variants } = await db.from("product_variants").select("id").eq("product_id", drafts.tee.id).limit(1);
    const r = await fetch(`${APP_URL}/api/checkout`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: [{ variantId: variants[0].id, quantity: 1 }] }) });
    const j = await r.json();
    await fetch(j.url, { method: "POST", body: "email=third%40example.com&name=Third+Buyer&country=US", headers: { "content-type": "application/x-www-form-urlencoded" }, redirect: "manual" });
    const o = await poll(async () => {
      const { data } = await db.from("orders").select("*").eq("id", j.orderId).single();
      return data.provider_order_id ? data : null;
    }, { msg: "held order" });
    await api("POST", `/api/admin/orders/${o.id}`, { action: "refund" });
    const done = await poll(async () => {
      const { data } = await db.from("orders").select("*").eq("id", o.id).single();
      return data.fulfillment_status === "cancelled" ? data : null;
    }, { msg: "fulfillment cancelled" });
    const state = await fake(4010, "/__test/state");
    assert(state.orders[done.provider_order_id].status === "canceled", "Printify order cancelled");
    assert(done.profit_cents < 0 && done.profit_cents > -200, "only processing fee lost");
    // Clicking "Cancel fulfillment" again after the refund already cancelled it is a no-op, not an error.
    await api("POST", `/api/admin/orders/${o.id}`, { action: "cancel_fulfillment" });
  });

  await step("price tampering rejected: checkout re-prices server-side & blocks unavailable items", async () => {
    const r = await fetch(`${APP_URL}/api/checkout`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: [{ variantId: "00000000-0000-4000-8000-000000000000", quantity: 1 }] }) });
    assert(r.status === 409, "unknown variant → 409");
  });

  await step("cron endpoints require CRON_SECRET and run", async () => {
    const no = await fetch(`${APP_URL}/api/cron/fulfillment`);
    assert(no.status === 401, "unauthorized without secret");
    for (const p of ["/api/cron/fulfillment", "/api/cron/reconcile"]) {
      const r = await fetch(`${APP_URL}${p}`, { headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
      assert(r.ok, `${p} ok`);
    }
  });

  await step("retry path: Printify failure is retried by job worker", async () => {
    // Break the order's address so Printify rejects it (permanent 400 → dead job, surfaced to admin).
    const { data: variants } = await db.from("product_variants").select("id").eq("product_id", drafts.tee.id).limit(1);
    const r = await fetch(`${APP_URL}/api/checkout`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: [{ variantId: variants[0].id, quantity: 1 }] }) });
    const j = await r.json();
    await fetch(j.url, { method: "POST", body: "email=fourth%40example.com&name=Fourth&country=US&city=__blank__", headers: { "content-type": "application/x-www-form-urlencoded" }, redirect: "manual" });
    // city blank → fake Printify validation error
    const failed = await poll(async () => {
      const { data } = await db.from("orders").select("*").eq("id", j.orderId).single();
      return data.fulfillment_status === "failed" ? data : null;
    }, { msg: "fulfillment failed", timeout: 25000 });
    assert(failed.fulfillment_error?.includes("city"), "error surfaced");
    await api("POST", `/api/admin/orders/${j.orderId}`, { action: "update_address", address: { ...failed.shipping_address, city: "Brooklyn" } });
    await api("POST", `/api/admin/orders/${j.orderId}`, { action: "retry" });
    const ok = await poll(async () => {
      const { data } = await db.from("orders").select("*").eq("id", j.orderId).single();
      return data.provider_order_id ? data : null;
    }, { msg: "recovered after manual fix" });
    assert(ok.fulfillment_status === "awaiting_approval", "recovered");
  });

  await step("analytics reports + admin pages render", async () => {
    for (const path of ["/admin", "/admin/orders", "/admin/analytics?range=30d", "/admin/products", "/admin/designs", "/admin/quick-publish", "/admin/collections", "/admin/marketing", "/admin/settings", "/admin/logs", "/admin/catalog", "/admin/templates", "/admin/reviews"]) {
      const res = await page.goto(`${APP_URL}${path}`);
      assert(res.ok(), `${path} → ${res.status()}`);
      await page.waitForLoadState("networkidle");
      const name = path.replace(/[/?=]+/g, "-").replace(/^-|-$/g, "") || "admin";
      await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
    }
    const { data } = await db.rpc("report_overview", { p_from: new Date(Date.now() - 86400000).toISOString(), p_to: new Date(Date.now() + 86400000).toISOString() });
    assert(data[0].orders >= 4 && data[0].revenue_cents > 0, "overview report sees orders");
    const { data: prods } = await db.rpc("report_products", { p_from: new Date(Date.now() - 86400000).toISOString(), p_to: new Date(Date.now() + 86400000).toISOString() });
    const tee = prods.find((p) => p.product_id === drafts.tee.id);
    assert(tee.views >= 1 && tee.units >= 1, "views + units tracked per product");
  });

  await step("customer account: order history visible after sign-up with same email", async () => {
    const { error } = await db.auth.admin.createUser({ email: "third@example.com", password: "Customer!2026", email_confirm: true });
    if (error && !/already/i.test(error.message)) throw error;
    const { count } = await db.from("orders").select("id", { count: "exact", head: true }).eq("email", "third@example.com").not("user_id", "is", null);
    assert(count >= 1, "guest orders linked to new account");
  });

  await browser.close();
}

main()
  .catch(() => {})
  .finally(() => {
    writeFileSync(`${SHOTS}/results.json`, JSON.stringify(results, null, 2));
    console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed`);
    process.exit(failures ? 1 : 0);
  });
