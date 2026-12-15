/*
  In-memory implementation of the same API, used for the public demo and
  for local development before Firebase is connected. It mimics the
  database triggers (bill numbering, invoice status, notifications) so the
  demo behaves like the real thing. Nothing here is persisted.
*/
import type { Api } from "./api.firebase";
import type { NewAmenity, NewComplaint, NewGuard, NewInquiry, NewLease, NewMaintenance, NewPayment, NewUnit, NewUtility } from "./api.types";
import { addDays, firstOfMonth, today } from "./format";
import type {
  AdvanceEntry, AdvanceType, Amenity, AppNotification, Booking, BookingStatus, Building, Complaint,
  ComplaintStatus, Guard, Inquiry, InquiryStatus, Invoice, IssueStatus, Lease, LeaseRef, LeaseSummary,
  Maintenance, MoveOut, NoticeStatus, Payment, Profile, Role, Unit, UtilityBill,
} from "./types";

type Row<T> = T & { id: string };
type RawInvoice = Omit<Invoice, keyof LeaseRef | "total"> & { total?: number };
type RawPayment = Omit<Payment, keyof LeaseRef | "bill_no" | "period">;
type RawUtility = Omit<UtilityBill, "unit_label" | "tenant_name">;
type RawAmenity = Omit<Amenity, "taken">;
type RawBooking = Omit<Booking, "amenity_name" | "amenity_kind" | "monthly_fee" | "tenant_name" | "unit_label">;
type RawMaint = Omit<Maintenance, "tenant_name" | "unit_label">;
type RawMoveOut = Omit<MoveOut, "tenant_name" | "unit_label">;
type RawInquiry = Omit<Inquiry, "tenant_name" | "unit_label" | "asking_price">;
type RawNotif = AppNotification & { user_id: string };

const OWNER = "u-owner";
const ME_TENANT = "u-nusrat";
let seq = 100;
const id = (p: string) => `${p}-${++seq}`;
const now = () => new Date().toISOString();
const delay = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 140));

/* ------------------------------- seed -------------------------------- */
const profiles: Profile[] = [
  { id: OWNER, full_name: "Rafiqul Islam", phone: "+880 1711-482903", email: "rafiq@shapla.bd", role: "owner" },
  { id: ME_TENANT, full_name: "Nusrat Jahan", phone: "+880 1819-264417", email: "nusrat.jahan@gmail.com", role: "tenant" },
];

const buildings: Building[] = [
  { id: "b1", owner_id: OWNER, name: "Shapla Residency", address: "House 12, Road 7", area: "Dhanmondi", city: "Dhaka" },
];

const units: Unit[] = [
  { id: "u2a", building_id: "b1", label: "2A", floor: 2, bedrooms: 3, size_sqft: 1350, base_rent: 22000, service_charge: 3000, is_for_sale: false, asking_price: null },
  { id: "u2b", building_id: "b1", label: "2B", floor: 2, bedrooms: 3, size_sqft: 1420, base_rent: 23500, service_charge: 3000, is_for_sale: false, asking_price: null },
  { id: "u3a", building_id: "b1", label: "3A", floor: 3, bedrooms: 3, size_sqft: 1350, base_rent: 25000, service_charge: 3000, is_for_sale: false, asking_price: null },
  { id: "u3b", building_id: "b1", label: "3B", floor: 3, bedrooms: 3, size_sqft: 1420, base_rent: 25000, service_charge: 3000, is_for_sale: false, asking_price: null },
  { id: "u4a", building_id: "b1", label: "4A", floor: 4, bedrooms: 3, size_sqft: 1350, base_rent: 28000, service_charge: 3000, is_for_sale: false, asking_price: null },
  { id: "u4b", building_id: "b1", label: "4B", floor: 4, bedrooms: 3, size_sqft: 1420, base_rent: 28000, service_charge: 3000, is_for_sale: true, asking_price: 16500000 },
  { id: "u5a", building_id: "b1", label: "5A", floor: 5, bedrooms: 4, size_sqft: 1680, base_rent: 34000, service_charge: 3500, is_for_sale: false, asking_price: null },
];

// Landlords in Dhaka bill a month ahead; after the 20th the "current" bill is next month's.
const ahead = new Date().getDate() > 20 ? 1 : 0;
const m0 = firstOfMonth(ahead), m1 = firstOfMonth(ahead - 1), m2 = firstOfMonth(ahead - 2);
const notAfterToday = (d: string) => (d > today() ? addDays(today(), -1) : d);

