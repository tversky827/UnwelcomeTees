"use client";

/**
 * Client analytics: first-party beacon (/api/events → our dashboards) plus
 * GA4 / Meta Pixel / TikTok Pixel when their IDs are configured.
 */
type EventType = "page_view" | "product_view" | "add_to_cart" | "begin_checkout" | "share" | "newsletter_signup";

export interface TrackProps {
  productId?: string | null;
  designId?: string | null;
  collectionId?: string | null;
  quantity?: number;
  valueCents?: number;
  name?: string;
  method?: string;
}

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
    ttq?: { track: (...args: unknown[]) => void; page: () => void };
  }
}

export function sessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = localStorage.getItem("uw_sid");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("uw_sid", id);
    }
    return id;
  } catch {
    return "anon";
  }
}

export function track(type: EventType, props: TrackProps = {}) {
  if (typeof window === "undefined") return;
  const payload = {
    type,
    sessionId: sessionId(),
    productId: props.productId ?? undefined,
    designId: props.designId ?? undefined,
    collectionId: props.collectionId ?? undefined,
    quantity: props.quantity,
    valueCents: props.valueCents,
    path: location.pathname,
    referrer: document.referrer ? document.referrer.slice(0, 500) : undefined,
  };
  const body = JSON.stringify(payload);
  try {
    if (!navigator.sendBeacon?.("/api/events", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/events", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } });
    }
  } catch {}

  const value = props.valueCents ? props.valueCents / 100 : undefined;
  const items = props.productId ? [{ item_id: props.productId, item_name: props.name, quantity: props.quantity ?? 1, price: value }] : undefined;
  switch (type) {
    case "product_view":
      window.gtag?.("event", "view_item", { currency: "USD", value, items });
      window.fbq?.("track", "ViewContent", { content_ids: [props.productId], content_type: "product", value, currency: "USD" });
      window.ttq?.track("ViewContent", { content_id: props.productId, value, currency: "USD" });
      break;
    case "add_to_cart":
      window.gtag?.("event", "add_to_cart", { currency: "USD", value, items });
      window.fbq?.("track", "AddToCart", { content_ids: [props.productId], content_type: "product", value, currency: "USD" });
      window.ttq?.track("AddToCart", { content_id: props.productId, value, currency: "USD" });
      break;
    case "begin_checkout":
      window.gtag?.("event", "begin_checkout", { currency: "USD", value });
      window.fbq?.("track", "InitiateCheckout", { value, currency: "USD" });
      window.ttq?.track("InitiateCheckout", { value, currency: "USD" });
      break;
    case "share":
      window.gtag?.("event", "share", { method: props.method, item_id: props.productId });
      break;
    case "newsletter_signup":
      window.gtag?.("event", "sign_up", { method: "newsletter" });
      window.fbq?.("track", "Lead");
      window.ttq?.track("Subscribe");
      break;
  }
}

export function trackPurchase(orderId: string, valueCents: number, items: { id: string; name: string; quantity: number; priceCents: number }[]) {
  const value = valueCents / 100;
  window.gtag?.("event", "purchase", {
    transaction_id: orderId, currency: "USD", value,
    items: items.map((i) => ({ item_id: i.id, item_name: i.name, quantity: i.quantity, price: i.priceCents / 100 })),
  });
  window.fbq?.("track", "Purchase", { value, currency: "USD", content_ids: items.map((i) => i.id), content_type: "product" }, { eventID: orderId });
  window.ttq?.track("CompletePayment", { value, currency: "USD", content_id: items[0]?.id });
}
