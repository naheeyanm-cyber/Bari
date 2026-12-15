import { HttpsError, onCall } from "firebase-functions/v2/https";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, addDays, db, firstOfMonth, getData, lastOfMonth, leaseRef, linkLeaseToTenant, nextNumber } from "./lib";

function requireAuth(auth: { uid: string } | undefined) {
  if (!auth) throw new HttpsError("unauthenticated", "Sign in first.");
  return auth.uid;
}

/**
 * Owner: create one rent bill per live lease for a month.
 * Pulls in unpaid utility bills up to that month and approved extras.
 * Document ids are leaseId_YYYYMM so a month can never be billed twice.
 */
export const generateMonthlyInvoices = onCall(async (req) => {
  const uid = requireAuth(req.auth);
  const me = await getData(`users/${uid}`);
  if (me?.role !== "owner") throw new HttpsError("permission-denied", "Only homeowners can create bills.");
  const raw = String(req.data?.period ?? "");
  if (!/^\d{4}-\d{2}(-\d{2})?$/.test(raw)) throw new HttpsError("invalid-argument", "period must be YYYY-MM or YYYY-MM-DD");
  const month = firstOfMonth(raw);
  const monthEnd = lastOfMonth(month);

  const leases = await db.collection("leases").where("owner_id", "==", uid).where("status", "in", ["active", "notice"]).get();
  let count = 0;
  for (const leaseDoc of leases.docs) {
    const lease = leaseDoc.data();
    const invRef = db.doc(`invoices/${leaseDoc.id}_${month.slice(0, 7).replace("-", "")}`);
    if ((await invRef.get()).exists) continue;

    const utils = (await db.collection("utilities").where("lease_id", "==", leaseDoc.id).where("status", "==", "unpaid").get())
      .docs.filter((u) => !u.data().invoice_id && u.data().period <= month);
    const bookings = (await db.collection("bookings").where("lease_id", "==", leaseDoc.id).where("status", "==", "approved").get())
      .docs.filter((b) => b.data().start_date <= monthEnd && (!b.data().end_date || b.data().end_date >= month));

    const rent = Number(lease.monthly_rent || 0);
    const service = Number(lease.service_charge || 0);
    const utilities = utils.reduce((s, u) => s + Number(u.data().amount || 0), 0);
    const extras = bookings.reduce((s, b) => s + Number(b.data().monthly_fee || 0), 0);

    const batch = db.batch();
    batch.create(invRef, {
      lease_id: leaseDoc.id, owner_id: uid, tenant_id: lease.tenant_id ?? null, ...leaseRef(lease),
      bill_no: await nextNumber("bill", "BIL", month), period: month,
      rent, service_charge: service, utilities, extras, adjustments: 0,
      total: rent + service + utilities + extras, amount_paid: 0, status: "unpaid",
      due_date: addDays(month, Number(lease.due_day || 5) - 1), notes: null, last_reminded: null,
      created_at: FieldValue.serverTimestamp(),
    });
    utils.forEach((u) => batch.update(u.ref, { invoice_id: invRef.id }));
    try {
      await batch.commit();
      count++;
    } catch (e) {
      // Another request created this bill at the same moment; skip it.
      if ((e as { code?: number }).code !== 6) throw e;
    }
  }
  return { count };
});

/** Tenant: households in my building, for tenant-vs-tenant complaints. Flat and name only. */
export const buildingNeighbors = onCall(async (req) => {
  const uid = requireAuth(req.auth);
  const mine = await db.collection("leases").where("tenant_id", "==", uid).where("status", "in", ["active", "notice"]).get();
  const buildingIds = [...new Set(mine.docs.map((d) => d.data().building_id as string))];
  const out: { lease_id: string; unit_label: string; tenant_name: string; building_id: string }[] = [];
  for (const b of buildingIds) {
    const leases = await db.collection("leases").where("building_id", "==", b).where("status", "in", ["active", "notice"]).get();
    leases.docs.filter((d) => d.data().tenant_id !== uid)
      .forEach((d) => out.push({ lease_id: d.id, unit_label: d.data().unit_label, tenant_name: d.data().tenant_name, building_id: b }));
  }
  return out.sort((a, b) => a.unit_label.localeCompare(b.unit_label));
});

/**
 * Tenant: link any lease the owner created with my email address.
 * Requires a verified email so nobody can claim someone else's lease.
 */
export const linkMyLeases = onCall(async (req) => {
  const uid = requireAuth(req.auth);
  const user = await getAuth().getUser(uid);
  if (!user.email) return { linked: 0, needsVerification: false };
  if (!user.emailVerified) return { linked: 0, needsVerification: true };
  const leases = await db.collection("leases").where("tenant_email", "==", user.email.toLowerCase()).where("tenant_id", "==", null).get();
  let linked = 0;
  for (const l of leases.docs) {
    if (l.data().status === "ended") continue;
    if (await linkLeaseToTenant(l.id, uid)) linked++;
  }
  return { linked, needsVerification: false };
});
