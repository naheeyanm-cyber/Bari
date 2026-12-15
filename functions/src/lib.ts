import { initializeApp, getApps } from "firebase-admin/app";
import { FieldValue, getFirestore, type DocumentData } from "firebase-admin/firestore";

if (!getApps().length) initializeApp();
export const db = getFirestore();
export const REGION = "asia-south1"; // Mumbai, closest Firebase region to Dhaka
export { FieldValue };

/* ------------------------------ formatting ------------------------------ */
const taka = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export const tk = (n: number | null | undefined) => "Tk " + taka.format(Math.round(Number(n ?? 0)));

const asDate = (d: string) => new Date(d + "T00:00:00Z");
export const monthName = (d: string) => asDate(d).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const shortDate = (d: string) => asDate(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const longDate = (d: string) => asDate(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Today's date in Dhaka as YYYY-MM-DD. */
export const todayDhaka = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

export function addDays(d: string, n: number): string {
  const t = asDate(d);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
export const firstOfMonth = (d: string) => d.slice(0, 7) + "-01";
export function lastOfMonth(d: string): string {
  const t = asDate(firstOfMonth(d));
  t.setUTCMonth(t.getUTCMonth() + 1);
  t.setUTCDate(0);
  return t.toISOString().slice(0, 10);
}
export const label = (s: string) => {
  const t = s.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/* ------------------------------ data access ------------------------------ */
export async function getData(path: string): Promise<(DocumentData & { id: string }) | null> {
  const snap = await db.doc(path).get();
  return snap.exists ? { id: snap.id, ...snap.data()! } : null;
}

export async function byLease(collection: string, leaseId: string) {
  const snap = await db.collection(collection).where("lease_id", "==", leaseId).get();
  return snap.docs;
}

/** Denormalised lease fields stored on bills, slips and requests for display. */
export function leaseRef(lease: DocumentData) {
  return {
    tenant_name: lease.tenant_name ?? "",
    tenant_phone: lease.tenant_phone ?? null,
    unit_label: lease.unit_label ?? "",
    building_name: lease.building_name ?? "",
    building_address: lease.building_address ?? "",
  };
}

export async function notify(userId: string | null | undefined, kind: string, title: string, body: string, link: string) {
  if (!userId) return;
  await db.collection("notifications").add({
    user_id: userId, kind, title, body, link, read_at: null, created_at: FieldValue.serverTimestamp(),
  });
}

/** Sequential numbers like BIL-2612-00043, safe under concurrent writes. */
export async function nextNumber(counter: "bill" | "slip", prefix: string, dateStr: string): Promise<string> {
  const ref = db.doc(`counters/${counter}`);
  const n = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const value = (snap.exists ? (snap.data()!.value as number) : 0) + 1;
    tx.set(ref, { value }, { merge: true });
    return value;
  });
  return `${prefix}-${dateStr.slice(2, 4)}${dateStr.slice(5, 7)}-${String(n).padStart(5, "0")}`;
}

/* ------------------------------ derived state ------------------------------ */
/** Recalculate a bill's paid amount and status from its payments. */
export async function recomputeInvoice(invoiceId: string | null | undefined) {
  if (!invoiceId) return;
  const inv = await getData(`invoices/${invoiceId}`);
  if (!inv) return;
  const pays = await db.collection("payments").where("invoice_id", "==", invoiceId).get();
  const paid = pays.docs.reduce((s, d) => s + Number(d.data().amount || 0), 0);
  const status = paid >= inv.total ? "paid" : paid > 0 ? "partial" : "unpaid";
  await db.doc(`invoices/${invoiceId}`).update({ amount_paid: paid, status });
  if (status === "paid") {
    // Utility bills rolled into this rent bill are settled with it
    const utils = await db.collection("utilities").where("invoice_id", "==", invoiceId).where("status", "==", "unpaid").get();
    const batch = db.batch();
    utils.docs.forEach((u) => batch.update(u.ref, { status: "paid", paid_on: todayDhaka() }));
    if (!utils.empty) await batch.commit();
  }
}

/** Recalculate the balances shown on a lease (due rent, advance held, next due date). */
export async function recomputeLease(leaseId: string) {
  const lease = await getData(`leases/${leaseId}`);
  if (!lease) return;
  const [invoices, payments, utilities, advance] = await Promise.all([
    byLease("invoices", leaseId), byLease("payments", leaseId), byLease("utilities", leaseId), byLease("advance", leaseId),
  ]);
  const billed = invoices.reduce((s, d) => s + Number(d.data().total || 0), 0);
  const paid = payments.reduce((s, d) => s + Number(d.data().amount || 0), 0);
  const loose = utilities.filter((d) => d.data().status === "unpaid" && !d.data().invoice_id).reduce((s, d) => s + Number(d.data().amount || 0), 0);
  const adv = advance.reduce((s, d) => s + (d.data().entry_type === "deposit" ? 1 : -1) * Number(d.data().amount || 0), 0);
  const next = invoices.filter((d) => d.data().status !== "paid").map((d) => d.data().due_date as string).sort()[0] ?? null;
  const summary = { total_billed: billed, total_paid: paid, due_balance: billed - paid + loose, advance_balance: adv, next_due_date: next };
  const changed = (Object.keys(summary) as (keyof typeof summary)[]).some((k) => lease[k] !== summary[k]);
  if (changed) await db.doc(`leases/${leaseId}`).update(summary);
}

export async function recomputeAmenityTaken(amenityId: string) {
  const snap = await db.collection("bookings").where("amenity_id", "==", amenityId).where("status", "==", "approved").get();
  await db.doc(`amenities/${amenityId}`).update({ taken: snap.size });
}

/**
 * Attach a lease to the tenant's account: set tenant_id on the lease and on every
 * bill, slip, advance entry and utility bill already recorded for it.
 */
export async function linkLeaseToTenant(leaseId: string, tenantId: string) {
  const lease = await getData(`leases/${leaseId}`);
  if (!lease || lease.tenant_id) return false;
  const batch = db.batch();
  batch.update(db.doc(`leases/${leaseId}`), { tenant_id: tenantId });
  if (lease.status !== "ended") {
    batch.update(db.doc(`units/${lease.unit_id}`), { current_tenant_id: tenantId });
    batch.update(db.doc(`users/${tenantId}`), { building_ids: FieldValue.arrayUnion(lease.building_id) });
  }
  for (const col of ["invoices", "payments", "advance", "utilities"]) {
    (await byLease(col, leaseId)).forEach((d) => batch.update(d.ref, { tenant_id: tenantId }));
  }
  await batch.commit();
  return true;
}
