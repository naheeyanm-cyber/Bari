import { supabase } from "./supabase";
import type {
  AdvanceEntry, AdvanceType, Amenity, AmenityKind, AppNotification, Booking, BookingStatus, Building,
  Complaint, ComplaintKind, ComplaintStatus, Guard, Inquiry, InquiryStatus, Invoice, IssueStatus,
  LeaseRef, LeaseSummary, Maintenance, MoveOut, Neighbor, NoticeStatus, Payment, PayMethod, Priority,
  Profile, Role, Unit, UtilityBill, UtilityType,
} from "./types";

/* ---------- inputs shared by live and demo implementations ---------- */
export interface NewLease {
  unit_id: string; tenant_name: string; tenant_email: string; tenant_phone?: string;
  start_date: string; monthly_rent: number; service_charge: number; due_day: number; advance?: number;
}
export interface NewPayment {
  lease_id: string; invoice_id: string | null; amount: number; method: PayMethod; reference?: string; paid_on: string; note?: string;
}
export interface NewUtility { lease_id: string; kind: UtilityType; period: string; amount: number; due_date?: string; reference?: string }
export interface NewMaintenance { lease_id: string; category: string; title: string; details?: string; priority: Priority }
export interface NewComplaint {
  building_id: string; kind: ComplaintKind; filer_lease_id?: string | null;
  against_lease_id?: string | null; against_guard_id?: string | null; subject: string; details?: string;
}
export interface NewUnit {
  building_id: string; label: string; floor?: number | null; bedrooms?: number | null; size_sqft?: number | null;
  base_rent: number; service_charge: number; is_for_sale?: boolean; asking_price?: number | null;
}
export interface NewAmenity { building_id: string; name: string; kind: AmenityKind; monthly_fee: number; capacity: number; description?: string }
export interface NewGuard { building_id: string; full_name: string; phone?: string; shift: string }
export interface NewInquiry { unit_id: string; lease_id: string; offer_amount: number | null; payment_plan: string; message?: string }
export interface SignUpInput { email: string; password: string; full_name: string; phone?: string; role: Role }

/* ---------- helpers ---------- */
// Results are cast to the app's own types at each call site.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function check(res: { data: unknown; error: { message: string } | null }): any {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

type LeaseJoin = {
  tenant_name: string; tenant_phone: string | null;
  units: { label: string; asking_price?: number | null; buildings?: { name: string; address: string; area: string | null; city: string } | null } | null;
} | null;

const UNIT_JOIN = "units!leases_unit_id_fkey(label, buildings!units_building_id_fkey(name, address, area, city))";
const leaseJoin = (fk: string) => `leases!${fk}(tenant_name, tenant_phone, ${UNIT_JOIN})`;
const shortLease = (fk: string) => `leases!${fk}(tenant_name, units!leases_unit_id_fkey(label))`;

function ref(l: LeaseJoin): LeaseRef {
  const b = l?.units?.buildings;
  return {
    tenant_name: l?.tenant_name ?? "",
    tenant_phone: l?.tenant_phone ?? null,
    unit_label: l?.units?.label ?? "",
    building_name: b?.name ?? "",
    building_address: b ? [b.address, b.area, b.city].filter(Boolean).join(", ") : "",
  };
}

function strip<T extends Record<string, unknown>>(row: T, ...keys: string[]) {
  const copy: Record<string, unknown> = { ...row };
  keys.forEach((k) => delete copy[k]);
  return copy;
}

async function uid(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in");
  return data.user.id;
}

