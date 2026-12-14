"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/Toast";
import { api } from "@/lib/fetcher";
import { dollarsToCents, formatMoney } from "@/lib/money";
import type { Address, Order } from "@/lib/types";

type Action = "approve" | "retry" | "sync" | "cancel_fulfillment" | "release_hold";

const LABELS: Record<Action, string> = {
  approve: "Approve & send to production",
  retry: "Retry fulfillment",
  sync: "Sync from Printify",
  cancel_fulfillment: "Cancel fulfillment",
  release_hold: "Release hold",
};

export function OrderActions({ order }: { order: Order }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [refundOpen, setRefundOpen] = useState(false);

  async function run(action: Action) {
    if (action === "cancel_fulfillment" && !confirm("Cancel this order at Printify? This can't be undone. (Refund separately if needed.)")) return;
    setBusy(action);
    try {
      await api(`/api/admin/orders/${order.id}`, { method: "POST", json: { action } });
      toast(`${LABELS[action]}: done`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const paid = order.payment_status === "paid" || order.payment_status === "partially_refunded";
  const canApprove = paid && !order.submitted_at && ["awaiting_approval", "queued", "failed", "on_hold"].includes(order.fulfillment_status);
  const canRetry = paid && !order.submitted_at && ["failed", "queued", "submitting", "on_hold"].includes(order.fulfillment_status);
  const canCancel = !order.submitted_at && !["cancelled", "unfulfilled"].includes(order.fulfillment_status);
  const canRefund = Boolean(order.stripe_payment_intent_id) && order.refunded_cents < order.total_cents;

  return (
    <div className="flex flex-wrap gap-2">
      {canApprove && <Button variant="signal" loading={busy === "approve"} onClick={() => run("approve")}>{LABELS.approve}</Button>}
      {canRetry && <Button variant="secondary" loading={busy === "retry"} onClick={() => run("retry")}>{LABELS.retry}</Button>}
      {order.provider_order_id && <Button variant="secondary" loading={busy === "sync"} onClick={() => run("sync")}>{LABELS.sync}</Button>}
      {order.hold_for_approval && !order.submitted_at && order.provider_order_id && (
        <Button variant="ghost" loading={busy === "release_hold"} onClick={() => run("release_hold")}>{LABELS.release_hold}</Button>
      )}
      {canCancel && <Button variant="ghost" loading={busy === "cancel_fulfillment"} onClick={() => run("cancel_fulfillment")}>{LABELS.cancel_fulfillment}</Button>}
      {canRefund && <Button variant="danger" onClick={() => setRefundOpen(true)}>Refund…</Button>}
      <RefundDialog order={order} open={refundOpen} onClose={() => setRefundOpen(false)} onDone={() => { setRefundOpen(false); router.refresh(); }} />
    </div>
  );
}

function RefundDialog({ order, open, onClose, onDone }: { order: Order; open: boolean; onClose: () => void; onDone: () => void }) {
  const remaining = order.total_cents - order.refunded_cents;
  const [mode, setMode] = useState<"full" | "partial">("full");
  const [amount, setAmount] = useState((remaining / 100).toFixed(2));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const cents = mode === "full" ? remaining : Math.min(dollarsToCents(amount), remaining);

  async function submit() {
    if (cents <= 0) return toast.error("Enter an amount");
    if (!confirm(`Refund ${formatMoney(cents)} to the customer's card?`)) return;
    setBusy(true);
    try {
      await api(`/api/admin/orders/${order.id}`, { method: "POST", json: { action: "refund", amountCents: cents, reason: reason || undefined } });
      toast(`Refunded ${formatMoney(cents)}`);
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Refund order #${order.order_number}`}>
      <div className="space-y-4 p-5 text-sm">
        <p className="text-ash">Refundable: {formatMoney(remaining)}. A full refund also cancels the Printify order if it hasn&apos;t entered production yet.</p>
        <div className="flex gap-4">
          <label className="flex items-center gap-2"><input type="radio" className="accent-signal" checked={mode === "full"} onChange={() => setMode("full")} /> Full ({formatMoney(remaining)})</label>
          <label className="flex items-center gap-2"><input type="radio" className="accent-signal" checked={mode === "partial"} onChange={() => setMode("partial")} /> Partial</label>
        </div>
        {mode === "partial" && (
          <div>
            <Label htmlFor="refund-amount">Amount (USD)</Label>
            <Input id="refund-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
        )}
        <div>
          <Label htmlFor="refund-reason">Reason (internal)</Label>
          <Textarea id="refund-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. misprint, lost in transit" />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={submit}>Refund {formatMoney(cents)}</Button>
        </div>
      </div>
    </Modal>
  );
}

export function NoteEditor({ orderId, note }: { orderId: string; note: string | null }) {
  const [value, setValue] = useState(note ?? "");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await api(`/api/admin/orders/${orderId}`, { method: "POST", json: { action: "note", note: value } });
      toast("Note saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <Textarea value={value} onChange={(e) => setValue(e.target.value)} placeholder="Only visible to admins" aria-label="Internal note" />
      <Button size="sm" variant="secondary" loading={busy} onClick={save} disabled={value === (note ?? "")}>Save note</Button>
    </div>
  );
}

export function AddressEditor({ orderId, address }: { orderId: string; address: Address | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [a, setA] = useState<Address>(address ?? { first_name: "", last_name: "", country: "US", region: "", address1: "", address2: "", city: "", zip: "" });
  const [busy, setBusy] = useState(false);
  const field = (k: keyof Address, label: string) => (
    <div>
      <Label htmlFor={`addr-${k}`}>{label}</Label>
      <Input id={`addr-${k}`} value={(a[k] as string) ?? ""} onChange={(e) => setA({ ...a, [k]: k === "country" ? e.target.value.toUpperCase() : e.target.value })} />
    </div>
  );
  async function save() {
    setBusy(true);
    try {
      await api(`/api/admin/orders/${orderId}`, { method: "POST", json: { action: "update_address", address: a } });
      toast("Address updated. Retry fulfillment to submit it.");
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button onClick={() => setOpen(true)} className="label mt-2 text-ash hover:text-bone">Edit address</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Edit shipping address">
        <div className="grid grid-cols-2 gap-3 p-5">
          {field("first_name", "First name")}{field("last_name", "Last name")}
          <div className="col-span-2">{field("address1", "Address line 1")}</div>
          <div className="col-span-2">{field("address2", "Address line 2")}</div>
          {field("city", "City")}{field("region", "State / region")}
          {field("zip", "ZIP / postal code")}{field("country", "Country (2-letter)")}
          {field("phone", "Phone")}{field("email", "Email")}
          <div className="col-span-2 flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={busy} onClick={save}>Save address</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
