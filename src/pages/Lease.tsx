import { ArrowLeft, Envelope, HandCoins, Phone, Plus, Receipt, SignOut as LeaveIcon, Vault } from "@phosphor-icons/react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AddUtilitySheet, RecordPaymentSheet } from "../components/OwnerSheets";
import { Button, Empty, ErrorNote, Field, Input, Money, Panel, Row, SectionTitle, Select, Sheet, StatusBadge, Textarea, cx } from "../components/ui";
import { api, useData } from "../lib/api";
import { addDays, date, label, month, shortDate, today, tk } from "../lib/format";
import { useSession } from "../lib/session";
import type { AdvanceType } from "../lib/types";

export function TenantLease() {
  const { data, error, loading, reload } = useData(() => api.leases());
  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (loading || !data) return <LeaseSkeleton />;
  const lease = data.find((l) => l.status !== "ended") ?? data[0];
  if (!lease) return <Panel><Empty icon={<Vault size={20} />} title="No lease yet" body="Once your homeowner adds you, your lease details appear here." /></Panel>;
  return <LeaseDetail id={lease.id} />;
}

export function LeasePage() {
  const { id = "" } = useParams();
  return <LeaseDetail id={id} back />;
}

function LeaseDetail({ id, back }: { id: string; back?: boolean }) {
  const { profile, showToast } = useSession();
  const owner = profile?.role === "owner";
  const nav = useNavigate();
  const [sheet, setSheet] = useState<"advance" | "notice" | "buy" | "pay" | "util" | "end" | null>(null);

  const { data, error, loading, reload } = useData(async () => {
    const [lease, ledger, invoices, payments, units, moveOuts, inquiries, leases] = await Promise.all([
      api.lease(id), api.advance(id), api.invoices(id), api.payments(id), api.units(), api.moveOuts(), api.inquiries(), owner ? api.leases() : Promise.resolve([]),
    ]);
    return {
      lease, ledger, invoices, payments, leases,
      unit: units.find((u) => u.id === lease.unit_id) ?? null,
      notice: moveOuts.find((m) => m.lease_id === id && m.status !== "withdrawn") ?? null,
      inquiry: inquiries.find((i) => i.lease_id === id) ?? null,
    };
  }, [id, owner]);

  if (error) return <ErrorNote message={error} onRetry={reload} />;
  if (loading || !data) return <LeaseSkeleton />;
  const { lease, ledger, invoices, payments, unit, notice, inquiry } = data;

  return (
    <>
      {back ? <button onClick={() => nav(-1)} className="mb-6 flex items-center gap-2 text-sm text-muted hover:text-ink"><ArrowLeft size={16} /> Back</button> : null}

      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.025em] md:text-[32px]">{owner ? lease.tenant_name : `Flat ${lease.unit_label}`}</h1>
            <StatusBadge status={lease.status} />
          </div>
          <p className="mt-1.5 text-[15px] text-muted">
            {owner ? `Flat ${lease.unit_label}, ${lease.building_name}` : lease.building_name}. Since {date(lease.start_date)}
          </p>
          {owner ? (
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-soft">
              {lease.tenant_phone ? <a href={`tel:${lease.tenant_phone.replace(/\s/g, "")}`} className="flex items-center gap-1.5 hover:underline"><Phone size={15} /> {lease.tenant_phone}</a> : null}
              <a href={`mailto:${lease.tenant_email}`} className="flex items-center gap-1.5 hover:underline"><Envelope size={15} /> {lease.tenant_email}</a>
              {!lease.tenant_id ? <span className="text-yellow-fg">Not signed up yet</span> : null}
            </div>
          ) : null}
        </div>
        {owner ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setSheet("util")}><Plus size={16} /> Utility bill</Button>
            {lease.status !== "ended" ? <Button variant="primary" onClick={() => setSheet("pay")}>Record payment</Button> : null}
          </div>
        ) : null}
      </header>

      <Panel className="grid grid-cols-2 gap-px overflow-hidden bg-line md:grid-cols-4 [&>*]:bg-surface">
        {[
          { k: "Monthly rent", v: <Money value={lease.monthly_rent} />, h: lease.service_charge ? `+ ${tk(lease.service_charge)} service` : `Due on the ${lease.due_day}th` },
          { k: "Due now", v: <Money value={lease.due_balance} className={lease.due_balance > 0 ? "text-red-fg" : ""} />, h: lease.next_due_date ? `Next due ${shortDate(lease.next_due_date)}` : "Nothing owed" },
          { k: "Advance held", v: <Money value={lease.advance_balance} />, h: "Security deposit" },
          { k: "Paid to date", v: <Money value={lease.total_paid} />, h: `${payments.length} slips` },
        ].map((s) => (
          <div key={s.k} className="flex flex-col gap-1 p-5">
            <span className="text-[13px] text-muted">{s.k}</span>
            <span className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">{s.v}</span>
            <span className="text-[13px] text-muted">{s.h}</span>
          </div>
        ))}
      </Panel>

      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-10">
          <section>
            <SectionTitle action={owner ? <Button size="sm" onClick={() => setSheet("advance")}><Plus size={14} /> Entry</Button> : null}>Advance payment</SectionTitle>
            <Panel className="divide-y divide-line overflow-hidden">
              {ledger.length ? ledger.map((a) => (
                <Row key={a.id} icon={<Vault size={18} />} title={a.note || label(a.entry_type)} meta={`${label(a.entry_type)}, ${date(a.entry_date)}`}
                  right={<span className={cx("num font-medium", a.entry_type === "deposit" ? "text-green-fg" : "text-ink")}>{a.entry_type === "deposit" ? "+" : "-"}{tk(a.amount)}</span>} />
              )) : <Empty icon={<Vault size={20} />} title="No advance recorded" body={owner ? "Record the advance you took at move-in so both of you see the same balance." : "Your owner hasn't recorded an advance."} />}
              {ledger.length ? (
                <div className="flex items-center justify-between bg-sunken px-5 py-3 text-sm"><span className="text-muted">Balance</span><Money value={lease.advance_balance} className="font-semibold" /></div>
              ) : null}
            </Panel>
          </section>

          <section>
            <SectionTitle action={<Link to="/bills" className="text-[13px] text-muted hover:text-ink">All bills</Link>}>Rent bills</SectionTitle>
            <Panel className="divide-y divide-line overflow-hidden">
              {invoices.length ? invoices.slice(0, 6).map((i) => (
                <Row key={i.id} to={`/bills/${i.id}`} icon={<Receipt size={18} />} title={month(i.period)} meta={<span className="font-mono">{i.bill_no}</span>}
                  right={<><Money value={i.total} className="font-medium" /><StatusBadge status={i.status} /></>} />
              )) : <Empty icon={<Receipt size={20} />} title="No bills yet" />}
            </Panel>
          </section>
        </div>

        <div className="flex flex-col gap-10">
          {/* Move-out */}
          <section>
            <SectionTitle>Moving out</SectionTitle>
            <Panel className="p-5">
              {notice ? (
                <>
                  <div className="flex items-center justify-between gap-3"><p className="font-medium">Leaving {date(notice.planned_date)}</p><StatusBadge status={notice.status} /></div>
                  {notice.reason ? <p className="mt-1 text-sm text-muted">{notice.reason}</p> : null}
                  {notice.owner_note ? <p className="mt-3 rounded-[8px] bg-sunken px-3 py-2 text-sm"><span className="text-muted">Owner: </span>{notice.owner_note}</p> : null}
                  <p className="mt-3 text-[13px] text-muted">Advance of <Money value={lease.advance_balance} className="font-medium text-ink" /> is settled after the flat is checked.</p>
                  {!owner && notice.status !== "acknowledged" ? (
                    <Button size="sm" className="mt-4" onClick={async () => { await api.updateNotice(notice.id, "withdrawn"); showToast("Notice withdrawn"); reload(); }}>Withdraw notice</Button>
                  ) : null}
                  {owner && lease.status !== "ended" ? <Button size="sm" variant="danger" className="mt-4" onClick={() => setSheet("end")}>End lease</Button> : null}
                </>
              ) : owner ? (
                <>
                  <p className="text-sm text-muted">No notice given.</p>
                  {lease.status !== "ended" ? <Button size="sm" variant="danger" className="mt-4" onClick={() => setSheet("end")}>End lease</Button> : null}
                </>
              ) : (
                <>
                  <p className="text-sm text-muted">Planning to leave? Let your owner know in advance. Two months' notice is common in Dhaka.</p>
                  <Button className="mt-4" onClick={() => setSheet("notice")}><LeaveIcon size={16} /> Give notice</Button>
                </>
              )}
            </Panel>
          </section>

          {/* Buy the flat */}
          <section>
            <SectionTitle>Buying this flat</SectionTitle>
            <Panel className="p-5">
              {inquiry ? (
                <>
                  <div className="flex items-center justify-between gap-3"><p className="font-medium">{inquiry.offer_amount ? `Offer ${tk(inquiry.offer_amount)}` : "Interest sent"}</p><StatusBadge status={inquiry.status} /></div>
                  <p className="mt-1 text-sm text-muted">{label(inquiry.payment_plan)}, sent {date(inquiry.created_at.slice(0, 10))}</p>
                  {inquiry.owner_reply ? <p className="mt-3 rounded-[8px] bg-sunken px-3 py-2 text-sm"><span className="text-muted">Owner: </span>{inquiry.owner_reply}</p> : null}
                </>
              ) : owner ? (
                <p className="text-sm text-muted">{unit?.is_for_sale ? `Listed for sale at ${tk(unit.asking_price)}. No offer from this tenant yet.` : "Not listed for sale."}</p>
              ) : (
                <>
                  {unit?.is_for_sale ? (
                    <p className="text-sm"><span className="text-muted">Your owner is open to selling. Asking price </span><Money value={unit.asking_price} className="font-semibold" /></p>
                  ) : <p className="text-sm text-muted">Like living here? Ask your owner whether they'd sell this flat to you.</p>}
                  <Button className="mt-4" onClick={() => setSheet("buy")}><HandCoins size={16} /> Ask to buy</Button>
                </>
              )}
            </Panel>
          </section>
        </div>
      </div>

      <AdvanceSheet open={sheet === "advance"} onClose={() => setSheet(null)} leaseId={lease.id} onDone={reload} />
      <NoticeSheet open={sheet === "notice"} onClose={() => setSheet(null)} leaseId={lease.id} onDone={reload} />
      <BuySheet open={sheet === "buy"} onClose={() => setSheet(null)} leaseId={lease.id} unitId={lease.unit_id} asking={unit?.asking_price ?? null} onDone={reload} />
      {owner ? (
        <>
          <RecordPaymentSheet open={sheet === "pay"} onClose={() => setSheet(null)} onDone={reload} leases={data.leases} invoices={invoices} leaseId={lease.id} />
          <AddUtilitySheet open={sheet === "util"} onClose={() => setSheet(null)} onDone={reload} leases={data.leases} leaseId={lease.id} />
          <Sheet open={sheet === "end"} onClose={() => setSheet(null)} title="End this lease?"
            footer={<><Button onClick={() => setSheet(null)}>Keep lease</Button><Button variant="danger" onClick={async () => { await api.endLease(lease.id); showToast("Lease ended. The flat is now vacant."); setSheet(null); reload(); }}>End lease</Button></>}>
            <p className="text-sm text-muted">{lease.tenant_name} will no longer receive bills and Flat {lease.unit_label} becomes vacant. Bills, slips and the advance ledger stay on record. Remember to settle the advance balance of <Money value={lease.advance_balance} className="font-medium text-ink" /> first.</p>
          </Sheet>
        </>
      ) : null}
    </>
  );
}