const leases: Row<Lease>[] = [
  { id: "l4b", unit_id: "u4b", tenant_id: ME_TENANT, tenant_name: "Nusrat Jahan", tenant_email: "nusrat.jahan@gmail.com", tenant_phone: "+880 1819-264417", start_date: "2025-03-01", end_date: null, monthly_rent: 28000, service_charge: 3000, due_day: 7, status: "active", notice_date: null, move_out_date: null },
  { id: "l2a", unit_id: "u2a", tenant_id: "t-tanvir", tenant_name: "Tanvir Ahmed", tenant_email: "tanvir.ahmed@outlook.com", tenant_phone: "+880 1552-309718", start_date: "2024-01-01", end_date: null, monthly_rent: 22000, service_charge: 3000, due_day: 5, status: "active", notice_date: null, move_out_date: null },
  { id: "l2b", unit_id: "u2b", tenant_id: "t-farhana", tenant_name: "Farhana Akter", tenant_email: "farhana.akter@yahoo.com", tenant_phone: "+880 1677-845120", start_date: "2025-07-01", end_date: null, monthly_rent: 23500, service_charge: 3000, due_day: 5, status: "active", notice_date: null, move_out_date: null },
  { id: "l3a", unit_id: "u3a", tenant_id: "t-mahmud", tenant_name: "Mahmudul Hasan", tenant_email: "mahmud.hasan@gmail.com", tenant_phone: "+880 1913-570264", start_date: "2023-09-01", end_date: null, monthly_rent: 25000, service_charge: 3000, due_day: 5, status: "notice", notice_date: addDays(today(), -6), move_out_date: addDays(m0, 61) },
  { id: "l3b", unit_id: "u3b", tenant_id: "t-shahriar", tenant_name: "Shahriar Kabir", tenant_email: "s.kabir@gmail.com", tenant_phone: "+880 1730-118846", start_date: "2025-01-01", end_date: null, monthly_rent: 25000, service_charge: 3000, due_day: 5, status: "active", notice_date: null, move_out_date: null },
  { id: "l4a", unit_id: "u4a", tenant_id: "t-sumaiya", tenant_name: "Sumaiya Rahman", tenant_email: "sumaiya.r@gmail.com", tenant_phone: "+880 1841-602935", start_date: "2024-06-01", end_date: null, monthly_rent: 28000, service_charge: 3000, due_day: 5, status: "active", notice_date: null, move_out_date: null },
];

const advance: Row<AdvanceEntry>[] = [
  { id: "a1", lease_id: "l4b", entry_type: "deposit", amount: 56000, note: "Two months advance at move-in", entry_date: "2025-02-24" },
  { id: "a2", lease_id: "l4b", entry_type: "deduction", amount: 4500, note: "Broken kitchen window glass", entry_date: "2026-04-12" },
  { id: "a3", lease_id: "l2a", entry_type: "deposit", amount: 44000, note: "Two months advance", entry_date: "2023-12-20" },
  { id: "a4", lease_id: "l2b", entry_type: "deposit", amount: 47000, note: "Two months advance", entry_date: "2025-06-25" },
  { id: "a5", lease_id: "l3a", entry_type: "deposit", amount: 50000, note: "Two months advance", entry_date: "2023-08-22" },
  { id: "a6", lease_id: "l3b", entry_type: "deposit", amount: 25000, note: "One month advance", entry_date: "2024-12-28" },
  { id: "a7", lease_id: "l4a", entry_type: "deposit", amount: 56000, note: "Two months advance", entry_date: "2024-05-27" },
];

const amenities: RawAmenity[] = [
  { id: "am1", building_id: "b1", name: "Garage slot G-1", kind: "garage", monthly_fee: 3500, capacity: 1, description: "Covered, ground floor, next to the lift", is_active: true },
  { id: "am2", building_id: "b1", name: "Garage slot G-2", kind: "garage", monthly_fee: 3500, capacity: 1, description: "Covered, ground floor", is_active: true },
  { id: "am3", building_id: "b1", name: "Garage slot G-3", kind: "garage", monthly_fee: 3000, capacity: 1, description: "Open bay by the gate", is_active: true },
  { id: "am4", building_id: "b1", name: "Bike parking", kind: "bike_parking", monthly_fee: 800, capacity: 6, description: "Motorcycle or bicycle, under the stairs", is_active: true },
  { id: "am5", building_id: "b1", name: "Generator line", kind: "generator", monthly_fee: 1500, capacity: 7, description: "Backup for lights, fans and fridge during load shedding", is_active: true },
  { id: "am6", building_id: "b1", name: "Storage room S-1", kind: "storage", monthly_fee: 1200, capacity: 1, description: "Lockable, 40 sq ft, basement", is_active: true },
];

const bookings: RawBooking[] = [
  { id: "bk1", amenity_id: "am1", lease_id: "l4a", tenant_id: "t-sumaiya", start_date: "2024-06-01", end_date: null, status: "approved", note: null, created_at: "2024-05-28T10:00:00Z" },
  { id: "bk2", amenity_id: "am2", lease_id: "l3b", tenant_id: "t-shahriar", start_date: "2025-01-01", end_date: null, status: "approved", note: null, created_at: "2024-12-30T10:00:00Z" },
  { id: "bk3", amenity_id: "am5", lease_id: "l4b", tenant_id: ME_TENANT, start_date: "2025-03-01", end_date: null, status: "approved", note: null, created_at: "2025-02-25T10:00:00Z" },
  { id: "bk4", amenity_id: "am4", lease_id: "l2a", tenant_id: "t-tanvir", start_date: m0, end_date: null, status: "requested", note: "For my Yamaha FZ", created_at: addDays(today(), -1) + "T09:12:00Z" },
];

