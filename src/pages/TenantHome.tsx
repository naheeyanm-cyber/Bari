import { ArrowRight, CarProfile, Megaphone, Receipt, Wrench, Warning } from "@phosphor-icons/react";
import { Link } from "react-router-dom";
import { useState } from "react";
import { Badge, Button, Empty, ErrorNote, Money, Panel, Row, SectionTitle, StatusBadge, cx } from "../components/ui";
import { api, useData } from "../lib/api";
import { date, daysUntil, label, month, shortDate } from "../lib/format";
import { useSession } from "../lib/session";

export function TenantHome() {
  const { profile } = useSession();
  const { data, error, loading, reload } = useData(async () => {
    const [leases, invoices, payments, utilities, maintenance, complaints] = await Promise.all([
      api.leases(), api.invoices(), api.payments(), api.utilities(), api.maintenance(), api.complaints(),
    ]);
    return { lease: leases.find((l) => l.status !== "ended") ?? leases[0] ?? null, invoices, payments, utilities, maintenance, complaints };
  });

  const first = profile?.full_name.split(" ")[0] ?? "";
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (loading || !data) return <HomeSkeleton />;
  const { lease, invoices, payments, utilities, maintenance, complaints } = data;

  if (!lease) return <NotLinked email={profile?.email ?? ""} onLinked={reload} />;

  const openBill = invoices.filter((i) => i.status !== "paid").sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  const days = daysUntil(openBill?.due_date);
  const looseUtil = utilities.filter((u) => u.status === "unpaid" && !u.invoice_id);
  const openIssues = maintenance.filter((m) => m.status === "open" || m.status === "in_progress");
  const ownerNotices = complaints.filter((c) => c.kind === "owner_vs_tenant" && c.status !== "resolved" && c.status !== "dismissed");

  return (
    <>
      <header className="mb-8">
        <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.025em] md:text-[32px]">Hi {first}</h1>
        <p className="mt-1.5 text-[15px] text-muted">Flat {lease.unit_label}, {lease.building_name}</p>
      </header>

      {lease.status === "notice" && lease.move_out_date ? (
        <div className="mb-4 flex items-center gap-3 rounded-[10px] border border-line bg-yellow-bg px-4 py-3 text-sm text-yellow-fg">
          <Warning size={18} weight="fill" /> You have given notice. Move-out date: {date(lease.move_out_date)}.
          <Link to="/lease" className="ml-auto font-medium underline underline-offset-2">Details</Link>
        </div>
      ) : null}
      {ownerNotices.map((c) => (
        <Link key={c.id} to="/requests?tab=complaints" className="mb-4 flex items-center gap-3 rounded-[10px] border border-line bg-red-bg px-4 py-3 text-sm text-red-fg">
          <Megaphone size={18} weight="fill" /> <span className="font-medium">Notice from your owner:</span> <span className="truncate">{c.subject}</span>
        </Link>
      ))}

      <div className="enter-stagger grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Due rent */}
        <div className="flex flex-col rounded-[10px] border border-line bg-sunken md:col-span-2 md:row-span-2">
          <div className="flex flex-1 flex-col p-6 sm:p-8">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted">Due rent</span>
              {openBill ? <StatusBadge status={days !== null && days < 0 ? "overdue" : openBill.status} /> : <Badge tone="green">All paid</Badge>}
            </div>
            <div className="mt-6">
              <Money value={lease.due_balance} className={cx("block text-[44px] font-semibold leading-none tracking-[-0.035em] sm:text-[56px]", lease.due_balance > 0 && days !== null && days < 0 && "text-red-fg")} />
              <p className="mt-3 text-[15px] text-ink-soft">
                {openBill
                  ? days === null ? "" : days < 0 ? `Overdue by ${-days} day${days === -1 ? "" : "s"}, was due ${shortDate(openBill.due_date)}`
                    : days === 0 ? "Due today" : `Due in ${days} day${days === 1 ? "" : "s"}, on ${shortDate(openBill.due_date)}`
                  : "Nothing to pay right now."}
              </p>
            </div>
            {openBill ? (
              <div className="mt-auto pt-8">
                <Link to={`/bills/${openBill.id}`} className="inline-flex h-10 items-center gap-2 rounded-[6px] bg-ink px-4 text-sm font-medium text-on-ink transition-transform hover:bg-ink-hover active:scale-[0.98]">
                  View {month(openBill.period).split(" ")[0]} bill <ArrowRight size={16} />
                </Link>
              </div>
            ) : null}
          </div>
        </div>

        <Link to="/lease" className="group">
          <Panel className="h-full p-5 transition-colors group-hover:border-line-strong">
            <p className="text-sm text-muted">Advance held</p>
            <Money value={lease.advance_balance} className="mt-2 block text-[26px] font-semibold tracking-[-0.02em]" />
            <p className="mt-1 text-[13px] text-muted">Refundable when you move out</p>
          </Panel>
        </Link>

        <Link to="/bills?tab=utilities" className="group">
          <Panel className="h-full p-5 transition-colors group-hover:border-line-strong">
            <p className="text-sm text-muted">Unpaid utilities</p>
            <Money value={looseUtil.reduce((s, u) => s + u.amount, 0)} className="mt-2 block text-[26px] font-semibold tracking-[-0.02em]" />
            <p className="mt-1 text-[13px] text-muted">{looseUtil.length ? looseUtil.map((u) => label(u.kind)).join(", ") : "All utilities paid"}</p>
          </Panel>
        </Link>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-10 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div>
          <SectionTitle action={<Link to="/bills?tab=slips" className="text-[13px] text-muted hover:text-ink">All slips</Link>}>Recent payments</SectionTitle>
          <Panel className="divide-y divide-line overflow-hidden">
            {payments.length ? payments.slice(0, 4).map((p) => (
              <Row key={p.id} to={`/slips/${p.id}`} icon={<Receipt size={18} />}
                title={p.period ? `Rent, ${month(p.period)}` : "Payment"}
                meta={`${date(p.paid_on)}, ${label(p.method)}`}
                right={<Money value={p.amount} className="font-medium" />} />
            )) : <Empty icon={<Receipt size={20} />} title="No payments yet" body="Slips appear here once your owner records a payment." />}
          </Panel>
        </div>

        <div>
          <SectionTitle>Need something?</SectionTitle>
          <div className="flex flex-col gap-2">
            {[
              { to: "/requests?tab=problems&new=1", icon: Wrench, t: "Report a problem", m: openIssues.length ? `${openIssues.length} open` : "Plumbing, power, lift" },
              { to: "/extras", icon: CarProfile, t: "Book an extra", m: "Garage, generator, storage" },
              { to: "/requests?tab=complaints&new=1", icon: Megaphone, t: "Make a complaint", m: "About a tenant or guard" },
            ].map(({ to, icon: Icon, t, m }) => (
              <Link key={to} to={to} className="flex items-center gap-3 rounded-[10px] border border-line bg-surface px-4 py-3 transition-colors hover:border-line-strong">
                <Icon size={20} className="text-ink-soft" />
                <div className="min-w-0 flex-1"><p className="text-sm font-medium">{t}</p><p className="truncate text-[13px] text-muted">{m}</p></div>
                <ArrowRight size={16} className="text-muted" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/** Tenant without a lease yet: explain the email match and let them confirm their email. */
function NotLinked({ email, onLinked }: { email: string; onLinked: () => void }) {
  const { showToast } = useSession();
  const [busy, setBusy] = useState(false);
  const [unverified, setUnverified] = useState(false);
  async function check() {
    setBusy(true);
    try {
      const r = await api.checkLink();
      setUnverified(r.needsVerification);
      if (r.linked) { showToast("Your flat is linked"); onLinked(); }
      else if (!r.needsVerification) showToast("No lease for this email yet");
    } catch (e) { showToast((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Panel>
      <Empty icon={<Receipt size={20} />} title="No flat linked yet"
        body={`Ask your homeowner to add you as a tenant using ${email}. Confirm your email with the link we sent, then check again.`}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" loading={busy} onClick={check}>Check again</Button>
            {unverified ? <Button onClick={async () => { await api.resendVerification(); showToast("Verification email sent"); }}>Resend email</Button> : null}
          </div>
        } />
    </Panel>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy="true">
      <div className="skeleton mb-3 h-8 w-40" /><div className="skeleton mb-8 h-4 w-56" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="skeleton h-64 md:col-span-2 md:row-span-2" /><div className="skeleton h-[120px]" /><div className="skeleton h-[120px]" />
      </div>
    </div>
  );
}