/* ---------- API ---------- */
export const liveApi = {
  /* auth */
  async currentProfile(): Promise<Profile | null> {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return null;
    return check(await supabase.from("profiles").select("*").eq("id", data.session.user.id).single());
  },
  async signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
  },
  async signUp(input: SignUpInput) {
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { full_name: input.full_name, phone: input.phone, role: input.role } },
    });
    if (error) throw new Error(error.message);
    return { needsConfirmation: !data.session };
  },
  async signOut() {
    await supabase.auth.signOut();
  },

  /* leases */
  async leases(): Promise<LeaseSummary[]> {
    return check(await supabase.from("lease_summary").select("*").order("unit_label"));
  },
  async lease(id: string): Promise<LeaseSummary> {
    return check(await supabase.from("lease_summary").select("*").eq("id", id).single());
  },
  async addLease(input: NewLease) {
    const { advance, ...row } = input;
    const lease = check(await supabase.from("leases").insert(row).select("id").single()) as { id: string };
    if (advance && advance > 0) {
      check(await supabase.from("advance_ledger").insert({ lease_id: lease.id, entry_type: "deposit", amount: advance, note: "Advance at move-in" }));
    }
    return lease.id;
  },
  async endLease(id: string) {
    check(await supabase.from("leases").update({ status: "ended", end_date: new Date().toISOString().slice(0, 10) }).eq("id", id));
  },

  /* rent bills */
  async invoices(leaseId?: string): Promise<Invoice[]> {
    let q = supabase.from("invoices").select(`*, ${leaseJoin("invoices_lease_id_fkey")}`).order("period", { ascending: false }).order("bill_no");
    if (leaseId) q = q.eq("lease_id", leaseId);
    const rows = check(await q) as Array<Record<string, unknown> & { leases: LeaseJoin }>;
    return rows.map((r) => ({ ...(strip(r, "leases") as unknown as Invoice), ...ref(r.leases) }));
  },
  async invoice(id: string): Promise<{ invoice: Invoice; utilities: UtilityBill[]; payments: Payment[] }> {
    const r = check(await supabase.from("invoices").select(`*, ${leaseJoin("invoices_lease_id_fkey")}`).eq("id", id).single()) as Record<string, unknown> & { leases: LeaseJoin };
    const invoice = { ...(strip(r, "leases") as unknown as Invoice), ...ref(r.leases) };
    const utilities = (await liveApi.utilities(invoice.lease_id)).filter((u) => u.invoice_id === id);
    const payments = (await liveApi.payments(invoice.lease_id)).filter((p) => p.invoice_id === id);
    return { invoice, utilities, payments };
  },
  async generateBills(period: string): Promise<number> {
    return check(await supabase.rpc("generate_monthly_invoices", { p_period: period })) as number;
  },

  /* payments and slips */
  async payments(leaseId?: string): Promise<Payment[]> {
    let q = supabase.from("payments").select(`*, invoices!payments_invoice_id_fkey(bill_no, period), ${leaseJoin("payments_lease_id_fkey")}`).order("paid_on", { ascending: false }).order("created_at", { ascending: false });
    if (leaseId) q = q.eq("lease_id", leaseId);
    const rows = check(await q) as Array<Record<string, unknown> & { leases: LeaseJoin; invoices: { bill_no: string; period: string } | null }>;
    return rows.map((r) => ({
      ...(strip(r, "leases", "invoices") as unknown as Payment),
      ...ref(r.leases),
      bill_no: r.invoices?.bill_no ?? null,
      period: r.invoices?.period ?? null,
    }));
  },
  async payment(id: string): Promise<Payment> {
    const all = await liveApi.payments();
    const p = all.find((x) => x.id === id);
    if (!p) throw new Error("Slip not found");
    return p;
  },
  async recordPayment(input: NewPayment): Promise<string> {
    const row = check(await supabase.from("payments").insert(input).select("id").single()) as { id: string };
    return row.id;
  },

  /* advance */
  async advance(leaseId: string): Promise<AdvanceEntry[]> {
    return check(await supabase.from("advance_ledger").select("*").eq("lease_id", leaseId).order("entry_date", { ascending: false }));
  },
  async addAdvance(lease_id: string, entry_type: AdvanceType, amount: number, note: string) {
    check(await supabase.from("advance_ledger").insert({ lease_id, entry_type, amount, note }));
  },

  /* utilities */
  async utilities(leaseId?: string): Promise<UtilityBill[]> {
    let q = supabase.from("utility_bills").select(`*, ${shortLease("utility_bills_lease_id_fkey")}`).order("period", { ascending: false });
    if (leaseId) q = q.eq("lease_id", leaseId);
    const rows = check(await q) as Array<Record<string, unknown> & { leases: { tenant_name: string; units: { label: string } | null } | null }>;
    return rows.map((r) => ({
      ...(strip(r, "leases") as unknown as UtilityBill),
      tenant_name: r.leases?.tenant_name ?? "",
      unit_label: r.leases?.units?.label ?? "",
    }));
  },
  async addUtility(input: NewUtility) {
    check(await supabase.from("utility_bills").insert(input));
  },
  async markUtilityPaid(id: string) {
    check(await supabase.from("utility_bills").update({ status: "paid", paid_on: new Date().toISOString().slice(0, 10) }).eq("id", id));
  },

  /* property */
  async buildings(): Promise<Building[]> {
    return check(await supabase.from("buildings").select("*").order("name"));
  },
  async addBuilding(input: { name: string; address: string; area?: string; city: string }) {
    check(await supabase.from("buildings").insert({ ...input, owner_id: await uid() }));
  },
  async units(): Promise<Unit[]> {
    return check(await supabase.from("units").select("*").order("label"));
  },
  async addUnit(input: NewUnit) {
    check(await supabase.from("units").insert(input));
  },
  async updateUnit(id: string, patch: Partial<Unit>) {
    check(await supabase.from("units").update(patch).eq("id", id));
  },
  async guards(): Promise<Guard[]> {
    return check(await supabase.from("guards").select("*").order("full_name"));
  },
  async addGuard(input: NewGuard) {
    check(await supabase.from("guards").insert(input));
  },

  /* extras */
  async amenities(): Promise<Amenity[]> {
    const rows = check(await supabase.from("amenities").select("*, amenity_bookings!amenity_bookings_amenity_id_fkey(status)").order("name")) as Array<Record<string, unknown> & { amenity_bookings: { status: string }[] }>;
    return rows.map((r) => ({
      ...(strip(r, "amenity_bookings") as unknown as Amenity),
      taken: (r.amenity_bookings ?? []).filter((b) => b.status === "approved").length,
    }));
  },
  async addAmenity(input: NewAmenity) {
    check(await supabase.from("amenities").insert(input));
  },
  async bookings(): Promise<Booking[]> {
    const rows = check(await supabase.from("amenity_bookings")
      .select(`*, amenities!amenity_bookings_amenity_id_fkey(name, kind, monthly_fee), ${shortLease("amenity_bookings_lease_id_fkey")}`)
      .order("created_at", { ascending: false })) as Array<Record<string, unknown> & {
        amenities: { name: string; kind: AmenityKind; monthly_fee: number } | null;
        leases: { tenant_name: string; units: { label: string } | null } | null;
      }>;
    return rows.map((r) => ({
      ...(strip(r, "amenities", "leases") as unknown as Booking),
      amenity_name: r.amenities?.name ?? "",
      amenity_kind: r.amenities?.kind ?? "other",
      monthly_fee: r.amenities?.monthly_fee ?? 0,
      tenant_name: r.leases?.tenant_name ?? "",
      unit_label: r.leases?.units?.label ?? "",
    }));
  },
  async requestBooking(amenity_id: string, lease_id: string, start_date: string, note?: string) {
    check(await supabase.from("amenity_bookings").insert({ amenity_id, lease_id, tenant_id: await uid(), start_date, note }));
  },
  async setBooking(id: string, status: BookingStatus, note?: string) {
    check(await supabase.from("amenity_bookings").update({ status, note, decided_at: new Date().toISOString() }).eq("id", id));
  },

  /* problems */
  async maintenance(): Promise<Maintenance[]> {
    const rows = check(await supabase.from("maintenance_requests").select(`*, ${shortLease("maintenance_requests_lease_id_fkey")}`).order("created_at", { ascending: false })) as Array<Record<string, unknown> & { leases: { tenant_name: string; units: { label: string } | null } | null }>;
    return rows.map((r) => ({
      ...(strip(r, "leases") as unknown as Maintenance),
      tenant_name: r.leases?.tenant_name ?? "",
      unit_label: r.leases?.units?.label ?? "",
    }));
  },
  async addMaintenance(input: NewMaintenance) {
    check(await supabase.from("maintenance_requests").insert({ ...input, raised_by: await uid() }));
  },
  async updateMaintenance(id: string, status: IssueStatus, owner_note?: string) {
    check(await supabase.from("maintenance_requests").update({ status, owner_note }).eq("id", id));
  },

  /* complaints */
  async complaints(): Promise<Complaint[]> {
    return check(await supabase.from("complaints").select("*").order("created_at", { ascending: false }));
  },
  async addComplaint(input: NewComplaint) {
    check(await supabase.from("complaints").insert({ ...input, filed_by: await uid() }));
  },
  async updateComplaint(id: string, status: ComplaintStatus, resolution?: string) {
    check(await supabase.from("complaints").update({ status, resolution }).eq("id", id));
  },
  async neighbors(): Promise<Neighbor[]> {
    return check(await supabase.rpc("building_neighbors"));
  },

  /* move-out */
  async moveOuts(): Promise<MoveOut[]> {
    const rows = check(await supabase.from("move_out_notices").select(`*, ${shortLease("move_out_notices_lease_id_fkey")}`).order("created_at", { ascending: false })) as Array<Record<string, unknown> & { leases: { tenant_name: string; units: { label: string } | null } | null }>;
    return rows.map((r) => ({
      ...(strip(r, "leases") as unknown as MoveOut),
      tenant_name: r.leases?.tenant_name ?? "",
      unit_label: r.leases?.units?.label ?? "",
    }));
  },
  async giveNotice(lease_id: string, planned_date: string, reason: string) {
    check(await supabase.from("move_out_notices").insert({ lease_id, planned_date, reason, tenant_id: await uid() }));
  },
  async updateNotice(id: string, status: NoticeStatus, owner_note?: string) {
    check(await supabase.from("move_out_notices").update(owner_note === undefined ? { status } : { status, owner_note }).eq("id", id));
  },

  /* purchase requests */
  async inquiries(): Promise<Inquiry[]> {
    const rows = check(await supabase.from("purchase_inquiries").select("*, units!purchase_inquiries_unit_id_fkey(label, asking_price), leases!purchase_inquiries_lease_id_fkey(tenant_name)").order("created_at", { ascending: false })) as Array<Record<string, unknown> & { units: { label: string; asking_price: number | null } | null; leases: { tenant_name: string } | null }>;
    return rows.map((r) => ({
      ...(strip(r, "units", "leases") as unknown as Inquiry),
      unit_label: r.units?.label ?? "",
      asking_price: r.units?.asking_price ?? null,
      tenant_name: r.leases?.tenant_name ?? "",
    }));
  },
  async addInquiry(input: NewInquiry) {
    check(await supabase.from("purchase_inquiries").insert({ ...input, tenant_id: await uid() }));
  },
  async updateInquiry(id: string, status: InquiryStatus, owner_reply?: string) {
    check(await supabase.from("purchase_inquiries").update({ status, owner_reply }).eq("id", id));
  },

  /* notifications */
  async notifications(): Promise<AppNotification[]> {
    return check(await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(60));
  },
  async markAllRead() {
    check(await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null));
  },
  async markRead(id: string) {
    check(await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id));
  },
  subscribe(userId: string, onNew: (n: AppNotification) => void): () => void {
    const ch = supabase
      .channel(`notif-${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload) => onNew(payload.new as AppNotification))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  },
};

export type Api = typeof liveApi;