const guards: Guard[] = [
  { id: "g1", building_id: "b1", full_name: "Abdul Karim", phone: "+880 1923-447810", shift: "night", is_active: true },
  { id: "g2", building_id: "b1", full_name: "Jamal Uddin", phone: "+880 1612-905338", shift: "day", is_active: true },
];

const invoices: RawInvoice[] = [];
const payments: RawPayment[] = [];
const utilities: RawUtility[] = [];
let billSeq = 40, slipSeq = 112;

function billNo(period: string) { return `BIL-${period.slice(2, 4)}${period.slice(5, 7)}-${String(++billSeq).padStart(5, "0")}`; }
function slipNo(d: string) { return `SLP-${d.slice(2, 4)}${d.slice(5, 7)}-${String(++slipSeq).padStart(5, "0")}`; }
const extrasFor = (leaseId: string) => bookings.filter((b) => b.lease_id === leaseId && b.status === "approved")
  .reduce((s, b) => s + (amenities.find((a) => a.id === b.amenity_id)?.monthly_fee ?? 0), 0);

// Three months of history per lease
for (const l of leases) {
  for (const p of [m2, m1, m0]) {
    const utilAmt = l.id === "l4b" && p === m0 ? 1080 : 0;
    const inv: RawInvoice = {
      id: id("inv"), lease_id: l.id, bill_no: billNo(p), period: p, rent: l.monthly_rent, service_charge: l.service_charge,
      utilities: utilAmt, extras: extrasFor(l.id), adjustments: 0, amount_paid: 0, status: "unpaid",
      due_date: addDays(p, l.due_day - 1), notes: null, created_at: notAfterToday(p) + "T08:00:00Z",
    };
    invoices.push(inv);
    const total = inv.rent + inv.service_charge + inv.utilities + inv.extras;
    const overdueTenant = l.id === "l3b" && p !== m2;
    const currentUnpaid = p === m0 && ["l4b", "l3a", "l4a"].includes(l.id);
    if (overdueTenant || currentUnpaid) continue;
    const partial = l.id === "l2b" && p === m0;
    const paidOn = notAfterToday(addDays(p, Math.min(l.due_day - 1, 3)));
    const methods = ["bkash", "bank", "cash", "nagad"] as const;
    payments.push({
      id: id("pay"), lease_id: l.id, invoice_id: inv.id, slip_no: slipNo(paidOn), amount: partial ? 15000 : total,
      method: methods[(l.id.charCodeAt(1) + p.charCodeAt(6)) % methods.length],
      reference: partial ? "8KD27XQ1PL" : null, paid_on: paidOn, note: null, created_at: paidOn + "T11:20:00Z",
    });
  }
}
utilities.push(
  { id: "ut1", lease_id: "l4b", kind: "gas", period: m0, amount: 1080, due_date: null, status: "unpaid", paid_on: null, reference: "Titas 4B-0917", invoice_id: invoices.find((i) => i.lease_id === "l4b" && i.period === m0)!.id },
  { id: "ut2", lease_id: "l4b", kind: "electricity", period: m1, amount: 2340, due_date: addDays(m1, 19), status: "paid", paid_on: notAfterToday(addDays(m1, 14)), reference: "DESCO 0451 8820 13", invoice_id: null },
  { id: "ut3", lease_id: "l4b", kind: "water", period: m0, amount: 650, due_date: addDays(m0, 19), status: "unpaid", paid_on: null, reference: "WASA DH-77104", invoice_id: null },
  { id: "ut4", lease_id: "l4b", kind: "internet", period: m0, amount: 1200, due_date: addDays(m0, 9), status: "paid", paid_on: notAfterToday(addDays(m0, 2)), reference: "Link3 ID 552091", invoice_id: null },
  { id: "ut5", lease_id: "l3b", kind: "electricity", period: m1, amount: 2875, due_date: addDays(m1, 19), status: "unpaid", paid_on: null, reference: "DESCO 0451 8820 19", invoice_id: null },
  { id: "ut6", lease_id: "l2a", kind: "water", period: m0, amount: 600, due_date: addDays(m0, 19), status: "paid", paid_on: notAfterToday(addDays(m0, 4)), reference: null, invoice_id: null },
);

const maintenance: RawMaint[] = [
  { id: "mt1", lease_id: "l4b", raised_by: ME_TENANT, category: "electrical", title: "Bathroom geyser not heating", details: "Switch light comes on but water stays cold since Sunday.", priority: "normal", status: "in_progress", owner_note: "Electrician booked for Thursday morning", created_at: addDays(today(), -4) + "T07:40:00Z" },
  { id: "mt2", lease_id: "l2a", raised_by: "t-tanvir", category: "lift", title: "Lift stops between 3rd and 4th floor", details: "Happened twice today, doors open on the wall.", priority: "urgent", status: "open", owner_note: null, created_at: addDays(today(), -1) + "T18:05:00Z" },
  { id: "mt3", lease_id: "l4b", raised_by: ME_TENANT, category: "plumbing", title: "Kitchen sink leaking under the cabinet", details: null, priority: "normal", status: "resolved", owner_note: "Pipe joint replaced", created_at: addDays(today(), -38) + "T10:10:00Z" },
];

