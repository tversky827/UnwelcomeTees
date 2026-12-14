// Stateful fake of the Printify REST API (subset used by the app) for e2e tests.
import http from "node:http";
import { createHmac, randomBytes } from "node:crypto";
import { mockup } from "./png.mjs";

const PORT = Number(process.env.FAKE_PRINTIFY_PORT || 4010);
const SHOP = "777";
const APP_URL = process.env.APP_URL || "http://localhost:3000";
const SECRET = process.env.PRINTIFY_WEBHOOK_SECRET || "pf_whsec_e2e";
const TOKEN = process.env.PRINTIFY_API_TOKEN || "pf_test_token";
const BASE = `http://localhost:${PORT}`;
const id = (p) => `${p}${randomBytes(6).toString("hex")}`;

const COLORS = [
  { id: 1, title: "Black", hex: "#111111" },
  { id: 2, title: "White", hex: "#f5f5f5" },
  { id: 3, title: "Charcoal", hex: "#3a3a3a" },
];
const SIZES = ["S", "M", "L", "XL", "2XL"].map((t, i) => ({ id: 100 + i, title: t }));
const pub = (b) => { const o = { ...b }; delete o.base; return o; };
const BLUEPRINTS = [
  { id: 6, title: "Unisex Heavy Cotton Tee", brand: "Gildan", model: "5000", base: 1150 },
  { id: 77, title: "Unisex Heavy Blend™ Hooded Sweatshirt", brand: "Gildan", model: "18500", base: 2150 },
  { id: 49, title: "Unisex Heavy Blend™ Crewneck Sweatshirt", brand: "Gildan", model: "18000", base: 1750 },
].map((b) => ({ ...b, description: `${b.brand} ${b.model}`, images: [`${BASE}/mockups/catalog-${b.id}.png`] }));
const variantId = (bp, c, s) => bp * 10000 + c.id * 100 + (s.id - 100);
const catalogVariants = (bp) => COLORS.flatMap((c) => SIZES.map((s) => ({
  id: variantId(bp, c, s), title: `${c.title} / ${s.title}`, options: { color: c.title, size: s.title },
  placeholders: [{ position: "front", width: 4500, height: 5100 }, { position: "back", width: 4500, height: 5100 }],
})));
const decodeVariant = (vid) => {
  const bp = Math.floor(vid / 10000); const c = COLORS.find((x) => x.id === Math.floor((vid % 10000) / 100)); const s = SIZES[vid % 100];
  return { bp, c, s };
};

const state = { uploads: {}, products: {}, orders: {}, webhooks: [], requests: [] };

function productView(p) {
  return {
    id: p.id, title: p.title, description: p.description, tags: p.tags, blueprint_id: p.blueprint_id, print_provider_id: p.print_provider_id,
    options: [
      { name: "Colors", type: "color", values: COLORS.map((c) => ({ id: c.id, title: c.title, colors: [c.hex] })) },
      { name: "Sizes", type: "size", values: SIZES },
    ],
    variants: p.variants.map((v) => {
      const { c, s } = decodeVariant(v.id);
      return { id: v.id, sku: `SKU-${v.id}`, cost: v.cost, price: v.price, title: `${c.title} / ${s.title}`, is_enabled: v.is_enabled, is_available: true, options: [c.id, s.id] };
    }),
    images: COLORS.filter((c) => p.variants.some((v) => decodeVariant(v.id).c.id === c.id)).flatMap((c, ci) => ["front", "back"].map((pos) => ({
      src: `${BASE}/mockups/${p.id}-${c.title.toLowerCase()}-${pos}.png`,
      variant_ids: p.variants.filter((v) => decodeVariant(v.id).c.id === c.id).map((v) => v.id),
      position: pos, is_default: ci === 0 && pos === "front",
    }))),
  };
}

function orderView(o) { return { ...o }; }

async function sendWebhook(type, order) {
  const body = JSON.stringify({ id: id("evt_"), type, created_at: new Date().toISOString(), resource: { id: order.id, type: "order", data: { shop_id: SHOP, status: order.status } } });
  const sig = "sha256=" + createHmac("sha256", SECRET).update(body).digest("hex");
  const res = await fetch(`${APP_URL}/api/webhooks/printify`, { method: "POST", headers: { "content-type": "application/json", "x-pf-signature": sig }, body });
  return res.status;
}

const json = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d ? JSON.parse(d) : {})); });