function AdvanceSheet({ open, onClose, leaseId, onDone }: { open: boolean; onClose: () => void; leaseId: string; onDone: () => void }) {
  const { showToast } = useSession();
  const [type, setType] = useState<AdvanceType>("deduction");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title="Advance entry"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!Number(amount)} onClick={async () => {
        setBusy(true);
        try { await api.addAdvance(leaseId, type, Number(amount), note); showToast("Advance updated"); setAmount(""); setNote(""); onDone(); onClose(); } finally { setBusy(false); }
      }}>Save</Button></>}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">{(id) => <Select id={id} value={type} onChange={(e) => setType(e.target.value as AdvanceType)}>
            <option value="deposit">Deposit (received)</option><option value="deduction">Deduction (damage, dues)</option><option value="refund">Refund (returned)</option>
          </Select>}</Field>
          <Field label="Amount (Tk)">{(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />}</Field>
        </div>
        <Field label="Reason" hint="The tenant sees this">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
    </Sheet>
  );
}

function NoticeSheet({ open, onClose, leaseId, onDone }: { open: boolean; onClose: () => void; leaseId: string; onDone: () => void }) {
  const { showToast } = useSession();
  const [when, setWhen] = useState(addDays(today(), 60));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet open={open} onClose={onClose} title="Give move-out notice"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={async () => {
        if (when < today()) return setErr("Choose a future date.");
        setBusy(true); setErr(null);
        try { await api.giveNotice(leaseId, when, reason); showToast("Your owner has been notified"); onDone(); onClose(); }
        catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
      }}>Notify owner</Button></>}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">Your owner gets a notification right away. You can withdraw the notice until they acknowledge it.</p>
        <Field label="Moving out on">{(id) => <Input id={id} type="date" min={today()} value={when} onChange={(e) => setWhen(e.target.value)} />}</Field>
        <Field label="Reason (optional)">{(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        {err ? <ErrorNote message={err} /> : null}
      </div>
    </Sheet>
  );
}