const complaints: Complaint[] = [
  { id: "c1", building_id: "b1", kind: "tenant_vs_tenant", filed_by: ME_TENANT, filer_lease_id: "l4b", against_lease_id: "l3b", against_guard_id: null, subject: "Car parked across my generator line access", details: "Third time this month. The panel cannot be reached.", status: "open", resolution: null, created_at: addDays(today(), -2) + "T21:30:00Z", filer_label: "Nusrat Jahan, 4B", against_label: "Flat 3B" },
  { id: "c2", building_id: "b1", kind: "against_guard", filed_by: ME_TENANT, filer_lease_id: "l4b", against_lease_id: null, against_guard_id: "g1", subject: "Main gate left open after midnight", details: null, status: "reviewing", resolution: null, created_at: addDays(today(), -9) + "T08:00:00Z", filer_label: "Nusrat Jahan, 4B", against_label: "Abdul Karim (night guard)" },
  { id: "c3", building_id: "b1", kind: "owner_vs_tenant", filed_by: OWNER, filer_lease_id: null, against_lease_id: "l3b", against_guard_id: null, subject: "Rent for two months is outstanding", details: "Please clear the balance or call me to agree a date.", status: "open", resolution: null, created_at: addDays(today(), -3) + "T12:00:00Z", filer_label: "Owner", against_label: "Shahriar Kabir, 3B" },
  { id: "c4", building_id: "b1", kind: "tenant_vs_tenant", filed_by: "t-sumaiya", filer_lease_id: "l4a", against_lease_id: "l2b", against_guard_id: null, subject: "Garbage bags left on the stairs", details: null, status: "resolved", resolution: "Spoke to 2B, sorted", created_at: addDays(today(), -20) + "T09:00:00Z", filer_label: "Sumaiya Rahman, 4A", against_label: "Flat 2B" },
];

const moveOuts: RawMoveOut[] = [
  { id: "mo1", lease_id: "l3a", tenant_id: "t-mahmud", planned_date: addDays(m0, 61), reason: "Transferred to the Chattogram office", status: "submitted", owner_note: null, created_at: addDays(today(), -6) + "T10:00:00Z" },
];

const inquiries: RawInquiry[] = [
  { id: "pi1", unit_id: "u2a", lease_id: "l2a", tenant_id: "t-tanvir", offer_amount: 12500000, payment_plan: "bank_loan", message: "We love the flat and would like to own it. Pre-approved with a bank.", status: "discussing", owner_reply: "Open to talk. Let's meet after Friday prayers.", created_at: addDays(today(), -12) + "T15:00:00Z" },
];

const notifications: RawNotif[] = [
  { id: "n1", user_id: OWNER, kind: "maintenance", title: "Urgent problem reported", body: "Lift stops between 3rd and 4th floor", link: "/requests?tab=problems", read_at: null, created_at: addDays(today(), -1) + "T18:05:00Z" },
  { id: "n2", user_id: OWNER, kind: "booking", title: "Extra requested", body: "Bike parking, Flat 2A", link: "/requests?tab=bookings", read_at: null, created_at: addDays(today(), -1) + "T09:12:00Z" },
  { id: "n3", user_id: OWNER, kind: "complaint", title: "Complaint between tenants", body: "Car parked across my generator line access", link: "/requests?tab=complaints", read_at: null, created_at: addDays(today(), -2) + "T21:30:00Z" },
  { id: "n4", user_id: OWNER, kind: "move_out", title: "Tenant wants to leave", body: "Mahmudul Hasan (3A) gave notice", link: "/requests?tab=moveouts", read_at: addDays(today(), -5) + "T08:00:00Z", created_at: addDays(today(), -6) + "T10:00:00Z" },
  { id: "n5", user_id: ME_TENANT, kind: "rent_bill", title: "New rent bill", body: "Your bill for this month is ready", link: "/bills", read_at: null, created_at: notAfterToday(m0) + "T08:00:00Z" },
  { id: "n6", user_id: ME_TENANT, kind: "maintenance", title: "Problem in progress", body: "Bathroom geyser not heating: Electrician booked for Thursday morning", link: "/requests?tab=problems", read_at: null, created_at: addDays(today(), -3) + "T12:00:00Z" },
  { id: "n7", user_id: ME_TENANT, kind: "rent_paid", title: "Payment received", body: "Last month's rent is settled. Your slip is ready.", link: "/bills?tab=slips", read_at: notAfterToday(addDays(m1, 5)) + "T08:00:00Z", created_at: notAfterToday(addDays(m1, 3)) + "T11:20:00Z" },
];

