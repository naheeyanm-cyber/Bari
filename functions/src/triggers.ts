import { onDocumentCreated, onDocumentUpdated } from "firebase-functions/v2/firestore";
import * as logger from "firebase-functions/logger";
import { getAuth } from "firebase-admin/auth";
import {
  FieldValue, db, getData, label, leaseRef, linkLeaseToTenant, longDate, monthName, nextNumber, notify,
  recomputeAmenityTaken, recomputeInvoice, recomputeLease, shortDate, tk, todayDhaka,
} from "./lib";

/* --------------------------------- leases --------------------------------- */

/** New lease: copy unit and building details, link the tenant's account if it exists and is verified. */
export const onLeaseCreated = onDocumentCreated("leases/{id}", async (event) => {
  const lease = event.data?.data();
  if (!lease) return;
  const id = event.params.id;
  const unit = await getData(`units/${lease.unit_id}`);
  const building = unit ? await getData(`buildings/${unit.building_id}`) : null;
  if (!unit || !building || unit.owner_id !== lease.owner_id) {
    logger.warn("Lease does not match its unit owner, removing", { id });
    await db.doc(`leases/${id}`).delete();
    return;
  }
  await db.doc(`leases/${id}`).update({
    unit_label: unit.label,
    building_id: building.id,
    building_name: building.name,
    building_address: [building.address, building.area, building.city].filter(Boolean).join(", "),
    tenant_email: String(lease.tenant_email || "").trim().toLowerCase(),
  });

  const email = String(lease.tenant_email || "").trim().toLowerCase();
  const users = await db.collection("users").where("email", "==", email).limit(1).get();
  if (!users.empty) {
    const tenantId = users.docs[0].id;
    const authUser = await getAuth().getUser(tenantId).catch(() => null);
    // Only link to an account that has proved it owns this email address
    if (authUser?.emailVerified) await linkLeaseToTenant(id, tenantId);
  }
  await recomputeLease(id);
});

export const onLeaseUpdated = onDocumentUpdated("leases/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || before.status === after.status) return;
  if (after.status === "ended") {
    await db.doc(`units/${after.unit_id}`).update({ current_tenant_id: null });
    if (after.tenant_id) {
      const others = await db.collection("leases").where("tenant_id", "==", after.tenant_id).where("building_id", "==", after.building_id).get();
      const stillLiving = others.docs.some((d) => d.id !== event.params.id && d.data().status !== "ended");
      if (!stillLiving) await db.doc(`users/${after.tenant_id}`).update({ building_ids: FieldValue.arrayRemove(after.building_id) });
    }
  }
});

/* ---------------------------------- money --------------------------------- */

export const onInvoiceCreated = onDocumentCreated("invoices/{id}", async (event) => {
  const inv = event.data?.data();
  if (!inv) return;
  await recomputeLease(inv.lease_id);
  await notify(inv.tenant_id, "rent_bill", "New rent bill",
    `${monthName(inv.period)}: ${tk(inv.total)}, due ${shortDate(inv.due_date)}`, `/bills/${event.params.id}`);
});

/** Owner recorded a payment: number the slip, update the bill and balance, tell the tenant. */
export const onPaymentCreated = onDocumentCreated("payments/{id}", async (event) => {
  const pay = event.data?.data();
  if (!pay) return;
  const ref = db.doc(`payments/${event.params.id}`);
  const lease = await getData(`leases/${pay.lease_id}`);
  if (!lease || lease.owner_id !== pay.owner_id) {
    await ref.delete();
    return;
  }
  let invoiceId: string | null = pay.invoice_id ?? null;
  const inv = invoiceId ? await getData(`invoices/${invoiceId}`) : null;
  if (!inv || inv.lease_id !== pay.lease_id) invoiceId = null;

  const slipNo = await nextNumber("slip", "SLP", pay.paid_on);
  await ref.update({
    slip_no: slipNo,
    invoice_id: invoiceId,
    tenant_id: lease.tenant_id ?? null,
    bill_no: inv && invoiceId ? inv.bill_no : null,
    period: inv && invoiceId ? inv.period : null,
    ...leaseRef(lease),
  });
  await recomputeInvoice(invoiceId);
  await recomputeLease(pay.lease_id);
  await notify(lease.tenant_id, "rent_paid", "Payment received",
    `${tk(pay.amount)}${inv && invoiceId ? ` for ${monthName(inv.period)}` : ""}. Slip ${slipNo} is ready.`, `/slips/${event.params.id}`);
});

