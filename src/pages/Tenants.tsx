import { Plus, UserList } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Button, Empty, ErrorNote, Field, Input, Money, PageHeader, Panel, Row, Select, Sheet, SkeletonList, StatusBadge } from "../components/ui";
import { api, useData } from "../lib/api";
import { date, firstOfMonth } from "../lib/format";
import { useSession } from "../lib/session";
import type { Unit } from "../lib/types";

export function Tenants() {
  const [adding, setAdding] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  const { data, error, loading, reload } = useData(async () => {
    const [leases, units] = await Promise.all([api.leases(), api.units()]);
    return { leases, units };
  });
  const list = (data?.leases ?? []).filter((l) => showEnded || l.status !== "ended");
  const occupied = new Set((data?.leases ?? []).filter((l) => l.status !== "ended").map((l) => l.unit_id));
  const vacant = (data?.units ?? []).filter((u) => !occupied.has(u.id));

  return (
    <>
      <PageHeader title="Tenants" sub={data ? `${data.leases.filter((l) => l.status !== "ended").length} households, ${vacant.length} vacant flat${vacant.length === 1 ? "" : "s"}` : " "}
        actions={<Button variant="primary" onClick={() => setAdding(true)} disabled={!vacant.length}><Plus size={16} /> Add tenant</Button>} />
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}

      <Panel className="overflow-hidden">
        <div className="hidden grid-cols-[minmax(0,2.2fr)_1fr_1fr_1fr_90px] gap-4 border-b border-line bg-sunken px-5 py-2.5 text-[12px] font-medium text-muted md:grid">
          <span>Tenant</span><span className="text-right">Rent</span><span className="text-right">Due</span><span className="text-right">Advance</span><span className="text-right">Status</span>
        </div>
        <div className="divide-y divide-line">
          {loading ? <SkeletonList /> : list.length ? list.map((l) => (
            <div key={l.id}>
              <div className="md:hidden">
                <Row to={`/tenants/${l.id}`} icon={<span className="text-[13px] font-semibold">{l.unit_label}</span>} title={l.tenant_name}
                  meta={<>Rent <Money value={l.monthly_rent} /></>}
                  right={<><Money value={l.due_balance} className={l.due_balance > 0 ? "font-medium text-red-fg" : "font-medium"} /><StatusBadge status={l.status} /></>} />
              </div>
              <a href={`#/tenants/${l.id}`} className="hidden grid-cols-[minmax(0,2.2fr)_1fr_1fr_1fr_90px] items-center gap-4 px-5 py-3.5 text-sm transition-colors hover:bg-sunken md:grid">
                <span className="flex min-w-0 items-center gap-4">
                  <span className="grid size-9 shrink-0 place-items-center rounded-[8px] border border-line bg-sunken text-[13px] font-semibold">{l.unit_label}</span>
                  <span className="min-w-0"><span className="block truncate text-[15px] font-medium">{l.tenant_name}</span><span className="block truncate text-[13px] text-muted">{l.move_out_date ? `Leaving ${date(l.move_out_date)}` : `Since ${date(l.start_date)}`}</span></span>
                </span>
                <Money value={l.monthly_rent + l.service_charge} className="text-right" />
                <Money value={l.due_balance} className={l.due_balance > 0 ? "text-right font-medium text-red-fg" : "text-right text-muted"} />
                <Money value={l.advance_balance} className="text-right" />
                <span className="text-right"><StatusBadge status={l.status} /></span>
              </a>
            </div>
          )) : <Empty icon={<UserList size={20} />} title="No tenants yet" body="Add a tenant with their email. When they sign up with that email, they see their bills automatically." action={vacant.length ? <Button variant="primary" onClick={() => setAdding(true)}>Add tenant</Button> : undefined} />}
        </div>
      </Panel>
      {(data?.leases ?? []).some((l) => l.status === "ended") ? (
        <button onClick={() => setShowEnded(!showEnded)} className="mt-4 text-[13px] text-muted underline underline-offset-2 hover:text-ink">{showEnded ? "Hide past tenants" : "Show past tenants"}</button>
      ) : null}

      <AddTenantSheet open={adding} onClose={() => setAdding(false)} vacant={vacant} onDone={reload} />
    </>
  );
}

function AddTenantSheet({ open, onClose, vacant, onDone }: { open: boolean; onClose: () => void; vacant: Unit[]; onDone: () => void }) {
  const { showToast } = useSession();
  const blank = { unit: "", name: "", email: "", phone: "", start: firstOfMonth(1), rent: "", service: "", dueDay: "5", advance: "" };
  const [f, setF] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setF(blank); setErr(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const num = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value.replace(/[^\d]/g, "") });

  function pickUnit(id: string) {
    const u = vacant.find((x) => x.id === id);
    setF({ ...f, unit: id, rent: u ? String(u.base_rent) : "", service: u ? String(u.service_charge) : "", advance: u ? String(u.base_rent * 2) : "" });
  }

  async function save() {
    if (!f.unit || !f.name.trim() || !f.email.includes("@") || !Number(f.rent)) return setErr("Flat, name, email and rent are required.");
    setBusy(true); setErr(null);
    try {
      await api.addLease({ unit_id: f.unit, tenant_name: f.name.trim(), tenant_email: f.email.trim().toLowerCase(), tenant_phone: f.phone || undefined, start_date: f.start, monthly_rent: Number(f.rent), service_charge: Number(f.service) || 0, due_day: Math.min(Math.max(Number(f.dueDay) || 5, 1), 28), advance: Number(f.advance) || 0 });
      showToast(`${f.name} added`);
      onDone(); onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Add a tenant"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={save}>Add tenant</Button></>}>
      <div className="flex flex-col gap-4">
        <Field label="Flat">{(id) => <Select id={id} value={f.unit} onChange={(e) => pickUnit(e.target.value)}><option value="">Choose a vacant flat</option>{vacant.map((u) => <option key={u.id} value={u.id}>{u.label}{u.bedrooms ? `, ${u.bedrooms} bed` : ""}</option>)}</Select>}</Field>
        <Field label="Tenant name">{(id) => <Input id={id} value={f.name} onChange={set("name")} />}</Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Email" hint="They sign up with this to see their bills">{(id) => <Input id={id} type="email" value={f.email} onChange={set("email")} />}</Field>
          <Field label="Mobile">{(id) => <Input id={id} type="tel" value={f.phone} onChange={set("phone")} placeholder="01XXX-XXXXXX" />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Monthly rent (Tk)">{(id) => <Input id={id} inputMode="numeric" value={f.rent} onChange={num("rent")} />}</Field>
          <Field label="Service charge (Tk)">{(id) => <Input id={id} inputMode="numeric" value={f.service} onChange={num("service")} />}</Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Start date" className="col-span-2">{(id) => <Input id={id} type="date" value={f.start} onChange={set("start")} />}</Field>
          <Field label="Due day">{(id) => <Input id={id} inputMode="numeric" value={f.dueDay} onChange={num("dueDay")} />}</Field>
        </div>
        <Field label="Advance received (Tk)" hint="Usually two months' rent">{(id) => <Input id={id} inputMode="numeric" value={f.advance} onChange={num("advance")} />}</Field>
        {err ? <ErrorNote message={err} /> : null}
      </div>
    </Sheet>
  );
}
