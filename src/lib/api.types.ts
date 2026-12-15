import type { AmenityKind, PayMethod, Priority, ComplaintKind, Role, UtilityType } from "./types";

// Inputs shared by the Firebase and demo implementations.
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