export const onAdvanceCreated = onDocumentCreated("advance/{id}", async (event) => {
  const a = event.data?.data();
  if (a) await recomputeLease(a.lease_id);
});

export const onUtilityCreated = onDocumentCreated("utilities/{id}", async (event) => {
  const u = event.data?.data();
  if (!u) return;
  const lease = await getData(`leases/${u.lease_id}`);
  if (lease) await event.data!.ref.update({ unit_label: lease.unit_label, tenant_name: lease.tenant_name });
  await recomputeLease(u.lease_id);
  await notify(u.tenant_id, "utility", "Utility bill added", `${label(u.kind)} ${monthName(u.period)}: ${tk(u.amount)}`, "/bills?tab=utilities");
});

export const onUtilityUpdated = onDocumentUpdated("utilities/{id}", async (event) => {
  const after = event.data?.after.data();
  if (after && event.data?.before.data().status !== after.status) await recomputeLease(after.lease_id);
});

/* ---------------------------------- extras -------------------------------- */

export const onBookingCreated = onDocumentCreated("bookings/{id}", async (event) => {
  const b = event.data?.data();
  if (!b) return;
  const [amenity, lease] = await Promise.all([getData(`amenities/${b.amenity_id}`), getData(`leases/${b.lease_id}`)]);
  if (!amenity || !lease) return;
  await event.data!.ref.update({
    amenity_name: amenity.name, amenity_kind: amenity.kind, monthly_fee: amenity.monthly_fee,
    tenant_name: lease.tenant_name, unit_label: lease.unit_label,
  });
  await notify(b.owner_id, "booking", "Extra requested", `${amenity.name}, Flat ${lease.unit_label}`, "/requests?tab=bookings");
});

export const onBookingUpdated = onDocumentUpdated("bookings/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || before.status === after.status) return;
  await recomputeAmenityTaken(after.amenity_id);
  if (after.status === "approved" || after.status === "declined") {
    await notify(after.tenant_id, "booking", `${after.amenity_name} ${after.status}`, after.note ?? "", "/extras");
  }
});

/* --------------------------------- problems ------------------------------- */

export const onMaintenanceCreated = onDocumentCreated("maintenance/{id}", async (event) => {
  const m = event.data?.data();
  if (!m) return;
  const lease = await getData(`leases/${m.lease_id}`);
  if (lease) await event.data!.ref.update({ tenant_name: lease.tenant_name, unit_label: lease.unit_label });
  await notify(m.owner_id, "maintenance", m.priority === "urgent" ? "Urgent problem reported" : "Problem reported",
    `${m.title}${lease ? `, Flat ${lease.unit_label}` : ""}`, "/requests?tab=problems");
});

export const onMaintenanceUpdated = onDocumentUpdated("maintenance/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  const statusChanged = before.status !== after.status;
  const noteChanged = (before.owner_note ?? "") !== (after.owner_note ?? "");
  // A reply without a status change is still news for the tenant
  if (!statusChanged && !noteChanged) return;
  if (statusChanged && after.status === "resolved") await event.data!.after.ref.update({ resolved_at: FieldValue.serverTimestamp() });
  await notify(after.raised_by, "maintenance",
    statusChanged ? `Problem ${label(after.status).toLowerCase()}` : "Owner replied about your problem",
    `${after.title}${after.owner_note ? `: ${after.owner_note}` : ""}`, "/requests?tab=problems");
});

/* -------------------------------- complaints ------------------------------ */

