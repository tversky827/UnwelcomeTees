// Stateful fake of the Stripe API subset used by the app + a hosted "checkout page".
// Paying on the page marks the session paid and delivers a *signed* webhook to the app,
// exactly like Stripe, so the real webhook verification + fulfillment path is exercised.
import http from "node:http";
import { createHmac, randomBytes } from "node:crypto";

const PORT = Number(process.env.FAKE_STRIPE_PORT || 12111);
const APP_URL = process.env.APP_URL || "http://localhost:3000";
const WHSEC = process.env.STRIPE_WEBHOOK_SECRET || "whsec_e2e";
const BASE = `http://localhost:${PORT}`;
const id = (p) => `${p}_${randomBytes(8).toString("hex")}`;
const now = () => Math.floor(Date.now() / 1000);

const state = { sessions: {}, intents: {}, charges: {}, rates: {}, coupons: {}, promos: {}, refunds: {}, events: [] };

function parseForm(text) {
  const out = {};
  for (const pair of text.split("&").filter(Boolean)) {
    const [rawK, rawV = ""] = pair.split("=");
    const key = decodeURIComponent(rawK.replace(/\+/g, " "));
    const val = decodeURIComponent(rawV.replace(/\+/g, " "));
    const parts = key.replace(/\]/g, "").split("[");
    let cur = out;
    parts.forEach((p, i) => {
      if (i === parts.length - 1) cur[p] = val;
      else cur = cur[p] ??= /^\d+$/.test(parts[i + 1]) ? [] : {};
    });
  }
  return out;
}
const num = (v) => (v === undefined ? undefined : Number(v));
const json = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d)); });

