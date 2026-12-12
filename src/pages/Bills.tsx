import { Drop, Fire, Lightning, Plus, Receipt, WifiHigh, Wrench, Note } from "@phosphor-icons/react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AddUtilitySheet, GenerateBillsSheet, RecordPaymentSheet } from "../components/OwnerSheets";
import { Button, Empty, ErrorNote, Money, PageHeader, Panel, Row, SkeletonList, StatusBadge, Tabs, Badge } from "../components/ui";
import { api, useData } from "../lib/api";
import { date, daysUntil, label, month, shortDate } from "../lib/format";
import { useSession } from "../lib/session";
import type { UtilityType } from "../lib/types";

type Tab = "bills" | "slips" | "utilities";
const utilIcon: Record<UtilityType, typeof Fire> = { electricity: Lightning, gas: Fire, water: Drop, internet: WifiHigh, service_charge: Wrench, other: Note };

export function Bills() {
  const { profile, showToast } = useSession();
  const owner = profile?.role === "owner";
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "bills";
  const [filter, setFilter] = useState<"all" | "open" | "paid">("all");
  const [sheet, setSheet] = useState<"pay" | "util" | "gen" | null>(null);

  const { data, error, loading, reload } = useData(async () => {
    const [invoices, payments, utilities, leases] = await Promise.all([api.invoices(), api.payments(), api.utilities(), owner ? api.leases() : Promise.resolve([])]);
    return { invoices, payments, utilities, leases };
  }, [owner]);

  const invoices = (data?.invoices ?? []).filter((i) => filter === "all" || (filter === "paid" ? i.status === "paid" : i.status !== "paid"));
  const groups = Object.entries(invoices.reduce<Record<string, typeof invoices>>((acc, i) => { (acc[i.period] ??= []).push(i); return acc; }, {}))
    .sort((a, b) => b[0].localeCompare(a[0]));
  const unpaidUtil = (data?.utilities ?? []).filter((u) => u.status === "unpaid" && !u.invoice_id).length;

  async function markPaid(id: string) {
    await api.markUtilityPaid(id);
    showToast("Marked as paid");
    reload();
  }

  return (
    <>
      <PageHeader title={owner ? "Billing" : "Bills and slips"}
        sub={owner ? "Rent bills, payments and utility bills for every flat" : "Your monthly rent bills, payment slips and utility bills"}
        actions={owner ? (
          <>
            <Button onClick={() => setSheet("util")}><Plus size={16} /> Utility bill</Button>
            <Button onClick={() => setSheet("gen")}>Create bills</Button>
            <Button variant="primary" onClick={() => setSheet("pay")}><Plus size={16} /> Record payment</Button>
          </>
        ) : null} />

      <Tabs<Tab> value={tab} onChange={(v) => setParams({ tab: v })} items={[
        { value: "bills", label: "Rent bills" },
        { value: "slips", label: "Slips" },
        { value: "utilities", label: "Utilities", count: unpaidUtil },
      ]} />

      {error ? <ErrorNote message={error} onRetry={reload} /> : null}

      {tab === "bills" ? (
        <>
          <div className="mb-3 flex gap-1.5 text-[13px]">
            {(["all", "open", "paid"] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={`h-7 rounded-full border px-3 font-medium transition-colors ${filter === f ? "border-ink bg-ink text-on-ink" : "border-line text-muted hover:text-ink"}`}>
                {f === "all" ? "All" : f === "open" ? "Unpaid" : "Paid"}
              </button>
            ))}
          </div>
          {loading ? <Panel><SkeletonList /></Panel> : invoices.length ? (
            <div className="flex flex-col gap-8">
              {groups.map(([period, rows]) => {
                const billed = rows.reduce((s, i) => s + i.total, 0);
                const got = rows.reduce((s, i) => s + i.amount_paid, 0);
                return (
                  <section key={period}>
                    <div className="mb-2.5 flex items-baseline justify-between gap-3 px-1">
                      <h2 className="text-[15px] font-semibold">{month(period)}</h2>
                      {owner ? <span className="text-[13px] text-muted"><Money value={got} className="text-ink" /> of <Money value={billed} /> collected</span> : null}
                    </div>
                    <Panel className="divide-y divide-line overflow-hidden">
                      {rows.map((i) => {
                        const d = daysUntil(i.due_date);
                        const overdue = i.status !== "paid" && d !== null && d < 0;
                        return (
                          <Row key={i.id} to={`/bills/${i.id}`} icon={owner ? <span className="text-[13px] font-semibold">{i.unit_label}</span> : <Receipt size={18} />}
                            title={owner ? i.tenant_name : `Rent bill, ${month(i.period)}`}
                            meta={<><span className="font-mono">{i.bill_no}</span>, due {shortDate(i.due_date)}</>}
                            right={<><Money value={i.status === "paid" ? i.total : i.total - i.amount_paid} className="font-medium" /><StatusBadge status={overdue ? "overdue" : i.status} /></>} />
                        );
                      })}
                    </Panel>
                  </section>
                );
              })}
            </div>
          ) : <Panel><Empty icon={<Receipt size={20} />} title={filter === "all" ? "No bills yet" : "Nothing here"}
              body={owner ? "Create this month's bills and every tenant gets one with rent, service charge, extras and utilities." : "Your owner hasn't issued a bill yet."}
              action={owner && filter === "all" ? <Button variant="primary" onClick={() => setSheet("gen")}>Create bills</Button> : undefined} /></Panel>}
        </>
      ) : null}

      {tab === "slips" ? (
        <Panel className="divide-y divide-line overflow-hidden">
          {loading ? <SkeletonList /> : data?.payments.length ? data.payments.map((p) => (
            <Row key={p.id} to={`/slips/${p.id}`} icon={<Receipt size={18} />}
              title={owner ? `${p.tenant_name}, ${p.unit_label}` : p.period ? `Rent, ${month(p.period)}` : "Payment"}
              meta={<><span className="font-mono">{p.slip_no}</span>, {date(p.paid_on)}, {label(p.method)}</>}
              right={<Money value={p.amount} className="font-medium" />} />
          )) : <Empty icon={<Receipt size={20} />} title="No slips yet" body="A slip is created automatically each time a payment is recorded." />}
        </Panel>
      ) : null}

      {tab === "utilities" ? (
        <Panel className="divide-y divide-line overflow-hidden">
          {loading ? <SkeletonList /> : data?.utilities.length ? data.utilities.map((u) => {
            const Icon = utilIcon[u.kind];
            const inv = data.invoices.find((i) => i.id === u.invoice_id);
            return (
              <Row key={u.id} icon={<Icon size={18} />}
                title={`${label(u.kind)}, ${month(u.period)}${owner ? ` (${u.unit_label})` : ""}`}
                meta={u.status === "paid" ? `Paid ${u.paid_on ? date(u.paid_on) : ""}` : inv ? `Added to rent bill ${inv.bill_no}` : u.due_date ? `Due ${date(u.due_date)}` : u.reference ?? "Unpaid"}
                right={<>
                  <Money value={u.amount} className="font-medium" />
                  <span className="flex items-center gap-2">
                    {inv && u.status === "unpaid" ? <Badge tone="blue">On bill</Badge> : <StatusBadge status={u.status} />}
                    {owner && u.status === "unpaid" && !u.invoice_id ? <button onClick={() => markPaid(u.id)} className="text-[12px] font-medium underline underline-offset-2">Mark paid</button> : null}
                  </span>
                </>} />
            );
          }) : <Empty icon={<Lightning size={20} />} title="No utility bills" body={owner ? "Add electricity, gas, water or internet bills per flat." : "Utility bills from your owner will show here."} />}
        </Panel>
      ) : null}

      {owner && data ? (
        <>
          <RecordPaymentSheet open={sheet === "pay"} onClose={() => setSheet(null)} onDone={reload} leases={data.leases} invoices={data.invoices} />
          <AddUtilitySheet open={sheet === "util"} onClose={() => setSheet(null)} onDone={reload} leases={data.leases} />
          <GenerateBillsSheet open={sheet === "gen"} onClose={() => setSheet(null)} onDone={reload} />
        </>
      ) : null}
    </>
  );
}