http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const p = url.pathname;
  try {
    if (p.startsWith("/mockups/")) {
      const color = COLORS.find((c) => p.includes(`-${c.title.toLowerCase()}-`)) ?? COLORS[0];
      res.writeHead(200, { "content-type": "image/png", "cache-control": "public, max-age=3600" });
      return res.end(mockup(color.hex, p.includes("-back") ? "#d4ff3a" : "#ff3b1f"));
    }
    if (p === "/__test/state") return json(res, 200, state);
    const tm = p.match(/^\/__test\/orders\/([^/]+)\/(ship|deliver|hold)$/);
    if (tm && req.method === "POST") {
      const o = state.orders[tm[1]];
      if (!o) return json(res, 404, { message: "no order" });
      if (tm[2] === "ship") {
        o.status = "fulfilled"; o.fulfilled_at = new Date().toISOString();
        o.shipments = [{ carrier: "usps", number: `9400${Date.now()}`, url: "https://tools.usps.com/go/TrackConfirmAction?tLabels=9400", shipped_at: new Date().toISOString() }];
        return json(res, 200, { webhook: await sendWebhook("order:shipment:created", o) });
      }
      if (tm[2] === "deliver") { o.shipments.forEach((s) => (s.delivered_at = new Date().toISOString())); return json(res, 200, { webhook: await sendWebhook("order:shipment:delivered", o) }); }
      if (tm[2] === "hold") { o.status = "on-hold"; return json(res, 200, { webhook: await sendWebhook("order:updated", o) }); }
    }

    if (req.headers.authorization !== `Bearer ${TOKEN}`) return json(res, 401, { message: "Unauthenticated." });
    if (!req.headers["user-agent"]) return json(res, 400, { message: "User-Agent required" });
    state.requests.push(`${req.method} ${p}`);
    const body = ["POST", "PUT"].includes(req.method) ? await readBody(req) : {};
    let m;

    if (p === "/v1/shops.json") return json(res, 200, [{ id: Number(SHOP), title: "UNWELCOME (API)", sales_channel: "custom_integration" }]);
    if (p === "/v1/catalog/blueprints.json") return json(res, 200, BLUEPRINTS.map(pub));
    if ((m = p.match(/^\/v1\/catalog\/blueprints\/(\d+)\.json$/))) { const b = pub(BLUEPRINTS.find((x) => x.id === +m[1]) ?? {}); return b.id ? json(res, 200, b) : json(res, 404, { message: "not found" }); }
    if ((m = p.match(/^\/v1\/catalog\/blueprints\/(\d+)\/print_providers\.json$/))) return json(res, 200, [{ id: 99, title: "Monster Digital", location: { city: "Las Vegas", region: "NV", country: "US" } }]);
    if ((m = p.match(/^\/v1\/catalog\/blueprints\/(\d+)\/print_providers\/(\d+)\/variants\.json$/))) return json(res, 200, { id: +m[2], title: "Monster Digital", variants: catalogVariants(+m[1]) });
    if ((m = p.match(/^\/v1\/catalog\/blueprints\/(\d+)\/print_providers\/(\d+)\/shipping\.json$/))) {
      const all = catalogVariants(+m[1]).map((v) => v.id);
      const big = all.filter((v) => v % 100 === 4);
      return json(res, 200, { handling_time: { value: 4, unit: "day" }, profiles: [
        { variant_ids: all.filter((v) => !big.includes(v)), first_item: { cost: 475, currency: "USD" }, additional_items: { cost: 240, currency: "USD" }, countries: ["US"] },
        { variant_ids: big, first_item: { cost: 600, currency: "USD" }, additional_items: { cost: 300, currency: "USD" }, countries: ["US"] },
        { variant_ids: all, first_item: { cost: 1100, currency: "USD" }, additional_items: { cost: 450, currency: "USD" }, countries: ["REST_OF_THE_WORLD"] },
      ] });
    }
    if (p === "/v1/uploads/images.json" && req.method === "POST") {
      if (body.url) {
        const r = await fetch(body.url);
        if (!r.ok) return json(res, 400, { message: `Could not download image (${r.status})` });
      } else if (!body.contents) return json(res, 400, { message: "url or contents required" });
      const up = { id: id("img_"), file_name: body.file_name, width: 4500, height: 5400, preview_url: `${BASE}/mockups/upload.png` };
      state.uploads[up.id] = up;
      return json(res, 200, up);
    }
    if (p === `/v1/shops/${SHOP}/products.json` && req.method === "POST") {
      const bp = BLUEPRINTS.find((b) => b.id === body.blueprint_id);
      if (!bp) return json(res, 400, { message: "Invalid blueprint" });
      const imgId = body.print_areas?.[0]?.placeholders?.[0]?.images?.[0]?.id;
      if (!state.uploads[imgId]) return json(res, 400, { message: "Image not found" });
      const prod = {
        id: id("prod_"), title: body.title, description: body.description, tags: body.tags ?? [], blueprint_id: bp.id, print_provider_id: body.print_provider_id,
        print_areas: body.print_areas,
        variants: body.variants.map((v) => ({ id: v.id, price: v.price, is_enabled: v.is_enabled, cost: bp.base + (v.id % 100 === 4 ? 300 : 0) })),
      };
      state.products[prod.id] = prod;
      return json(res, 200, productView(prod));
    }
    if ((m = p.match(new RegExp(`^/v1/shops/${SHOP}/products/([^/]+)\\.json$`)))) {
      const prod = state.products[m[1]];
      if (!prod) return json(res, 404, { message: "Product not found" });
      if (req.method === "GET") return json(res, 200, productView(prod));
      if (req.method === "DELETE") { delete state.products[m[1]]; return json(res, 200, {}); }
      if (req.method === "PUT") {
        if (body.title) prod.title = body.title;
        if (body.description) prod.description = body.description;
        if (body.variants) for (const v of body.variants) { const ex = prod.variants.find((x) => x.id === v.id); if (ex) { ex.price = v.price; ex.is_enabled = v.is_enabled; } }
        return json(res, 200, productView(prod));
      }
    }
    if ((m = p.match(new RegExp(`^/v1/shops/${SHOP}/products/([^/]+)/(publish|publishing_succeeded)\\.json$`)))) {
      if (!state.products[m[1]]) return json(res, 404, { message: "Product not found" });
      state.products[m[1]].published = m[2] === "publishing_succeeded" ? body.external : "publishing";
      return json(res, 200, {});
    }
    if (p === `/v1/shops/${SHOP}/orders/shipping.json`) return json(res, 200, { standard: 475, express: 1200 });
    if (p === `/v1/shops/${SHOP}/orders.json` && req.method === "POST") {
      for (const li of body.line_items ?? []) {
        const prod = state.products[li.product_id];
        if (!prod || !prod.variants.some((v) => v.id === li.variant_id && v.is_enabled)) return json(res, 400, { message: `Invalid line item ${li.product_id}/${li.variant_id}` });
      }
      const a = body.address_to ?? {};
      for (const k of ["first_name", "last_name", "country", "address1", "city", "zip"]) if (!a[k]) return json(res, 400, { message: `address_to.${k} is required` });
      const lines = body.line_items.map((li) => {
        const prod = state.products[li.product_id]; const v = prod.variants.find((x) => x.id === li.variant_id);
        return { ...li, print_provider_id: 99, cost: v.cost * li.quantity, shipping_cost: 0, status: "pending" };
      });
      const shipping = 475 + Math.max(0, lines.reduce((s, l) => s + l.quantity, 0) - 1) * 240;
      const order = {
        id: id("ord_"), external_id: body.external_id, label: body.label, address_to: a, line_items: lines,
        metadata: { order_type: "external", shop_order_id: body.external_id, shop_order_label: body.label },
        total_price: lines.reduce((s, l) => s + l.cost, 0), total_shipping: shipping, total_tax: 0,
        status: "pending", shipping_method: body.shipping_method, shipments: [], created_at: new Date().toISOString(),
      };
      state.orders[order.id] = order;
      return json(res, 200, { id: order.id });
    }
    if (p === `/v1/shops/${SHOP}/orders.json` && req.method === "GET") {
      const all = Object.values(state.orders).reverse();
      const page = Number(url.searchParams.get("page") || 1); const limit = Number(url.searchParams.get("limit") || 10);
      const data = all.slice((page - 1) * limit, page * limit);
      return json(res, 200, { current_page: page, data, next_page_url: page * limit < all.length ? `?page=${page + 1}` : null });
    }
    if ((m = p.match(new RegExp(`^/v1/shops/${SHOP}/orders/([^/]+)\\.json$`)))) {
      const o = state.orders[m[1]];
      return o ? json(res, 200, orderView(o)) : json(res, 404, { message: "Order not found" });
    }
    if ((m = p.match(new RegExp(`^/v1/shops/${SHOP}/orders/([^/]+)/(send_to_production|cancel)\\.json$`)))) {
      const o = state.orders[m[1]];
      if (!o) return json(res, 404, { message: "Order not found" });
      if (m[2] === "send_to_production") {
        if (o.status !== "pending" && o.status !== "on-hold") return json(res, 400, { message: `Order cannot be sent to production in status ${o.status}` });
        o.status = "in-production"; o.sent_to_production_at = new Date().toISOString();
        return json(res, 200, { id: o.id });
      }
      if (["in-production", "fulfilled", "canceled", "shipped"].includes(o.status))
        return json(res, 400, { status: "error", code: 8501, message: "Operation failed.", errors: { reason: "Order status does not allow cancellation", code: 8501 } });
      o.status = "canceled";
      return json(res, 200, { id: o.id, status: "canceled" });
    }
    if (p === `/v1/shops/${SHOP}/webhooks.json`) {
      if (req.method === "GET") return json(res, 200, state.webhooks);
      const w = { id: id("wh_"), topic: body.topic, url: body.url, shop_id: SHOP };
      state.webhooks.push(w);
      return json(res, 200, w);
    }
    if ((m = p.match(new RegExp(`^/v1/shops/${SHOP}/webhooks/([^/]+)\\.json$`))) && req.method === "DELETE") {
      if (!url.searchParams.get("host")) return json(res, 400, { message: "host is required" });
      state.webhooks = state.webhooks.filter((w) => w.id !== m[1]);
      return json(res, 200, {});
    }
    json(res, 404, { message: `fake-printify: no route ${req.method} ${p}` });
  } catch (err) {
    json(res, 500, { message: String(err) });
  }
}).listen(PORT, () => console.log(`fake printify :${PORT}`));