/** Fill the "filed by" and "about" labels and work out who should be told. */
export const onComplaintCreated = onDocumentCreated("complaints/{id}", async (event) => {
  const c = event.data?.data();
  if (!c) return;
  let filer = "Owner";
  let against = "";
  let againstTenant: string | null = null;

  if (c.kind !== "owner_vs_tenant" && c.filer_lease_id) {
    const fl = await getData(`leases/${c.filer_lease_id}`);
    filer = fl ? `${fl.tenant_name}, ${fl.unit_label}` : "Tenant";
  }
  if (c.kind === "against_guard" && c.against_guard_id) {
    const g = await getData(`guards/${c.against_guard_id}`);
    if (!g || g.building_id !== c.building_id) { await event.data!.ref.delete(); return; }
    against = `${g.full_name} (${g.shift} guard)`;
  } else if (c.against_lease_id) {
    const al = await getData(`leases/${c.against_lease_id}`);
    if (!al || al.building_id !== c.building_id) { await event.data!.ref.delete(); return; }
    // A tenant filing about a neighbour only learns the flat number
    against = c.kind === "tenant_vs_tenant" ? `Flat ${al.unit_label}` : `${al.tenant_name}, ${al.unit_label}`;
    againstTenant = c.kind === "owner_vs_tenant" ? al.tenant_id ?? null : null;
  }
  await event.data!.ref.update({ filer_label: filer, against_label: against, against_tenant_id: againstTenant });

  if (c.kind === "owner_vs_tenant") {
    await notify(againstTenant, "complaint", "Notice from your owner", c.subject, "/requests?tab=complaints");
  } else {
    await notify(c.owner_id, "complaint", c.kind === "against_guard" ? "Complaint against a guard" : "Complaint between tenants",
      c.subject, "/requests?tab=complaints");
  }
});

export const onComplaintUpdated = onDocumentUpdated("complaints/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after || after.filed_by === after.owner_id) return;
  const statusChanged = before.status !== after.status;
  if (!statusChanged && (before.resolution ?? "") === (after.resolution ?? "")) return;
  await notify(after.filed_by, "complaint", statusChanged ? `Complaint ${after.status}` : "Owner replied about your complaint",
    `${after.subject}${after.resolution ? `: ${after.resolution}` : ""}`, "/requests?tab=complaints");
});

/* --------------------------------- move-out ------------------------------- */

export const onMoveOutCreated = onDocumentCreated("move_outs/{id}", async (event) => {
  const m = event.data?.data();
  if (!m) return;
  const lease = await getData(`leases/${m.lease_id}`);
  if (!lease) return;
  await event.data!.ref.update({ tenant_name: lease.tenant_name, unit_label: lease.unit_label });
  await db.doc(`leases/${m.lease_id}`).update({ status: "notice", notice_date: todayDhaka(), move_out_date: m.planned_date });
  await notify(m.owner_id, "move_out", "Tenant wants to leave",
    `${lease.tenant_name} (${lease.unit_label}) plans to move out on ${longDate(m.planned_date)}`, "/requests?tab=moveouts");
});

export const onMoveOutUpdated = onDocumentUpdated("move_outs/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  if (before.status === after.status) {
    if ((before.owner_note ?? "") !== (after.owner_note ?? "") && after.owner_note) {
      await notify(after.tenant_id, "move_out", "Owner replied about your move-out", after.owner_note, "/lease");
    }
    return;
  }
  if (after.status === "withdrawn") {
    const lease = await getData(`leases/${after.lease_id}`);
    if (lease?.status === "notice") await db.doc(`leases/${after.lease_id}`).update({ status: "active", notice_date: null, move_out_date: null });
    await notify(after.owner_id, "move_out", "Move-out notice withdrawn", `${after.tenant_name} is staying.`, "/requests?tab=moveouts");
  } else if (after.status === "acknowledged") {
    await notify(after.tenant_id, "move_out", "Move-out notice acknowledged", after.owner_note || "Your owner has seen your notice.", "/lease");
  }
});

/* ----------------------------- purchase offers ---------------------------- */

export const onInquiryCreated = onDocumentCreated("inquiries/{id}", async (event) => {
  const i = event.data?.data();
  if (!i) return;
  const [unit, lease] = await Promise.all([getData(`units/${i.unit_id}`), getData(`leases/${i.lease_id}`)]);
  await event.data!.ref.update({ unit_label: unit?.label ?? "", asking_price: unit?.asking_price ?? null, tenant_name: lease?.tenant_name ?? "" });
  await notify(i.owner_id, "purchase", `Offer to buy ${unit?.label ?? "a flat"}`,
    i.offer_amount ? `Offer ${tk(i.offer_amount)}` : "Your tenant wants to discuss buying this flat", "/requests?tab=offers");
});

export const onInquiryUpdated = onDocumentUpdated("inquiries/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  const statusChanged = before.status !== after.status;
  if (!statusChanged && (before.owner_reply ?? "") === (after.owner_reply ?? "")) return;
  await notify(after.tenant_id, "purchase", statusChanged ? `Purchase request ${after.status}` : "Owner replied about buying the flat",
    after.owner_reply ?? "", "/lease");
});
