/*
  Firebase implementation of the app's data API.
  Firestore documents use the same snake_case fields as the app's types, so
  most reads are a straight copy. Owners query with owner_id, tenants with
  tenant_id; the security rules check the same fields.
*/
import {
  createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword, signOut as fbSignOut, updateProfile,
} from "firebase/auth";
import {
  addDoc, collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp,
  updateDoc, where, writeBatch, type DocumentSnapshot, type QueryConstraint,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { auth, db, functions } from "./firebase";
import type { NewAmenity, NewComplaint, NewGuard, NewInquiry, NewLease, NewMaintenance, NewPayment, NewUnit, NewUtility, SignUpInput } from "./api.types";
import { today } from "./format";
import type {
  AdvanceEntry, AdvanceType, Amenity, AppNotification, Booking, BookingStatus, Building, Complaint, ComplaintStatus, Guard,
  Inquiry, InquiryStatus, Invoice, IssueStatus, LeaseSummary, Maintenance, MoveOut, Neighbor, NoticeStatus, Payment, Profile,
  Unit, UtilityBill,
} from "./types";

/* ------------------------------- helpers -------------------------------- */
let profile: Profile & { building_ids?: string[] } | null = null;
let linkedThisSession = false;

/** Firestore doc to plain row: id plus fields, timestamps as ISO strings. */
function row<T>(d: DocumentSnapshot): T {
  const data = d.data({ serverTimestamps: "estimate" }) ?? {};
  const out: Record<string, unknown> = { id: d.id };
  for (const [k, v] of Object.entries(data)) out[k] = v instanceof Timestamp ? v.toDate().toISOString() : v;
  return out as T;
}

function me() {
  if (!profile || !auth.currentUser) throw new Error("Not signed in");
  return profile;
}
const isOwner = () => me().role === "owner";

/** All documents in a collection that belong to the signed-in user, by role. */
async function mine<T>(col: string, ...extra: QueryConstraint[]): Promise<T[]> {
  const p = me();
  const snap = await getDocs(query(collection(db, col), where(p.role === "owner" ? "owner_id" : "tenant_id", "==", p.id), ...extra));
  return snap.docs.map((d) => row<T>(d));
}

async function one<T>(path: string, missing: string): Promise<T> {
  const snap = await getDoc(doc(db, path));
  if (!snap.exists()) throw new Error(missing);
  return row<T>(snap);
}

const desc = <T,>(rows: T[], key: keyof T) => [...rows].sort((a, b) => String(b[key] ?? "").localeCompare(String(a[key] ?? "")));
const asc = <T,>(rows: T[], key: keyof T) => [...rows].sort((a, b) => String(a[key] ?? "").localeCompare(String(b[key] ?? "")));
const created = () => ({ created_at: serverTimestamp() });

function friendly(e: unknown): Error {
  const code = (e as { code?: string }).code ?? "";
  const map: Record<string, string> = {
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/wrong-password": "Email or password is incorrect.",
    "auth/user-not-found": "No account with that email.",
    "auth/email-already-in-use": "An account with this email already exists. Sign in instead.",
    "auth/weak-password": "Use at least 6 characters for the password.",
    "auth/too-many-requests": "Too many attempts. Wait a minute and try again.",
    "auth/network-request-failed": "No internet connection.",
    "permission-denied": "You don't have permission to do that.",
  };
  return new Error(map[code] ?? (e as Error).message);
}

async function call<T>(name: string, data?: unknown): Promise<T> {
  const res = await httpsCallable(functions, name)(data);
  return res.data as T;
}

/** Wait until a Cloud Function has filled a field (e.g. slip_no) on a new document. */
function waitFor(path: string, field: string, ms = 10000): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { unsub(); resolve(); }, ms);
    const unsub = onSnapshot(doc(db, path), (s) => {
      if (s.get(field)) { clearTimeout(timer); unsub(); resolve(); }
    }, () => { clearTimeout(timer); resolve(); });
  });
}

async function leaseFor(leaseId: string) {
  return one<LeaseSummary>(`leases/${leaseId}`, "Lease not found");
}

