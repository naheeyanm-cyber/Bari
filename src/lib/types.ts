export type Role = "owner" | "tenant";
export type LeaseStatus = "active" | "notice" | "ended";
export type InvoiceStatus = "unpaid" | "partial" | "paid";
export type PayMethod = "cash" | "bkash" | "nagad" | "rocket" | "bank" | "card";
export type AdvanceType = "deposit" | "deduction" | "refund";
export type UtilityType = "electricity" | "gas" | "water" | "internet" | "service_charge" | "other";
export type BillStatus = "unpaid" | "paid";
export type AmenityKind = "garage" | "bike_parking" | "generator" | "rooftop" | "storage" | "other";
export type BookingStatus = "requested" | "approved" | "declined" | "cancelled" | "ended";
export type IssueStatus = "open" | "in_progress" | "resolved" | "closed";
export type Priority = "low" | "normal" | "urgent";
export type ComplaintKind = "tenant_vs_tenant" | "against_guard" | "owner_vs_tenant";
export type ComplaintStatus = "open" | "reviewing" | "resolved" | "dismissed";
export type NoticeStatus = "submitted" | "acknowledged" | "withdrawn";
export type InquiryStatus = "sent" | "discussing" | "declined" | "accepted";

export interface Profile {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  role: Role;
}

export interface Building {
  id: string;
  owner_id: string;
  name: string;
  address: string;
  area: string | null;
  city: string;
}

export interface Unit {
  id: string;
  building_id: string;
  label: string;
  floor: number | null;
  bedrooms: number | null;
  size_sqft: number | null;
  base_rent: number;
  service_charge: number;
  is_for_sale: boolean;
  asking_price: number | null;
}

export interface Lease {
  id: string;
  unit_id: string;
  tenant_id: string | null;
  tenant_name: string;
  tenant_email: string;
  tenant_phone: string | null;
  start_date: string;
  end_date: string | null;
  monthly_rent: number;
  service_charge: number;
  due_day: number;
  status: LeaseStatus;
  notice_date: string | null;
  move_out_date: string | null;
}

/** Row of the `lease_summary` view. */
export interface LeaseSummary extends Lease {
  unit_label: string;
  building_id: string;
  building_name: string;
  owner_id: string;
  total_billed: number;
  total_paid: number;
  due_balance: number;
  advance_balance: number;
  next_due_date: string | null;
}

/** Fields joined onto money / request rows for display. */
export interface LeaseRef {
  tenant_name: string;
  tenant_phone: string | null;
  unit_label: string;
  building_name: string;
  building_address: string;
}

export interface Invoice extends LeaseRef {
  id: string;
  lease_id: string;
  bill_no: string;
  period: string;
  rent: number;
  service_charge: number;
  utilities: number;
  extras: number;
  adjustments: number;
  total: number;
  amount_paid: number;
  status: InvoiceStatus;
  due_date: string;
  notes: string | null;
  created_at: string;
}

export interface Payment extends LeaseRef {
  id: string;
  lease_id: string;
  invoice_id: string | null;
  bill_no: string | null;
  period: string | null;
  slip_no: string;
  amount: number;
  method: PayMethod;
  reference: string | null;
  paid_on: string;
  note: string | null;
  created_at: string;
}

export interface AdvanceEntry {
  id: string;
  lease_id: string;
  entry_type: AdvanceType;
  amount: number;
  note: string | null;
  entry_date: string;
}

export interface UtilityBill {
  id: string;
  lease_id: string;
  kind: UtilityType;
  period: string;
  amount: number;
  due_date: string | null;
  status: BillStatus;
  paid_on: string | null;
  reference: string | null;
  invoice_id: string | null;
  unit_label: string;
  tenant_name: string;
}

export interface Amenity {
  id: string;
  building_id: string;
  name: string;
  kind: AmenityKind;
  monthly_fee: number;
  capacity: number;
  description: string | null;
  is_active: boolean;
  taken: number;
}

export interface Booking {
  id: string;
  amenity_id: string;
  lease_id: string;
  tenant_id: string;
  start_date: string;
  end_date: string | null;
  status: BookingStatus;
  note: string | null;
  created_at: string;
  amenity_name: string;
  amenity_kind: AmenityKind;
  monthly_fee: number;
  tenant_name: string;
  unit_label: string;
}

export interface Guard {
  id: string;
  building_id: string;
  full_name: string;
  phone: string | null;
  shift: string;
  is_active: boolean;
}

export interface Maintenance {
  id: string;
  lease_id: string;
  raised_by: string;
  category: string;
  title: string;
  details: string | null;
  priority: Priority;
  status: IssueStatus;
  owner_note: string | null;
  created_at: string;
  tenant_name: string;
  unit_label: string;
}

export interface Complaint {
  id: string;
  building_id: string;
  kind: ComplaintKind;
  filed_by: string;
  filer_lease_id: string | null;
  against_lease_id: string | null;
  against_guard_id: string | null;
  subject: string;
  details: string | null;
  status: ComplaintStatus;
  resolution: string | null;
  created_at: string;
  filer_label: string;
  against_label: string;
}

export interface MoveOut {
  id: string;
  lease_id: string;
  tenant_id: string;
  planned_date: string;
  reason: string | null;
  status: NoticeStatus;
  owner_note: string | null;
  created_at: string;
  tenant_name: string;
  unit_label: string;
}

export interface Inquiry {
  id: string;
  unit_id: string;
  lease_id: string | null;
  tenant_id: string;
  offer_amount: number | null;
  payment_plan: string;
  message: string | null;
  status: InquiryStatus;
  owner_reply: string | null;
  created_at: string;
  tenant_name: string;
  unit_label: string;
  asking_price: number | null;
}

export interface Neighbor {
  lease_id: string;
  unit_label: string;
  tenant_name: string;
  building_id: string;
}

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}
