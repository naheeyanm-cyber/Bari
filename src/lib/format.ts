// Bangladeshi Taka with lakh/crore grouping (1,20,000), the way people read it locally.
const taka = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export function tk(n: number | null | undefined): string {
  const v = Math.round(Number(n ?? 0));
  return (v < 0 ? "-Tk\u00A0" : "Tk\u00A0") + taka.format(Math.abs(v));
}

export function date(d: string | null | undefined): string {
  if (!d) return "";
  return new Date(d + (d.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function shortDate(d: string | null | undefined): string {
  if (!d) return "";
  return new Date(d + (d.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

export function month(d: string | null | undefined): string {
  if (!d) return "";
  return new Date(d + (d.length === 10 ? "T00:00:00" : "")).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}

export function relative(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} d ago`;
  return shortDate(iso.slice(0, 10));
}

export function daysUntil(d: string | null | undefined): number | null {
  if (!d) return null;
  const target = new Date(d + "T00:00:00").getTime();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today.getTime()) / 86400000);
}

export function today(): string {
  const t = new Date();
  return toISODate(t);
}

export function toISODate(t: Date): string {
  const m = String(t.getMonth() + 1).padStart(2, "0");
  const day = String(t.getDate()).padStart(2, "0");
  return `${t.getFullYear()}-${m}-${day}`;
}

export function firstOfMonth(offset = 0): string {
  const t = new Date();
  return toISODate(new Date(t.getFullYear(), t.getMonth() + offset, 1));
}

export function addDays(d: string, n: number): string {
  const t = new Date(d + "T00:00:00");
  t.setDate(t.getDate() + n);
  return toISODate(t);
}

export const label = (s: string) => {
  const map: Record<string, string> = {
    bkash: "bKash",
    nagad: "Nagad",
    rocket: "Rocket",
    service_charge: "Service charge",
    bike_parking: "Bike parking",
    in_progress: "In progress",
    tenant_vs_tenant: "Another tenant",
    against_guard: "Guard",
    owner_vs_tenant: "From owner",
    bank_loan: "Bank loan",
  };
  if (map[s]) return map[s];
  const t = s.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