async function deliver(type, object) {
  const event = { id: id("evt"), object: "event", type, created: now(), api_version: "2026-11-18.endive", data: { object }, livemode: false };
  state.events.push(event);
  const payload = JSON.stringify(event);
  const t = now();
  const sig = createHmac("sha256", WHSEC).update(`${t}.${payload}`).digest("hex");
  const res = await fetch(`${APP_URL}/api/webhooks/stripe`, { method: "POST", headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${sig}` }, body: payload });
  return res.status;
}

function promoView(p) { return p ? { ...p, coupon: state.coupons[p.coupon] } : null; }

async function pay(session, form = {}) {
  if (session.status === "complete") return session;
  const rateId = session.shipping_rate_ids[Number(form.shipping ?? 0)] ?? session.shipping_rate_ids[0];
  const rate = state.rates[rateId];
  const shipping = rate?.fixed_amount?.amount ?? 0;
  const discount = session._discount;
  const total = session.amount_subtotal - discount + shipping;
  const pi = id("pi"); const ch = id("ch");
  state.charges[ch] = { id: ch, object: "charge", amount: total, amount_refunded: 0, payment_intent: pi, refunded: false, balance_transaction: { id: id("txn"), fee: Math.round(total * 0.029) + 30 } };
  state.intents[pi] = { id: pi, object: "payment_intent", amount: total, status: "succeeded", latest_charge: ch, metadata: session.payment_intent_data?.metadata ?? {} };
  const address = { line1: form.line1 || "1 Rude Street", line2: null, city: form.city === "__blank__" ? "" : form.city || "Brooklyn", state: form.state || "NY", postal_code: form.zip || "11201", country: form.country || "US" };
  Object.assign(session, {
    status: "complete", payment_status: "paid", payment_intent: pi, amount_total: total,
    total_details: { amount_discount: discount, amount_shipping: shipping, amount_tax: 0 },
    shipping_cost: { amount_total: shipping, amount_subtotal: shipping, shipping_rate: rateId },
    customer_details: { email: form.email || session.customer_email || "buyer@example.com", name: form.name || "Test Buyer", phone: "+15555550100", address },
    collected_information: { shipping_details: { name: form.name || "Test Buyer", address } },
    consent: session.consent_collection?.promotions ? { promotions: form.promotions || "opt_in" } : null,
  });
  session.webhook_status = await deliver("checkout.session.completed", publicSession(session));
  return session;
}
function publicSession(s) { const rest = { ...s }; delete rest._discount; delete rest.shipping_rate_ids; delete rest.payment_intent_data; return rest; }

http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  const p = url.pathname;
  let m;
  try {
    if (p === "/__test/state") return json(res, 200, state);
    if ((m = p.match(/^\/pay\/([^/]+)$/))) {
      const s = state.sessions[m[1]];
      if (!s) { res.writeHead(404); return res.end("unknown session"); }
      if (req.method === "GET") {
        res.writeHead(200, { "content-type": "text/html" });
        return res.end(`<!doctype html><html><body style="font-family:sans-serif;padding:40px;background:#fff;color:#000">
<h1>Fake Stripe Checkout</h1><p data-testid="amount">Subtotal ${(s.amount_subtotal / 100).toFixed(2)} ${s.currency}</p>
<form method="post"><label>Email <input name="email" value="${s.customer_email ?? "buyer@example.com"}"></label><br>
<label>Name <input name="name" value="Test Buyer"></label><br><label>Country <input name="country" value="US"></label><br>
<select name="shipping">${s.shipping_rate_ids.map((r, i) => `<option value="${i}">${state.rates[r].display_name} ${(state.rates[r].fixed_amount.amount / 100).toFixed(2)}</option>`).join("")}</select><br>
<button type="submit" id="pay">Pay</button></form><a href="${s.cancel_url}">Cancel</a></body></html>`);
      }
      const form = parseForm(await readBody(req));
      await pay(s, form);
      res.writeHead(303, { location: s.success_url.replace("{CHECKOUT_SESSION_ID}", s.id) });
      return res.end();
    }
    if (!String(req.headers.authorization || "").startsWith("Bearer sk_test_")) return json(res, 401, { error: { message: "Invalid API Key provided", type: "invalid_request_error" } });
    const body = req.method === "POST" ? parseForm(await readBody(req)) : {};

    if (p === "/v1/checkout/sessions" && req.method === "POST") {
      const items = body.line_items ?? [];
      const subtotal = items.reduce((s, li) => s + num(li.price_data.unit_amount) * num(li.quantity), 0);
      const rateIds = (body.shipping_options ?? []).map((o) => {
        const r = { id: id("shr"), object: "shipping_rate", display_name: o.shipping_rate_data.display_name, fixed_amount: { amount: num(o.shipping_rate_data.fixed_amount.amount), currency: o.shipping_rate_data.fixed_amount.currency }, metadata: o.shipping_rate_data.metadata ?? {} };
        state.rates[r.id] = r; return r.id;
      });
      let discount = 0; let discounts = null;
      const promoId = body.discounts?.[0]?.promotion_code;
      if (promoId) {
        const promo = state.promos[promoId]; const c = promo && state.coupons[promo.coupon];
        if (!promo || !promo.active) return json(res, 400, { error: { message: "No such promotion code", type: "invalid_request_error" } });
        discount = c.percent_off ? Math.round(subtotal * c.percent_off / 100) : Math.min(c.amount_off, subtotal);
        discounts = [{ coupon: c.id, promotion_code: promo.id }];
      }
      const s = {
        id: id("cs_test"), object: "checkout.session", mode: body.mode, status: "open", payment_status: "unpaid", url: "", currency: items[0]?.price_data?.currency ?? "usd",
        client_reference_id: body.client_reference_id, metadata: body.metadata ?? {}, customer_email: body.customer_email ?? null, customer: null,
        amount_subtotal: subtotal, amount_total: subtotal - discount, total_details: { amount_discount: discount, amount_shipping: 0, amount_tax: 0 },
        discounts, success_url: body.success_url, cancel_url: body.cancel_url, payment_intent: null, shipping_cost: null,
        collected_information: null, customer_details: null, allow_promotion_codes: body.allow_promotion_codes === "true",
        _discount: discount, shipping_rate_ids: rateIds, payment_intent_data: body.payment_intent_data,
        line_items_count: items.length, consent_collection: body.consent_collection ?? null, consent: null,
      };
      s.url = `${BASE}/pay/${s.id}`;
      state.sessions[s.id] = s;
      return json(res, 200, publicSession(s));
    }
    if ((m = p.match(/^\/v1\/checkout\/sessions\/([^/]+)$/))) {
      const s = state.sessions[m[1]];
      if (!s) return json(res, 404, { error: { message: "No such checkout.session" } });
      const view = publicSession(s);
      if (url.searchParams.getAll("expand[]").includes("discounts.promotion_code") && view.discounts) view.discounts = view.discounts.map((d) => ({ ...d, promotion_code: promoView(state.promos[d.promotion_code]) }));
      return json(res, 200, view);
    }
    if ((m = p.match(/^\/v1\/shipping_rates\/([^/]+)$/))) return state.rates[m[1]] ? json(res, 200, state.rates[m[1]]) : json(res, 404, { error: { message: "No such rate" } });
    if ((m = p.match(/^\/v1\/payment_intents\/([^/]+)$/))) {
      const pi = state.intents[m[1]];
      if (!pi) return json(res, 404, { error: { message: "No such payment_intent" } });
      return json(res, 200, { ...pi, latest_charge: state.charges[pi.latest_charge] });
    }
    if (p === "/v1/refunds" && req.method === "POST") {
      const pi = state.intents[body.payment_intent];
      if (!pi) return json(res, 404, { error: { message: "No such payment_intent" } });
      const ch = state.charges[pi.latest_charge];
      const amount = num(body.amount) ?? ch.amount - ch.amount_refunded;
      if (amount > ch.amount - ch.amount_refunded) return json(res, 400, { error: { message: "Refund exceeds charge" } });
      ch.amount_refunded += amount; ch.refunded = ch.amount_refunded >= ch.amount;
      const r = { id: id("re"), object: "refund", amount, payment_intent: pi.id, charge: ch.id, status: "succeeded", metadata: body.metadata ?? {} };
      state.refunds[r.id] = r;
      setTimeout(() => deliver("charge.refunded", ch), 200);
      return json(res, 200, r);
    }
    if (p === "/v1/coupons" && req.method === "POST") {
      const c = { id: id("co"), object: "coupon", name: body.name, duration: body.duration, percent_off: num(body.percent_off) ?? null, amount_off: num(body.amount_off) ?? null, currency: body.currency ?? null };
      state.coupons[c.id] = c; return json(res, 200, c);
    }
    if (p === "/v1/promotion_codes" && req.method === "POST") {
      const pr = { id: id("promo"), object: "promotion_code", code: body.code, coupon: body.promotion?.coupon, active: true, max_redemptions: num(body.max_redemptions) ?? null };
      state.promos[pr.id] = pr; return json(res, 200, promoView(pr));
    }
    if ((m = p.match(/^\/v1\/promotion_codes\/([^/]+)$/)) && req.method === "POST") {
      const pr = state.promos[m[1]]; if (!pr) return json(res, 404, { error: { message: "No such promotion code" } });
      if (body.active !== undefined) pr.active = body.active === "true";
      return json(res, 200, promoView(pr));
    }
    json(res, 404, { error: { message: `fake-stripe: no route ${req.method} ${p}` } });
  } catch (err) {
    json(res, 500, { error: { message: String(err) } });
  }
}).listen(PORT, () => console.log(`fake stripe :${PORT}`));