// recompute paid amounts
invoices.forEach(refreshInvoice);

/* ------------------------------ helpers ------------------------------ */
let me: Profile | null = null;
const listeners = new Set<(n: AppNotification) => void>();

function refreshInvoice(inv: RawInvoice) {
  inv.total = inv.rent + inv.service_charge + inv.utilities + inv.extras + inv.adjustments;
  inv.amount_paid = payments.filter((p) => p.invoice_id === inv.id).reduce((s, p) => s + p.amount, 0);
  inv.status = inv.amount_paid >= inv.total ? "paid" : inv.amount_paid > 0 ? "partial" : "unpaid";
  if (inv.status === "paid") utilities.filter((u) => u.invoice_id === inv.id).forEach((u) => { u.status = "paid"; u.paid_on ??= today(); });
}

function notify(userId: string | null, kind: string, title: string, body: string, link: string) {
  if (!userId) return;
  const n: RawNotif = { id: id("n"), user_id: userId, kind, title, body, link, read_at: null, created_at: now() };
  notifications.unshift(n);
  if (me?.id === userId) listeners.forEach((fn) => fn(n));
}

function need(): Profile {
  if (!me) throw new Error("Not signed in");
  return me;
}
const isOwner = () => need().role === "owner";
const myLeaseIds = () => leases.filter((l) => isOwner() || l.tenant_id === need().id).map((l) => l.id);
const visible = <T extends { lease_id: string | null }>(rows: T[]) => { const ids = myLeaseIds(); return rows.filter((r) => r.lease_id && ids.includes(r.lease_id)); };

function leaseRef(leaseId: string): LeaseRef {
  const l = leases.find((x) => x.id === leaseId)!;
  const u = units.find((x) => x.id === l.unit_id)!;
  const b = buildings.find((x) => x.id === u.building_id)!;
  return { tenant_name: l.tenant_name, tenant_phone: l.tenant_phone, unit_label: u.label, building_name: b.name, building_address: [b.address, b.area, b.city].filter(Boolean).join(", ") };
}

function summary(l: Lease): LeaseSummary {
  const u = units.find((x) => x.id === l.unit_id)!;
  const b = buildings.find((x) => x.id === u.building_id)!;
  const inv = invoices.filter((i) => i.lease_id === l.id);
  const billed = inv.reduce((s, i) => s + (i.total ?? 0), 0);
  const paid = payments.filter((p) => p.lease_id === l.id).reduce((s, p) => s + p.amount, 0);
  const looseUtil = utilities.filter((x) => x.lease_id === l.id && x.status === "unpaid" && !x.invoice_id).reduce((s, x) => s + x.amount, 0);
  const adv = advance.filter((a) => a.lease_id === l.id).reduce((s, a) => s + (a.entry_type === "deposit" ? a.amount : -a.amount), 0);
  const next = inv.filter((i) => i.status !== "paid").map((i) => i.due_date).sort()[0] ?? null;
  return { ...l, unit_label: u.label, building_id: b.id, building_name: b.name, owner_id: b.owner_id, total_billed: billed, total_paid: paid, due_balance: billed - paid + looseUtil, advance_balance: adv, next_due_date: next };
}

const fullInvoice = (i: RawInvoice): Invoice => ({ ...(i as Invoice), ...leaseRef(i.lease_id) });
const fullPayment = (p: RawPayment): Payment => {
  const inv = invoices.find((i) => i.id === p.invoice_id);
  return { ...p, ...leaseRef(p.lease_id), bill_no: inv?.bill_no ?? null, period: inv?.period ?? null };
};
const leaseOwner = (leaseId: string) => {
  const l = leases.find((x) => x.id === leaseId)!;
  return buildings.find((b) => b.id === units.find((u) => u.id === l.unit_id)!.building_id)!.owner_id;
};
const tenantOf = (leaseId: string | null) => leases.find((l) => l.id === leaseId)?.tenant_id ?? null;

