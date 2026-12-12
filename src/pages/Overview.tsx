import { ArrowRight, CarProfile, ChatCircleText, CheckCircle, HandCoins, SignOut as LeaveIcon, Wrench } from "@phosphor-icons/react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, Empty, ErrorNote, Money, PageHeader, Panel, Row, SectionTitle, StatusBadge } from "../components/ui";
import { api, useData } from "../lib/api";
import { daysUntil, firstOfMonth, month, shortDate } from "../lib/format";
import { useSession } from "../lib/session";

export function Overview() {
  const { showToast } = useSession();
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useData(async () => {
    const [leases, units, buildings, payments, invoices, maintenance, bookings, moveOuts, inquiries, complaints] = await Promise.all([
      api.leases(), api.units(), api.buildings(), api.payments(), api.invoices(), api.maintenance(), api.bookings(), api.moveOuts(), api.inquiries(), api.complaints(),
    ]);
    return { leases, units, buildings, payments, invoices, maintenance, bookings, moveOuts, inquiries, complaints };
  });

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (loading || !data) return <div aria-busy="true"><div className="skeleton mb-8 h-9 w-64" /><div className="skeleton h-28" /><div className="mt-10 grid gap-6 md:grid-cols-2"><div className="skeleton h-72" /><div className="skeleton h-72" /></div></div>;

  const { leases, units, buildings, payments, invoices, maintenance, bookings, moveOuts, inquiries, complaints } = data;
  const live = leases.filter((l) => l.status !== "ended");
  const thisMonth = firstOfMonth(0);
  const collected = payments.filter((p) => p.paid_on >= thisMonth).reduce((s, p) => s + p.amount, 0);
  const outstanding = live.reduce((s, l) => s + Math.max(l.due_balance, 0), 0);
  const advanceHeld = live.reduce((s, l) => s + l.advance_balance, 0);
  const owing = live.filter((l) => l.due_balance > 0).sort((a, b) => (a.next_due_date ?? "").localeCompare(b.next_due_date ?? ""));
  const billedThisMonth = invoices.some((i) => i.period === thisMonth);

  const attention = [
    { n: maintenance.filter((m) => m.status === "open").length, urgent: maintenance.some((m) => m.status === "open" && m.priority === "urgent"), icon: Wrench, t: "Problems reported", to: "/requests?tab=problems" },
    { n: complaints.filter((c) => c.kind !== "owner_vs_tenant" && (c.status === "open" || c.status === "reviewing")).length, icon: ChatCircleText, t: "Complaints to review", to: "/requests?tab=complaints" },
    { n: bookings.filter((b) => b.status === "requested").length, icon: CarProfile, t: "Extras waiting for approval", to: "/requests?tab=bookings" },
    { n: moveOuts.filter((m) => m.status === "submitted").length, icon: LeaveIcon, t: "Tenants planning to leave", to: "/requests?tab=moveouts" },
    { n: inquiries.filter((i) => i.status === "sent" || i.status === "discussing").length, icon: HandCoins, t: "Offers to buy a flat", to: "/requests?tab=offers" },
  ].filter((a) => a.n > 0);

  async function generate() {
    setBusy(true);
    try {
      const n = await api.generateBills(thisMonth);
      showToast(n ? `${n} rent bills created for ${month(thisMonth)}` : "Bills for this month already exist");
      reload();
    } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader title={buildings.map((b) => b.name).join(", ") || "Overview"}
        sub={`${live.length} of ${units.length} flats rented, ${month(thisMonth)}`}
        actions={!billedThisMonth ? <Button variant="primary" loading={busy} onClick={generate}>Create {month(thisMonth).split(" ")[0]} bills</Button> : null} />

      <Panel className="grid grid-cols-2 gap-px overflow-hidden bg-line md:grid-cols-4 [&>*]:bg-surface">
        <div className="flex flex-col gap-1 p-5">
          <span className="text-[13px] text-muted">Outstanding</span>
          <Money value={outstanding} className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-red-fg" />
          <span className="text-[13px] text-muted">{owing.length} tenant{owing.length === 1 ? "" : "s"}</span>
        </div>
        <div className="flex flex-col gap-1 p-5">
          <span className="text-[13px] text-muted">Collected this month</span>
          <Money value={collected} className="text-[26px] font-semibold leading-tight tracking-[-0.02em]" />
          <span className="text-[13px] text-muted">{payments.filter((p) => p.paid_on >= thisMonth).length} slips issued</span>
        </div>
        <div className="flex flex-col gap-1 p-5">
          <span className="text-[13px] text-muted">Occupancy</span>
          <span className="num text-[26px] font-semibold leading-tight tracking-[-0.02em]">{units.length ? Math.round((live.length / units.length) * 100) : 0}%</span>
          <span className="text-[13px] text-muted">{units.length - live.length} vacant</span>
        </div>
        <div className="flex flex-col gap-1 p-5">
          <span className="text-[13px] text-muted">Advance held</span>
          <Money value={advanceHeld} className="text-[26px] font-semibold leading-tight tracking-[-0.02em]" />
          <span className="text-[13px] text-muted">Across all tenants</span>
        </div>
      </Panel>

      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div>
          <SectionTitle action={<Link to="/tenants" className="text-[13px] text-muted hover:text-ink">All tenants</Link>}>Who owes rent</SectionTitle>
          <Panel className="divide-y divide-line overflow-hidden">
            {owing.length ? owing.map((l) => {
              const d = daysUntil(l.next_due_date);
              return (
                <Row key={l.id} to={`/tenants/${l.id}`}
                  icon={<span className="text-[13px] font-semibold">{l.unit_label}</span>}
                  title={l.tenant_name}
                  meta={d === null ? "Utilities unpaid" : d < 0 ? `Overdue ${-d} days` : d === 0 ? "Due today" : `Due ${shortDate(l.next_due_date)}`}
                  right={<><Money value={l.due_balance} className="font-medium" />{d !== null && d < 0 ? <StatusBadge status="overdue" /> : null}</>} />
              );
            }) : <Empty icon={<CheckCircle size={20} />} title="Everyone is paid up" body="New bills will show here once you create them." />}
          </Panel>
        </div>

        <div>
          <SectionTitle>Needs your attention</SectionTitle>
          {attention.length ? (
            <div className="flex flex-col gap-2">
              {attention.map(({ n, icon: Icon, t, to, urgent }) => (
                <Link key={to} to={to} className="flex items-center gap-3 rounded-[10px] border border-line bg-surface px-4 py-3.5 transition-colors hover:border-line-strong">
                  <span className="num grid size-8 place-items-center rounded-[8px] bg-sunken text-sm font-semibold">{n}</span>
                  <span className="flex-1 text-sm font-medium">{t}</span>
                  {urgent ? <StatusBadge status="urgent" /> : <Icon size={18} className="text-muted" />}
                  <ArrowRight size={16} className="text-muted" />
                </Link>
              ))}
            </div>
          ) : (
            <Panel><Empty icon={<CheckCircle size={20} />} title="Nothing waiting" body="Problems, complaints and requests from tenants land here." /></Panel>
          )}
        </div>
      </div>
    </>
  );
}