/* --------------------------------- API ---------------------------------- */
export const firebaseApi = {
  /* auth */
  async currentProfile(): Promise<Profile | null> {
    await auth.authStateReady();
    const u = auth.currentUser;
    if (!u) { profile = null; return null; }
    const snap = await getDoc(doc(db, `users/${u.uid}`));
    if (!snap.exists()) { profile = null; return null; }
    profile = row<Profile & { building_ids: string[] }>(snap);
    if (profile.role === "tenant" && !linkedThisSession) {
      linkedThisSession = true;
      const r = await call<{ linked: number }>("linkMyLeases").catch(() => ({ linked: 0 }));
      if (r.linked) profile = row(await getDoc(doc(db, `users/${u.uid}`)));
    }
    return profile;
  },
  async signIn(email: string, password: string) {
    try { await signInWithEmailAndPassword(auth, email.trim(), password); } catch (e) { throw friendly(e); }
  },
  async signUp(input: SignUpInput) {
    try {
      const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
      await updateProfile(cred.user, { displayName: input.full_name });
      await setDoc(doc(db, `users/${cred.user.uid}`), {
        full_name: input.full_name.trim(), phone: input.phone || null, email: cred.user.email!.toLowerCase(),
        role: input.role, building_ids: [], ...created(),
      });
      await sendEmailVerification(cred.user).catch(() => {});
      return { needsConfirmation: false };
    } catch (e) { throw friendly(e); }
  },
  async signOut() {
    profile = null;
    linkedThisSession = false;
    await fbSignOut(auth);
  },
  /** Tenant: has my email been verified, and is a lease waiting for me? */
  async checkLink(): Promise<{ linked: number; needsVerification: boolean }> {
    await auth.currentUser?.reload();
    await auth.currentUser?.getIdToken(true);
    const r = await call<{ linked: number; needsVerification: boolean }>("linkMyLeases");
    // Linking adds the building to the profile, which guards and extras queries rely on
    if (r.linked && auth.currentUser) profile = row(await getDoc(doc(db, `users/${auth.currentUser.uid}`)));
    return r;
  },
  async resendVerification() {
    if (auth.currentUser) await sendEmailVerification(auth.currentUser);
  },

  /* leases */
  async leases(): Promise<LeaseSummary[]> {
    return asc(await mine<LeaseSummary>("leases"), "unit_label");
  },
  async lease(id: string): Promise<LeaseSummary> {
    return leaseFor(id);
  },
  async addLease(input: NewLease) {
    const { advance, ...rest } = input;
    const unit = await one<Unit>(`units/${input.unit_id}`, "Flat not found");
    const building = await one<Building>(`buildings/${unit.building_id}`, "Building not found");
    const ref = await addDoc(collection(db, "leases"), {
      ...rest,
      tenant_email: rest.tenant_email.trim().toLowerCase(),
      tenant_phone: rest.tenant_phone ?? null,
      owner_id: me().id, tenant_id: null,
      building_id: building.id, unit_label: unit.label, building_name: building.name,
      building_address: [building.address, building.area, building.city].filter(Boolean).join(", "),
      end_date: null, status: "active", notice_date: null, move_out_date: null,
      total_billed: 0, total_paid: 0, due_balance: 0, advance_balance: 0, next_due_date: null,
      ...created(),
    });
    if (advance && advance > 0) {
      await addDoc(collection(db, "advance"), {
        lease_id: ref.id, owner_id: me().id, tenant_id: null, entry_type: "deposit", amount: advance,
        note: "Advance at move-in", entry_date: today(), ...created(),
      });
    }
    return ref.id;
  },
  async endLease(id: string) {
    await updateDoc(doc(db, `leases/${id}`), { status: "ended", end_date: today() });
  },

  /* rent bills */
  async invoices(leaseId?: string): Promise<Invoice[]> {
    const rows = await mine<Invoice>("invoices", ...(leaseId ? [where("lease_id", "==", leaseId)] : []));
    return [...rows].sort((a, b) => b.period.localeCompare(a.period) || a.bill_no.localeCompare(b.bill_no));
  },
  async invoice(id: string): Promise<{ invoice: Invoice; utilities: UtilityBill[]; payments: Payment[] }> {
    const invoice = await one<Invoice>(`invoices/${id}`, "Bill not found");
    const [utilities, payments] = await Promise.all([
      mine<UtilityBill>("utilities", where("invoice_id", "==", id)),
      mine<Payment>("payments", where("invoice_id", "==", id)),
    ]);
    return { invoice, utilities, payments: desc(payments, "paid_on") };
  },
  async generateBills(period: string): Promise<number> {
    return (await call<{ count: number }>("generateMonthlyInvoices", { period })).count;
  },

  /* payments and slips */
  async payments(leaseId?: string): Promise<Payment[]> {
    const rows = await mine<Payment>("payments", ...(leaseId ? [where("lease_id", "==", leaseId)] : []));
    return [...rows].sort((a, b) => b.paid_on.localeCompare(a.paid_on) || String(b.created_at).localeCompare(String(a.created_at)));
  },
  async payment(id: string): Promise<Payment> {
    return one<Payment>(`payments/${id}`, "Slip not found");
  },
  async recordPayment(input: NewPayment): Promise<string> {
    const ref = await addDoc(collection(db, "payments"), {
      lease_id: input.lease_id, invoice_id: input.invoice_id ?? null, amount: input.amount, method: input.method,
      reference: input.reference ?? null, paid_on: input.paid_on, note: input.note ?? null, owner_id: me().id, ...created(),
    });
    await waitFor(`payments/${ref.id}`, "slip_no");
    return ref.id;
  },

  /* advance */
  async advance(leaseId: string): Promise<AdvanceEntry[]> {
    return desc(await mine<AdvanceEntry>("advance", where("lease_id", "==", leaseId)), "entry_date");
  },
  async addAdvance(lease_id: string, entry_type: AdvanceType, amount: number, note: string) {
    const lease = await leaseFor(lease_id);
    await addDoc(collection(db, "advance"), {
      lease_id, owner_id: me().id, tenant_id: lease.tenant_id ?? null, entry_type, amount, note, entry_date: today(), ...created(),
    });
  },

  /* utilities */
  async utilities(leaseId?: string): Promise<UtilityBill[]> {
    return desc(await mine<UtilityBill>("utilities", ...(leaseId ? [where("lease_id", "==", leaseId)] : [])), "period");
  },
  async addUtility(input: NewUtility) {
    const lease = await leaseFor(input.lease_id);
    await addDoc(collection(db, "utilities"), {
      ...input, due_date: input.due_date ?? null, reference: input.reference ?? null,
      owner_id: me().id, tenant_id: lease.tenant_id ?? null, unit_label: lease.unit_label, tenant_name: lease.tenant_name,
      status: "unpaid", paid_on: null, invoice_id: null, ...created(),
    });
  },
  async markUtilityPaid(id: string) {
    await updateDoc(doc(db, `utilities/${id}`), { status: "paid", paid_on: today() });
  },

  /* property */
  async buildings(): Promise<Building[]> {
    if (!isOwner()) return [];
    return asc(await mine<Building>("buildings"), "name");
  },
  async addBuilding(input: { name: string; address: string; area?: string; city: string }) {
    await addDoc(collection(db, "buildings"), { name: input.name, address: input.address, area: input.area || null, city: input.city, owner_id: me().id, ...created() });
  },
  async units(): Promise<Unit[]> {
    if (isOwner()) return asc(await mine<Unit>("units"), "label");
    const snap = await getDocs(query(collection(db, "units"), where("current_tenant_id", "==", me().id)));
    return snap.docs.map((d) => row<Unit>(d));
  },
  async addUnit(input: NewUnit) {
    await addDoc(collection(db, "units"), {
      floor: null, bedrooms: null, size_sqft: null, is_for_sale: false, asking_price: null, ...input,
      owner_id: me().id, current_tenant_id: null, ...created(),
    });
  },
  async updateUnit(id: string, patch: Partial<Unit>) {
    const allowed = ["label", "floor", "bedrooms", "size_sqft", "base_rent", "service_charge", "is_for_sale", "asking_price"] as const;
    const clean = Object.fromEntries(allowed.filter((k) => k in patch).map((k) => [k, patch[k] ?? null]));
    await updateDoc(doc(db, `units/${id}`), clean);
  },
  async guards(): Promise<Guard[]> {
    if (isOwner()) return asc(await mine<Guard>("guards"), "full_name");
    const ids = me().building_ids ?? [];
    if (!ids.length) return [];
    const snap = await getDocs(query(collection(db, "guards"), where("building_id", "in", ids.slice(0, 30)), where("is_active", "==", true)));
    return asc(snap.docs.map((d) => row<Guard>(d)), "full_name");
  },
  async addGuard(input: NewGuard) {
    await addDoc(collection(db, "guards"), { ...input, phone: input.phone ?? null, is_active: true, owner_id: me().id, ...created() });
  },

  /* extras */
  async amenities(): Promise<Amenity[]> {
    if (isOwner()) return asc(await mine<Amenity>("amenities"), "name");
    const ids = me().building_ids ?? [];
    if (!ids.length) return [];
    const snap = await getDocs(query(collection(db, "amenities"), where("building_id", "in", ids.slice(0, 30)), where("is_active", "==", true)));
    return asc(snap.docs.map((d) => row<Amenity>(d)), "name");
  },
  async addAmenity(input: NewAmenity) {
    await addDoc(collection(db, "amenities"), { ...input, description: input.description ?? null, is_active: true, taken: 0, owner_id: me().id, ...created() });
  },
  async bookings(): Promise<Booking[]> {
    return desc(await mine<Booking>("bookings"), "created_at");
  },
  async requestBooking(amenity_id: string, lease_id: string, start_date: string, note?: string) {
    const lease = await leaseFor(lease_id);
    const amenity = await one<Amenity>(`amenities/${amenity_id}`, "Extra not found");
    // Display fields are saved straight away so the list can show them before
    // the Cloud Function confirms them a moment later.
    await addDoc(collection(db, "bookings"), {
      amenity_id, lease_id, tenant_id: me().id, owner_id: lease.owner_id, start_date, end_date: null,
      status: "requested", note: note ?? null, decided_at: null,
      amenity_name: amenity.name, amenity_kind: amenity.kind, monthly_fee: amenity.monthly_fee,
      tenant_name: lease.tenant_name, unit_label: lease.unit_label, ...created(),
    });
  },
  async setBooking(id: string, status: BookingStatus, note?: string) {
    if (!isOwner()) return updateDoc(doc(db, `bookings/${id}`), { status });
    await updateDoc(doc(db, `bookings/${id}`), {
      status, decided_at: serverTimestamp(), ...(note !== undefined ? { note } : {}), ...(status === "ended" ? { end_date: today() } : {}),
    });
  },

  /* problems */
  async maintenance(): Promise<Maintenance[]> {
    return desc(await mine<Maintenance>("maintenance"), "created_at");
  },
  async addMaintenance(input: NewMaintenance) {
    const lease = await leaseFor(input.lease_id);
    await addDoc(collection(db, "maintenance"), {
      ...input, details: input.details ?? null, raised_by: me().id, tenant_id: me().id, owner_id: lease.owner_id,
      unit_label: lease.unit_label, tenant_name: lease.tenant_name,
      status: "open", owner_note: null, resolved_at: null, updated_at: serverTimestamp(), ...created(),
    });
  },
  async updateMaintenance(id: string, status: IssueStatus, owner_note?: string) {
    await updateDoc(doc(db, `maintenance/${id}`), { status, owner_note: owner_note ?? null, updated_at: serverTimestamp() });
  },

  /* complaints */
  async complaints(): Promise<Complaint[]> {
    if (isOwner()) return desc(await mine<Complaint>("complaints"), "created_at");
    const uid = me().id;
    const [filed, notices] = await Promise.all([
      getDocs(query(collection(db, "complaints"), where("filed_by", "==", uid))),
      getDocs(query(collection(db, "complaints"), where("kind", "==", "owner_vs_tenant"), where("against_tenant_id", "==", uid))),
    ]);
    return desc([...filed.docs, ...notices.docs].map((d) => row<Complaint>(d)), "created_at");
  },
  async addComplaint(input: NewComplaint) {
    const base = {
      kind: input.kind, subject: input.subject, details: input.details ?? null, building_id: input.building_id,
      filer_lease_id: input.filer_lease_id ?? null, against_lease_id: input.against_lease_id ?? null, against_guard_id: input.against_guard_id ?? null,
      filed_by: me().id, status: "open", resolution: null, filer_label: "", against_label: "", updated_at: serverTimestamp(), ...created(),
    };
    const ownerId = isOwner() ? me().id : (await leaseFor(input.filer_lease_id!)).owner_id;
    await addDoc(collection(db, "complaints"), { ...base, owner_id: ownerId });
  },
  async updateComplaint(id: string, status: ComplaintStatus, resolution?: string) {
    await updateDoc(doc(db, `complaints/${id}`), { status, resolution: resolution ?? null, updated_at: serverTimestamp() });
  },
  async neighbors(): Promise<Neighbor[]> {
    return call<Neighbor[]>("buildingNeighbors");
  },

  /* move-out */
  async moveOuts(): Promise<MoveOut[]> {
    return desc(await mine<MoveOut>("move_outs"), "created_at");
  },
  async giveNotice(lease_id: string, planned_date: string, reason: string) {
    const lease = await leaseFor(lease_id);
    await addDoc(collection(db, "move_outs"), {
      lease_id, tenant_id: me().id, owner_id: lease.owner_id, tenant_name: lease.tenant_name, unit_label: lease.unit_label,
      planned_date, reason: reason || null, status: "submitted", owner_note: null, ...created(),
    });
  },
  async updateNotice(id: string, status: NoticeStatus, owner_note?: string) {
    await updateDoc(doc(db, `move_outs/${id}`), isOwner() ? { status, owner_note: owner_note ?? null } : { status });
  },

  /* purchase requests */
  async inquiries(): Promise<Inquiry[]> {
    return desc(await mine<Inquiry>("inquiries"), "created_at");
  },
  async addInquiry(input: NewInquiry) {
    const lease = await leaseFor(input.lease_id);
    await addDoc(collection(db, "inquiries"), {
      ...input, message: input.message ?? null, tenant_id: me().id, owner_id: lease.owner_id,
      tenant_name: lease.tenant_name, unit_label: lease.unit_label, asking_price: null,
      status: "sent", owner_reply: null, ...created(),
    });
  },
  async updateInquiry(id: string, status: InquiryStatus, owner_reply?: string) {
    await updateDoc(doc(db, `inquiries/${id}`), { status, owner_reply: owner_reply ?? null });
  },

  /* notifications */
  async notifications(): Promise<AppNotification[]> {
    const snap = await getDocs(query(collection(db, "notifications"), where("user_id", "==", me().id), orderBy("created_at", "desc"), limit(60)));
    return snap.docs.map((d) => row<AppNotification>(d));
  },
  async markAllRead() {
    const snap = await getDocs(query(collection(db, "notifications"), where("user_id", "==", me().id), where("read_at", "==", null)));
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.update(d.ref, { read_at: serverTimestamp() }));
    if (!snap.empty) await batch.commit();
  },
  async markRead(id: string) {
    await updateDoc(doc(db, `notifications/${id}`), { read_at: serverTimestamp() });
  },
  /** Live updates: calls onNew for each notification that arrives after subscribing. */
  subscribe(userId: string, onNew: (n: AppNotification) => void): () => void {
    let first = true;
    return onSnapshot(
      query(collection(db, "notifications"), where("user_id", "==", userId), orderBy("created_at", "desc"), limit(20)),
      (snap) => {
        // The first server snapshot is the existing list, not new arrivals.
        // With the offline cache a cached snapshot can come first, so wait for the server.
        if (first) { if (!snap.metadata.fromCache) first = false; return; }
        snap.docChanges().filter((c) => c.type === "added").forEach((c) => onNew(row<AppNotification>(c.doc)));
      },
      () => {},
    );
  },
};

export type Api = typeof firebaseApi;