/* -------------------------------- API -------------------------------- */
export const demoApi: Api = {
  async currentProfile() { return delay(me); },
  async signIn() { throw new Error("Demo mode: use the demo buttons"); },
  async signUp() { throw new Error("Demo mode: connect Firebase to create accounts"); return { needsConfirmation: false }; },
  async signOut() { me = null; },
  async checkLink() { return delay({ linked: 0, needsVerification: false }); },
  async resendVerification() { await delay(null); },

  async leases() {
    const ids = myLeaseIds();
    return delay(leases.filter((l) => ids.includes(l.id)).map(summary).sort((a, b) => a.unit_label.localeCompare(b.unit_label)));
  },
  async lease(leaseId) {
    const l = leases.find((x) => x.id === leaseId && myLeaseIds().includes(x.id));
    if (!l) throw new Error("Lease not found");
    return delay(summary(l));
  },
  async addLease(input: NewLease) {
    const { advance: adv, ...row } = input;
    const lease: Row<Lease> = { id: id("l"), tenant_id: null, tenant_phone: row.tenant_phone ?? null, end_date: null, status: "active", notice_date: null, move_out_date: null, ...row };
    leases.push(lease);
    if (adv) advance.push({ id: id("a"), lease_id: lease.id, entry_type: "deposit", amount: adv, note: "Advance at move-in", entry_date: today() });
    return delay(lease.id);
  },
  async endLease(leaseId) {
    const l = leases.find((x) => x.id === leaseId)!;
    l.status = "ended"; l.end_date = today();
    await delay(null);
  },

  async invoices(leaseId) {
    return delay(visible(invoices).filter((i) => !leaseId || i.lease_id === leaseId)
      .sort((a, b) => b.period.localeCompare(a.period) || a.bill_no.localeCompare(b.bill_no)).map(fullInvoice));
  },
  async invoice(invoiceId) {
    const inv = visible(invoices).find((i) => i.id === invoiceId);
    if (!inv) throw new Error("Bill not found");
    const utils = utilities.filter((u) => u.invoice_id === invoiceId).map((u) => ({ ...u, ...leaseRef(u.lease_id) }));
    return delay({ invoice: fullInvoice(inv), utilities: utils, payments: payments.filter((p) => p.invoice_id === invoiceId).map(fullPayment) });
  },
  async generateBills(period) {
    let n = 0;
    for (const l of leases.filter((x) => x.status !== "ended")) {
      if (invoices.some((i) => i.lease_id === l.id && i.period === period)) continue;
      const loose = utilities.filter((u) => u.lease_id === l.id && u.status === "unpaid" && !u.invoice_id && u.period <= period);
      const inv: RawInvoice = { id: id("inv"), lease_id: l.id, bill_no: billNo(period), period, rent: l.monthly_rent, service_charge: l.service_charge, utilities: loose.reduce((s, u) => s + u.amount, 0), extras: extrasFor(l.id), adjustments: 0, amount_paid: 0, status: "unpaid", due_date: addDays(period, l.due_day - 1), notes: null, created_at: now() };
      invoices.push(inv);
      loose.forEach((u) => (u.invoice_id = inv.id));
      refreshInvoice(inv);
      notify(l.tenant_id, "rent_bill", "New rent bill", `Bill ${inv.bill_no} is ready`, `/bills/${inv.id}`);
      n++;
    }
    return delay(n);
  },

  async payments(leaseId) {
    return delay(visible(payments).filter((p) => !leaseId || p.lease_id === leaseId)
      .sort((a, b) => b.paid_on.localeCompare(a.paid_on) || b.created_at.localeCompare(a.created_at)).map(fullPayment));
  },
  async payment(paymentId) {
    const p = visible(payments).find((x) => x.id === paymentId);
    if (!p) throw new Error("Slip not found");
    return delay(fullPayment(p));
  },
  async recordPayment(input: NewPayment) {
    const p: RawPayment = { id: id("pay"), slip_no: slipNo(input.paid_on), reference: input.reference ?? null, note: input.note ?? null, created_at: now(), ...input };
    payments.push(p);
    const inv = invoices.find((i) => i.id === input.invoice_id);
    if (inv) refreshInvoice(inv);
    notify(tenantOf(input.lease_id), "rent_paid", "Payment received", `Slip ${p.slip_no} is ready`, `/slips/${p.id}`);
    return delay(p.id);
  },

  async advance(leaseId) {
    return delay(visible(advance).filter((a) => a.lease_id === leaseId).sort((a, b) => b.entry_date.localeCompare(a.entry_date)));
  },
  async addAdvance(lease_id, entry_type: AdvanceType, amount, note) {
    advance.push({ id: id("a"), lease_id, entry_type, amount, note, entry_date: today() });
    await delay(null);
  },

  async utilities(leaseId) {
    return delay(visible(utilities).filter((u) => !leaseId || u.lease_id === leaseId)
      .sort((a, b) => b.period.localeCompare(a.period)).map((u) => ({ ...u, tenant_name: leaseRef(u.lease_id).tenant_name, unit_label: leaseRef(u.lease_id).unit_label })));
  },
  async addUtility(input: NewUtility) {
    utilities.push({ id: id("ut"), status: "unpaid", paid_on: null, invoice_id: null, due_date: input.due_date ?? null, reference: input.reference ?? null, ...input });
    notify(tenantOf(input.lease_id), "utility", "Utility bill added", `${input.kind} bill added`, "/bills?tab=utilities");
    await delay(null);
  },
  async markUtilityPaid(utilityId) {
    const u = utilities.find((x) => x.id === utilityId)!;
    u.status = "paid"; u.paid_on = today();
    await delay(null);
  },

  async buildings() {
    if (isOwner()) return delay(buildings.filter((b) => b.owner_id === need().id));
    const unitIds = leases.filter((l) => l.tenant_id === need().id).map((l) => l.unit_id);
    return delay(buildings.filter((b) => units.some((u) => unitIds.includes(u.id) && u.building_id === b.id)));
  },
  async addBuilding(input) {
    buildings.push({ id: id("b"), owner_id: need().id, area: input.area ?? null, ...input });
    await delay(null);
  },
  async units() {
    if (isOwner()) return delay([...units].sort((a, b) => a.label.localeCompare(b.label)));
    const unitIds = leases.filter((l) => l.tenant_id === need().id).map((l) => l.unit_id);
    return delay(units.filter((u) => unitIds.includes(u.id)));
  },
  async addUnit(input: NewUnit) {
    units.push({ id: id("u"), floor: null, bedrooms: null, size_sqft: null, is_for_sale: false, asking_price: null, ...input } as Unit);
    await delay(null);
  },
  async updateUnit(unitId, patch) {
    Object.assign(units.find((u) => u.id === unitId)!, patch);
    await delay(null);
  },
  async guards() { return delay(guards.filter((g) => isOwner() || g.is_active)); },
  async addGuard(input: NewGuard) {
    guards.push({ id: id("g"), phone: input.phone ?? null, is_active: true, ...input });
    await delay(null);
  },

  async amenities() {
    return delay(amenities.filter((a) => isOwner() || a.is_active).map((a) => ({ ...a, taken: bookings.filter((b) => b.amenity_id === a.id && b.status === "approved").length })));
  },
  async addAmenity(input: NewAmenity) {
    amenities.push({ id: id("am"), description: input.description ?? null, is_active: true, ...input });
    await delay(null);
  },
  async bookings() {
    const rows = isOwner() ? bookings : bookings.filter((b) => b.tenant_id === need().id);
    return delay([...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((b) => {
      const a = amenities.find((x) => x.id === b.amenity_id)!;
      return { ...b, amenity_name: a.name, amenity_kind: a.kind, monthly_fee: a.monthly_fee, tenant_name: leaseRef(b.lease_id).tenant_name, unit_label: leaseRef(b.lease_id).unit_label };
    }));
  },
  async requestBooking(amenity_id, lease_id, start_date, note) {
    bookings.push({ id: id("bk"), amenity_id, lease_id, tenant_id: need().id, start_date, end_date: null, status: "requested", note: note ?? null, created_at: now() });
    notify(leaseOwner(lease_id), "booking", "Extra requested", amenities.find((a) => a.id === amenity_id)!.name, "/requests?tab=bookings");
    await delay(null);
  },
  async setBooking(bookingId, status: BookingStatus, note) {
    const b = bookings.find((x) => x.id === bookingId)!;
    b.status = status; if (note !== undefined) b.note = note;
    if (status === "approved" || status === "declined") notify(b.tenant_id, "booking", `${amenities.find((a) => a.id === b.amenity_id)!.name} ${status}`, note ?? "", "/extras");
    await delay(null);
  },

  async maintenance() {
    return delay(visible(maintenance).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((m) => ({ ...m, tenant_name: leaseRef(m.lease_id).tenant_name, unit_label: leaseRef(m.lease_id).unit_label })));
  },
  async addMaintenance(input: NewMaintenance) {
    maintenance.push({ id: id("mt"), raised_by: need().id, status: "open", owner_note: null, details: input.details ?? null, created_at: now(), ...input });
    notify(leaseOwner(input.lease_id), "maintenance", input.priority === "urgent" ? "Urgent problem reported" : "Problem reported", input.title, "/requests?tab=problems");
    await delay(null);
  },
  async updateMaintenance(mId, status: IssueStatus, owner_note) {
    const m = maintenance.find((x) => x.id === mId)!;
    m.status = status; if (owner_note !== undefined) m.owner_note = owner_note;
    notify(m.raised_by, "maintenance", `Problem ${status.replace("_", " ")}`, m.title, "/requests?tab=problems");
    await delay(null);
  },

  async complaints() {
    const myId = need().id;
    const myLeases = myLeaseIds();
    const rows = isOwner() ? complaints : complaints.filter((c) => c.filed_by === myId || (c.kind === "owner_vs_tenant" && c.against_lease_id && myLeases.includes(c.against_lease_id)));
    return delay([...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)));
  },
  async addComplaint(input: NewComplaint) {
    const filer = input.kind === "owner_vs_tenant" ? "Owner" : `${need().full_name}, ${input.filer_lease_id ? leaseRef(input.filer_lease_id).unit_label : ""}`;
    const against = input.against_guard_id
      ? (() => { const g = guards.find((x) => x.id === input.against_guard_id)!; return `${g.full_name} (${g.shift} guard)`; })()
      : input.kind === "tenant_vs_tenant" ? `Flat ${leaseRef(input.against_lease_id!).unit_label}` : `${leaseRef(input.against_lease_id!).tenant_name}, ${leaseRef(input.against_lease_id!).unit_label}`;
    complaints.push({ id: id("c"), filed_by: need().id, filer_lease_id: input.filer_lease_id ?? null, against_lease_id: input.against_lease_id ?? null, against_guard_id: input.against_guard_id ?? null, details: input.details ?? null, status: "open", resolution: null, created_at: now(), filer_label: filer, against_label: against, building_id: input.building_id, kind: input.kind, subject: input.subject });
    if (input.kind === "owner_vs_tenant") notify(tenantOf(input.against_lease_id ?? null), "complaint", "Notice from your owner", input.subject, "/requests?tab=complaints");
    else notify(OWNER, "complaint", input.kind === "against_guard" ? "Complaint against a guard" : "Complaint between tenants", input.subject, "/requests?tab=complaints");
    await delay(null);
  },
  async updateComplaint(cId, status: ComplaintStatus, resolution) {
    const c = complaints.find((x) => x.id === cId)!;
    c.status = status; if (resolution !== undefined) c.resolution = resolution;
    if (c.filed_by !== need().id) notify(c.filed_by, "complaint", `Complaint ${status}`, c.subject, "/requests?tab=complaints");
    await delay(null);
  },
  async neighbors() {
    const mine = leases.filter((l) => l.tenant_id === need().id);
    const bIds = mine.map((l) => units.find((u) => u.id === l.unit_id)!.building_id);
    return delay(leases.filter((l) => l.status !== "ended" && l.tenant_id !== need().id && bIds.includes(units.find((u) => u.id === l.unit_id)!.building_id))
      .map((l) => ({ lease_id: l.id, unit_label: leaseRef(l.id).unit_label, tenant_name: l.tenant_name, building_id: units.find((u) => u.id === l.unit_id)!.building_id }))
      .sort((a, b) => a.unit_label.localeCompare(b.unit_label)));
  },

  async moveOuts() {
    const rows = isOwner() ? moveOuts : moveOuts.filter((m) => m.tenant_id === need().id);
    return delay([...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((m) => ({ ...m, tenant_name: leaseRef(m.lease_id).tenant_name, unit_label: leaseRef(m.lease_id).unit_label })));
  },
  async giveNotice(lease_id, planned_date, reason) {
    moveOuts.push({ id: id("mo"), lease_id, tenant_id: need().id, planned_date, reason, status: "submitted", owner_note: null, created_at: now() });
    const l = leases.find((x) => x.id === lease_id)!;
    l.status = "notice"; l.notice_date = today(); l.move_out_date = planned_date;
    notify(leaseOwner(lease_id), "move_out", "Tenant wants to leave", `${l.tenant_name} (${leaseRef(lease_id).unit_label}) plans to move out`, "/requests?tab=moveouts");
    await delay(null);
  },
  async updateNotice(nId, status: NoticeStatus, owner_note) {
    const m = moveOuts.find((x) => x.id === nId)!;
    m.status = status; if (owner_note !== undefined) m.owner_note = owner_note;
    const l = leases.find((x) => x.id === m.lease_id)!;
    if (status === "withdrawn") { l.status = "active"; l.notice_date = null; l.move_out_date = null; notify(leaseOwner(m.lease_id), "move_out", "Move-out notice withdrawn", `${l.tenant_name} is staying`, "/requests?tab=moveouts"); }
    if (status === "acknowledged") notify(m.tenant_id, "move_out", "Move-out notice acknowledged", owner_note || "Your owner has seen your notice.", "/lease");
    await delay(null);
  },

  async inquiries() {
    const rows = isOwner() ? inquiries : inquiries.filter((i) => i.tenant_id === need().id);
    return delay([...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((i) => {
      const u = units.find((x) => x.id === i.unit_id)!;
      return { ...i, unit_label: u.label, asking_price: u.asking_price, tenant_name: i.lease_id ? leaseRef(i.lease_id).tenant_name : "" };
    }));
  },
  async addInquiry(input: NewInquiry) {
    inquiries.push({ id: id("pi"), tenant_id: need().id, message: input.message ?? null, status: "sent", owner_reply: null, created_at: now(), ...input });
    notify(leaseOwner(input.lease_id), "purchase", `Offer to buy ${leaseRef(input.lease_id).unit_label}`, need().full_name + " wants to discuss buying", "/requests?tab=offers");
    await delay(null);
  },
  async updateInquiry(iId, status: InquiryStatus, owner_reply) {
    const i = inquiries.find((x) => x.id === iId)!;
    i.status = status; if (owner_reply !== undefined) i.owner_reply = owner_reply;
    notify(i.tenant_id, "purchase", `Purchase request ${status}`, owner_reply ?? "", "/lease");
    await delay(null);
  },

  async notifications() {
    return delay(notifications.filter((n) => n.user_id === need().id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 60));
  },
  async markAllRead() {
    notifications.filter((n) => n.user_id === need().id && !n.read_at).forEach((n) => (n.read_at = now()));
    await delay(null);
  },
  async markRead(nId) {
    const n = notifications.find((x) => x.id === nId);
    if (n) n.read_at = now();
    await delay(null);
  },
  subscribe(_userId, onNew) {
    listeners.add(onNew);
    return () => { listeners.delete(onNew); };
  },
};

export function enterDemo(role: Role): Profile {
  me = profiles.find((p) => p.role === role)!;
  return me;
}
