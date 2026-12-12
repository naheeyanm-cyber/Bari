import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { firstOfMonth, label, month, tk, today } from "../lib/format";
import { useSession } from "../lib/session";
import type { Invoice, LeaseSummary, PayMethod, UtilityType } from "../lib/types";
import { Button, ErrorNote, Field, Input, Select, Sheet } from "./ui";

const methods: PayMethod[] = ["cash", "bkash", "nagad", "rocket", "bank", "card"];
const utilityKinds: UtilityType[] = ["electricity", "gas", "water", "internet", "service_charge", "other"];

export function RecordPaymentSheet({ open, onClose, onDone, leases, invoices, leaseId, invoiceId }: {
  open: boolean; onClose: () => void; onDone: () => void; leases: LeaseSummary[]; invoices: Invoice[]; leaseId?: string; invoiceId?: string;
}) {
  const { showToast } = useSession();
  const nav = useNavigate();
  const [lease, setLease] = useState(leaseId ?? "");
  const [inv, setInv] = useState(invoiceId ?? "");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PayMethod>("bkash");
  const [reference, setReference] = useState("");
  const [paidOn, setPaidOn] = useState(today());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const openBills = useMemo(() => invoices.filter((i) => i.lease_id === lease && i.status !== "paid"), [invoices, lease]);

  useEffect(() => { if (open) { setLease(leaseId ?? ""); setInv(invoiceId ?? ""); setErr(null); setReference(""); setPaidOn(today()); } }, [open, leaseId, invoiceId]);
  useEffect(() => {
    if (!lease) return;
    const pick = invoiceId && openBills.some((b) => b.id === invoiceId) ? invoiceId : openBills[0]?.id ?? "";
    setInv(pick);
  }, [lease, openBills, invoiceId]);
  useEffect(() => {
    const b = openBills.find((x) => x.id === inv);
    setAmount(b ? String(b.total - b.amount_paid) : "");
  }, [inv, openBills]);

  async function save() {
    setErr(null);
    if (!lease || !Number(amount)) return setErr("Choose a tenant and enter an amount.");
    setBusy(true);
    try {
      const id = await api.recordPayment({ lease_id: lease, invoice_id: inv || null, amount: Number(amount), method, reference: reference || undefined, paid_on: paidOn });
      showToast("Payment recorded, slip created");
      onDone(); onClose();
      nav(`/slips/${id}`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Record a payment"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Save and create slip</Button></>}>
      <div className="flex flex-col gap-4">
        <Field label="Tenant">{(id) => (
          <Select id={id} value={lease} onChange={(e) => setLease(e.target.value)} disabled={Boolean(leaseId)}>
            <option value="">Choose a tenant</option>
            {leases.filter((l) => l.status !== "ended").map((l) => <option key={l.id} value={l.id}>{l.unit_label}, {l.tenant_name}</option>)}
          </Select>)}</Field>
        <Field label="Against bill" hint={lease && !openBills.length ? "No unpaid bills. The payment will be recorded on the account." : undefined}>{(id) => (
          <Select id={id} value={inv} onChange={(e) => setInv(e.target.value)} disabled={!lease}>
            <option value="">No specific bill</option>
            {openBills.map((b) => <option key={b.id} value={b.id}>{month(b.period)}, balance {tk(b.total - b.amount_paid)}</option>)}
          </Select>)}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (Tk)">{(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />}</Field>
          <Field label="Paid on">{(id) => <Input id={id} type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Method">{(id) => <Select id={id} value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>{methods.map((m) => <option key={m} value={m}>{label(m)}</option>)}</Select>}</Field>
          <Field label="Reference" hint="TrxID or cheque no.">{(id) => <Input id={id} value={reference} onChange={(e) => setReference(e.target.value)} />}</Field>
        </div>
        {err ? <ErrorNote message={err} /> : null}
      </div>
    </Sheet>
  );
}

export function AddUtilitySheet({ open, onClose, onDone, leases, leaseId }: { open: boolean; onClose: () => void; onDone: () => void; leases: LeaseSummary[]; leaseId?: string }) {
  const { showToast } = useSession();
  const [f, setF] = useState({ lease: leaseId ?? "", kind: "electricity" as UtilityType, period: firstOfMonth(0).slice(0, 7), amount: "", due: "", reference: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setF((x) => ({ ...x, lease: leaseId ?? x.lease, amount: "", reference: "" })); setErr(null); } }, [open, leaseId]);

  async function save() {
    if (!f.lease || !Number(f.amount)) return setErr("Choose a tenant and enter an amount.");
    setBusy(true);
    try {
      await api.addUtility({ lease_id: f.lease, kind: f.kind, period: f.period + "-01", amount: Number(f.amount), due_date: f.due || undefined, reference: f.reference || undefined });
      showToast("Utility bill added. It will roll into the next rent bill if unpaid.");
      onDone(); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Add a utility bill"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Add bill</Button></>}>
      <div className="flex flex-col gap-4">
        <Field label="Tenant">{(id) => (
          <Select id={id} value={f.lease} onChange={(e) => setF({ ...f, lease: e.target.value })} disabled={Boolean(leaseId)}>
            <option value="">Choose a tenant</option>
            {leases.filter((l) => l.status !== "ended").map((l) => <option key={l.id} value={l.id}>{l.unit_label}, {l.tenant_name}</option>)}
          </Select>)}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">{(id) => <Select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as UtilityType })}>{utilityKinds.map((k) => <option key={k} value={k}>{label(k)}</option>)}</Select>}</Field>
          <Field label="Month">{(id) => <Input id={id} type="month" value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (Tk)">{(id) => <Input id={id} inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^\d.]/g, "") })} />}</Field>
          <Field label="Due date">{(id) => <Input id={id} type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />}</Field>
        </div>
        <Field label="Account or meter no." hint="DESCO, Titas, WASA reference">{(id) => <Input id={id} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} />}</Field>
        {err ? <ErrorNote message={err} /> : null}
      </div>
    </Sheet>
  );
}

export function GenerateBillsSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { showToast } = useSession();
  const [period, setPeriod] = useState(firstOfMonth(0).slice(0, 7));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true); setErr(null);
    try {
      const n = await api.generateBills(period + "-01");
      showToast(n ? `${n} rent bills created` : "Every tenant already has a bill for that month");
      onDone(); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Create monthly rent bills"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Create bills</Button></>}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">One bill per active tenant: rent, service charge, approved extras and any unpaid utility bills. Tenants are notified straight away.</p>
        <Field label="Month">{(id) => <Input id={id} type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />}</Field>
        {err ? <ErrorNote message={err} /> : null}
      </div>
    </Sheet>
  );
}
