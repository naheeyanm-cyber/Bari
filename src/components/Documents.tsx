import type { Invoice, Payment, UtilityBill } from "../lib/types";
import { date, label, month, tk } from "../lib/format";
import { StatusBadge, cx } from "./ui";

/** Taka amount in words, Bangladeshi style (lakh / crore). Used on slips. */
export function takaInWords(n: number): string {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x: number) => (x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]}${x % 10 ? " " + ones[x % 10] : ""}`);
  const three = (x: number) => [x >= 100 ? `${ones[Math.floor(x / 100)]} Hundred` : "", two(x % 100)].filter(Boolean).join(" ");
  let v = Math.round(n);
  if (v === 0) return "Zero Taka only";
  const parts: string[] = [];
  const crore = Math.floor(v / 1e7); v %= 1e7;
  const lakh = Math.floor(v / 1e5); v %= 1e5;
  const thousand = Math.floor(v / 1e3); v %= 1e3;
  if (crore) parts.push(`${three(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (v) parts.push(three(v));
  return `${parts.join(" ")} Taka only`;
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={cx("flex items-baseline justify-between gap-6 py-2", strong && "font-semibold")}>
      <span className={strong ? "" : "text-muted"}>{k}</span>
      <span className="num text-right">{v}</span>
    </div>
  );
}

export function SlipDocument({ p, compact }: { p: Payment; compact?: boolean }) {
  return (
    <article className={cx("print-sheet rounded-[10px] border border-line bg-surface", compact ? "p-6" : "p-6 sm:p-10")}>
      <div className="flex items-start justify-between gap-6">
        <div>
          <p className="text-[13px] font-medium text-muted">Rent slip</p>
          <p className="mt-1 font-mono text-[15px] tracking-tight">{p.slip_no}</p>
        </div>
        <div className="text-right">
          <p className="font-semibold">{p.building_name}</p>
          <p className="max-w-[28ch] text-[13px] text-muted">{p.building_address}</p>
        </div>
      </div>

      <div className="my-6 border-t border-dashed border-line-strong" />

      <p className="text-[13px] text-muted">Received from</p>
      <p className="mt-0.5 text-lg font-semibold tracking-[-0.01em]">{p.tenant_name}, Flat {p.unit_label}</p>

      <div className="mt-6 rounded-[8px] bg-sunken px-5 py-4">
        <p className="text-[13px] text-muted">Amount received</p>
        <p className="num mt-0.5 text-[34px] font-semibold leading-tight tracking-[-0.03em]">{tk(p.amount)}</p>
        <p className="mt-1 text-[13px] text-ink-soft">{takaInWords(p.amount)}</p>
      </div>

      <div className="mt-5 divide-y divide-line text-[14px]">
        {p.period ? <Line k="For" v={`Rent, ${month(p.period)}`} /> : null}
        {p.bill_no ? <Line k="Against bill" v={p.bill_no} /> : null}
        <Line k="Paid on" v={date(p.paid_on)} />
        <Line k="Method" v={label(p.method)} />
        {p.reference ? <Line k="Reference" v={p.reference} /> : null}
      </div>

      {!compact ? (
        <div className="mt-12 grid grid-cols-2 gap-10 text-[13px] text-muted">
          <div className="border-t border-line-strong pt-2">Tenant</div>
          <div className="border-t border-line-strong pt-2 text-right">Received by (owner)</div>
        </div>
      ) : null}
    </article>
  );
}

export function BillDocument({ inv, utilities }: { inv: Invoice; utilities: UtilityBill[] }) {
  const balance = inv.total - inv.amount_paid;
  return (
    <article className="print-sheet rounded-[10px] border border-line bg-surface p-6 sm:p-10">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-muted">Rent bill</p>
          <p className="mt-1 text-2xl font-semibold tracking-[-0.02em]">{month(inv.period)}</p>
          <p className="mt-1 font-mono text-[13px] text-muted">{inv.bill_no}</p>
        </div>
        <div className="sm:text-right">
          <p className="font-semibold">{inv.building_name}</p>
          <p className="max-w-[30ch] text-[13px] text-muted">{inv.building_address}</p>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-6 text-[14px] sm:grid-cols-3">
        <div><p className="text-[13px] text-muted">Billed to</p><p className="mt-0.5 font-medium">{inv.tenant_name}</p></div>
        <div><p className="text-[13px] text-muted">Flat</p><p className="mt-0.5 font-medium">{inv.unit_label}</p></div>
        <div><p className="text-[13px] text-muted">Due by</p><p className="mt-0.5 font-medium">{date(inv.due_date)}</p></div>
      </div>

      <div className="mt-8 divide-y divide-line border-t border-line text-[14px]">
        <Line k="House rent" v={tk(inv.rent)} />
        {inv.service_charge ? <Line k="Service charge (lift, guard, cleaning)" v={tk(inv.service_charge)} /> : null}
        {utilities.length
          ? utilities.map((u) => <Line key={u.id} k={`${label(u.kind)}, ${month(u.period)}`} v={tk(u.amount)} />)
          : inv.utilities ? <Line k="Utilities" v={tk(inv.utilities)} /> : null}
        {inv.extras ? <Line k="Extras (garage, generator, parking)" v={tk(inv.extras)} /> : null}
        {inv.adjustments ? <Line k="Adjustments" v={tk(inv.adjustments)} /> : null}
        <Line k="Total" v={tk(inv.total)} strong />
        {inv.amount_paid ? <Line k="Paid so far" v={`- ${tk(inv.amount_paid)}`} /> : null}
      </div>

      <div className="mt-6 flex items-center justify-between gap-4 rounded-[8px] bg-sunken px-5 py-4">
        <div>
          <p className="text-[13px] text-muted">Balance</p>
          <p className="num text-[28px] font-semibold leading-tight tracking-[-0.02em]">{tk(Math.max(balance, 0))}</p>
        </div>
        <StatusBadge status={inv.status} />
      </div>

      {inv.notes ? <p className="mt-6 text-[13px] text-muted">{inv.notes}</p> : null}
      <p className="mt-8 text-[12px] text-muted">Pay by bKash, Nagad, bank transfer or cash. Ask for a rent slip for every payment.</p>
    </article>
  );
}