function BuySheet({ open, onClose, leaseId, unitId, asking, onDone }: { open: boolean; onClose: () => void; leaseId: string; unitId: string; asking: number | null; onDone: () => void }) {
  const { showToast } = useSession();
  const [offer, setOffer] = useState("");
  const [plan, setPlan] = useState("full");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet open={open} onClose={onClose} title="Ask to buy this flat"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={async () => {
        setBusy(true); setErr(null);
        try { await api.addInquiry({ unit_id: unitId, lease_id: leaseId, offer_amount: Number(offer) || null, payment_plan: plan, message: msg }); showToast("Sent to your owner"); onDone(); onClose(); }
        catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
      }}>Send request</Button></>}>
      <div className="flex flex-col gap-4">
        {asking ? <p className="text-sm text-muted">Asking price: <Money value={asking} className="font-medium text-ink" /></p> : null}
        <Field label="Your offer (Tk, optional)" hint="Leave blank to just start the conversation">{(id) => <Input id={id} inputMode="numeric" value={offer} onChange={(e) => setOffer(e.target.value.replace(/[^\d]/g, ""))} placeholder="e.g. 15000000" />}</Field>
        <Field label="How would you pay?">{(id) => <Select id={id} value={plan} onChange={(e) => setPlan(e.target.value)}>
          <option value="full">Full payment</option><option value="installment">Installments</option><option value="bank_loan">Bank home loan</option>
        </Select>}</Field>
        <Field label="Message">{(id) => <Textarea id={id} value={msg} onChange={(e) => setMsg(e.target.value)} />}</Field>
        {err ? <ErrorNote message={err} /> : null}
      </div>
    </Sheet>
  );
}

function LeaseSkeleton() {
  return <div aria-busy="true"><div className="skeleton mb-3 h-9 w-56" /><div className="skeleton mb-8 h-4 w-72" /><div className="skeleton h-28" /><div className="mt-10 grid gap-10 lg:grid-cols-2"><div className="skeleton h-64" /><div className="skeleton h-64" /></div></div>;
}
