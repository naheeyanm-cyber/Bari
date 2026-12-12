import { CarProfile, ChatCircleText, HandCoins, Megaphone, Plus, ShieldCheck, SignOut as LeaveIcon, UsersThree, Wrench } from "@phosphor-icons/react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Badge, Button, Empty, ErrorNote, Field, Input, Money, PageHeader, Panel, Row, Select, Sheet, SkeletonList, StatusBadge, Tabs, Textarea, cx } from "../components/ui";
import { api, useData } from "../lib/api";
import { date, label, relative, tk } from "../lib/format";
import { useSession } from "../lib/session";
import type { Booking, Complaint, ComplaintKind, Guard, Inquiry, LeaseSummary, Maintenance, MoveOut, Neighbor, Priority } from "../lib/types";

type Tab = "problems" | "complaints" | "bookings" | "moveouts" | "offers";
const categories = ["plumbing", "electrical", "gas", "lift", "water", "appliance", "pest", "other"];

export function Requests() {
  const { profile } = useSession();
  const owner = profile?.role === "owner";
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") as Tab) || "problems";
  const creating = params.get("new") === "1";
  const closeCreate = () => setParams({ tab });

  const { data, error, loading, reload } = useData(async () => {
    const [maintenance, complaints, bookings, moveOuts, inquiries, leases, guards, neighbors] = await Promise.all([
      api.maintenance(), api.complaints(), owner ? api.bookings() : Promise.resolve([]), owner ? api.moveOuts() : Promise.resolve([]),
      owner ? api.inquiries() : Promise.resolve([]), api.leases(), api.guards(), owner ? Promise.resolve([]) : api.neighbors(),
    ]);
    return { maintenance, complaints, bookings, moveOuts, inquiries, leases, guards, neighbors };
  }, [owner]);

  const counts = useMemo(() => ({
    problems: data?.maintenance.filter((m) => m.status === "open").length ?? 0,
    complaints: data?.complaints.filter((c) => c.status === "open" && (owner ? c.kind !== "owner_vs_tenant" : c.kind === "owner_vs_tenant")).length ?? 0,
    bookings: data?.bookings.filter((b) => b.status === "requested").length ?? 0,
    moveouts: data?.moveOuts.filter((m) => m.status === "submitted").length ?? 0,
    offers: data?.inquiries.filter((i) => i.status === "sent").length ?? 0,
  }), [data, owner]);

  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: "problems", label: "Problems", count: counts.problems },
    { value: "complaints", label: "Complaints", count: counts.complaints },
    ...(owner ? [
      { value: "bookings" as Tab, label: "Extras", count: counts.bookings },
      { value: "moveouts" as Tab, label: "Move-outs", count: counts.moveouts },
      { value: "offers" as Tab, label: "Buy offers", count: counts.offers },
    ] : []),
  ];

  const createButton = tab === "problems" && !owner ? <Button variant="primary" onClick={() => setParams({ tab, new: "1" })}><Plus size={16} /> Report a problem</Button>
    : tab === "complaints" ? <Button variant="primary" onClick={() => setParams({ tab, new: "1" })}><Plus size={16} /> {owner ? "Complain about a tenant" : "Make a complaint"}</Button>
    : null;

  return (
    <>
      <PageHeader title="Requests" sub={owner ? "Everything tenants have raised, in one queue" : "Problems in your flat and complaints you have raised"} actions={createButton} />
      <Tabs<Tab> value={tab} onChange={(v) => setParams({ tab: v })} items={tabs} />
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}
      {loading || !data ? <Panel><SkeletonList /></Panel> : (
        <>
          {tab === "problems" ? <Problems data={data} owner={owner} reload={reload} creating={creating && !owner} closeCreate={closeCreate} /> : null}
          {tab === "complaints" ? <Complaints data={data} owner={owner} reload={reload} creating={creating} closeCreate={closeCreate} /> : null}
          {tab === "bookings" && owner ? <Bookings data={data} reload={reload} /> : null}
          {tab === "moveouts" && owner ? <MoveOuts data={data} reload={reload} /> : null}
          {tab === "offers" && owner ? <Offers data={data} reload={reload} /> : null}
        </>
      )}
    </>
  );
}

type Data = {
  maintenance: Maintenance[]; complaints: Complaint[]; bookings: Booking[]; moveOuts: MoveOut[];
  inquiries: Inquiry[]; leases: LeaseSummary[]; guards: Guard[]; neighbors: Neighbor[];
};

/* --------------------------- shared update sheet --------------------------- */
function UpdateSheet<S extends string>({ open, onClose, title, statuses, current, noteLabel, note, onSave, children }: {
  open: boolean; onClose: () => void; title: string; statuses: S[]; current: S; noteLabel: string; note: string | null;
  onSave: (s: S, note: string) => Promise<void>; children?: ReactNode;
}) {
  const [s, setS] = useState<S>(current);
  const [n, setN] = useState(note ?? "");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setS(current); setN(note ?? ""); } }, [open, current, note]);
  return (
    <Sheet open={open} onClose={onClose} title={title}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={async () => { setBusy(true); try { await onSave(s, n); onClose(); } finally { setBusy(false); } }}>Save and notify</Button></>}>
      <div className="flex flex-col gap-4">
        {children}
        <Field label="Status">{(id) => <Select id={id} value={s} onChange={(e) => setS(e.target.value as S)}>{statuses.map((x) => <option key={x} value={x}>{label(x)}</option>)}</Select>}</Field>
        <Field label={noteLabel} hint="The tenant sees this">{(id) => <Textarea id={id} value={n} onChange={(e) => setN(e.target.value)} />}</Field>
      </div>
    </Sheet>
  );
}

function Detail({ k, v }: { k: string; v: ReactNode }) {
  return <div className="rounded-[8px] bg-sunken px-4 py-3 text-sm"><p className="text-[12px] text-muted">{k}</p><div className="mt-0.5">{v}</div></div>;
}

/* -------------------------------- problems -------------------------------- */
function Problems({ data, owner, reload, creating, closeCreate }: { data: Data; owner: boolean; reload: () => void; creating: boolean; closeCreate: () => void }) {
  const { showToast } = useSession();
  const [editing, setEditing] = useState<string | null>(null);
  const [f, setF] = useState({ category: "plumbing", title: "", details: "", priority: "normal" as Priority });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lease = data.leases.find((l) => l.status !== "ended");
  const item = data.maintenance.find((m) => m.id === editing);

  async function submit() {
    if (!lease) return setErr("No active lease found.");
    if (!f.title.trim()) return setErr("Describe the problem in a few words.");
    setBusy(true); setErr(null);
    try {
      await api.addMaintenance({ lease_id: lease.id, ...f });
      showToast("Reported. Your owner has been notified.");
      setF({ category: "plumbing", title: "", details: "", priority: "normal" });
      closeCreate(); reload();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <>
      <Panel className="divide-y divide-line overflow-hidden">
        {data.maintenance.length ? data.maintenance.map((m) => (
          <Row key={m.id} onClick={owner ? () => setEditing(m.id) : undefined} icon={<Wrench size={18} />}
            title={m.title}
            meta={<>{owner ? `${m.unit_label}, ${m.tenant_name}. ` : ""}{label(m.category)}, {relative(m.created_at)}{m.owner_note ? `. Owner: ${m.owner_note}` : ""}</>}
            right={<><StatusBadge status={m.status} />{m.priority === "urgent" ? <StatusBadge status="urgent" /> : null}</>} />
        )) : <Empty icon={<Wrench size={20} />} title="No problems reported" body={owner ? "When a tenant reports a leak, power cut or broken lift, it appears here." : "Something broken in your flat? Report it and track the fix here."} />}
      </Panel>

      <Sheet open={creating} onClose={closeCreate} title="Report a problem"
        footer={<><Button onClick={closeCreate}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Send to owner</Button></>}>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">{(id) => <Select id={id} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{categories.map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select>}</Field>
            <Field label="How urgent?">{(id) => <Select id={id} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })}><option value="low">Can wait</option><option value="normal">Normal</option><option value="urgent">Urgent</option></Select>}</Field>
          </div>
          <Field label="What's wrong?">{(id) => <Input id={id} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Water leaking from bathroom ceiling" />}</Field>
          <Field label="Details" hint="When it started, which room, anything you've tried">{(id) => <Textarea id={id} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} />}</Field>
          {err ? <ErrorNote message={err} /> : null}
        </div>
      </Sheet>

      {item ? (
        <UpdateSheet open onClose={() => setEditing(null)} title={item.title} statuses={["open", "in_progress", "resolved", "closed"]} current={item.status}
          noteLabel="Note to tenant" note={item.owner_note}
          onSave={async (s, n) => { await api.updateMaintenance(item.id, s, n); showToast("Tenant notified"); reload(); }}>
          <Detail k={`${item.unit_label}, ${item.tenant_name}`} v={item.details || "No extra details."} />
        </UpdateSheet>
      ) : null}
    </>
  );
}

/* ------------------------------- complaints ------------------------------- */
function Complaints({ data, owner, reload, creating, closeCreate }: { data: Data; owner: boolean; reload: () => void; creating: boolean; closeCreate: () => void }) {
  const { showToast } = useSession();
  const [filter, setFilter] = useState<"all" | ComplaintKind>("all");
  const [editing, setEditing] = useState<Complaint | null>(null);
  const lease = data.leases.find((l) => l.status !== "ended");
  const [kind, setKind] = useState<ComplaintKind>(owner ? "owner_vs_tenant" : "tenant_vs_tenant");
  const [target, setTarget] = useState("");
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setTarget(""); }, [kind]);

  const list = data.complaints.filter((c) => filter === "all" || c.kind === filter);
  const icon = (k: ComplaintKind) => k === "against_guard" ? <ShieldCheck size={18} /> : k === "owner_vs_tenant" ? <Megaphone size={18} /> : <UsersThree size={18} />;

  async function submit() {
    if (!target || !subject.trim()) return setErr("Choose who it's about and add a short subject.");
    setBusy(true); setErr(null);
    try {
      const buildingId = owner ? data.leases.find((l) => l.id === target)!.building_id : lease!.building_id;
      await api.addComplaint({
        building_id: buildingId, kind, subject, details,
        filer_lease_id: owner ? null : lease!.id,
        against_lease_id: kind === "against_guard" ? null : target,
        against_guard_id: kind === "against_guard" ? target : null,
      });
      showToast(owner ? "Sent to the tenant" : "Complaint sent to the owner");
      setSubject(""); setDetails(""); setTarget("");
      closeCreate(); reload();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap gap-1.5 text-[13px]">
        {([["all", "All"], ["tenant_vs_tenant", "Between tenants"], ["against_guard", "About guards"], ["owner_vs_tenant", owner ? "From me" : "From owner"]] as const).map(([v, t]) => (
          <button key={v} onClick={() => setFilter(v)} className={cx("h-7 rounded-full border px-3 font-medium transition-colors", filter === v ? "border-ink bg-ink text-on-ink" : "border-line text-muted hover:text-ink")}>{t}</button>
        ))}
      </div>
      <Panel className="divide-y divide-line overflow-hidden">
        {list.length ? list.map((c) => (
          <Row key={c.id} icon={icon(c.kind)} onClick={owner && c.kind !== "owner_vs_tenant" ? () => setEditing(c) : undefined}
            title={c.subject}
            meta={<>
              {c.kind === "owner_vs_tenant" ? (owner ? `To ${c.against_label}` : "From your owner") : owner ? `${c.filer_label} about ${c.against_label}` : `About ${c.against_label}`}
              {`, ${relative(c.created_at)}`}{c.resolution ? `. ${c.resolution}` : ""}
            </>}
            right={<><StatusBadge status={c.status} /><Badge>{label(c.kind)}</Badge></>} />
        )) : <Empty icon={<ChatCircleText size={20} />} title="No complaints" body={owner ? "Tenant complaints about neighbours or guards will appear here." : "Problems with a neighbour or a guard? Raise it privately with your owner."} />}
      </Panel>

      <Sheet open={creating} onClose={closeCreate} title={owner ? "Complain about a tenant" : "Make a complaint"}
        footer={<><Button onClick={closeCreate}>Cancel</Button><Button variant="primary" loading={busy} onClick={submit}>Send</Button></>}>
        <div className="flex flex-col gap-4">
          {!owner ? (
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Complaint about">
              {([["tenant_vs_tenant", "Another tenant", UsersThree], ["against_guard", "A guard", ShieldCheck]] as const).map(([k, t, Icon]) => (
                <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                  className={cx("flex items-center gap-2 rounded-[8px] border p-3 text-sm transition-colors", kind === k ? "border-ink bg-surface font-medium" : "border-line text-muted hover:border-line-strong")}>
                  <Icon size={18} weight={kind === k ? "fill" : "regular"} /> {t}
                </button>
              ))}
            </div>
          ) : null}
          <Field label={kind === "against_guard" ? "Which guard?" : owner ? "Which tenant?" : "Which flat?"} hint={!owner ? "Only your owner sees this complaint" : "The tenant gets a notification"}>{(id) => (
            <Select id={id} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Choose</option>
              {kind === "against_guard"
                ? data.guards.map((g) => <option key={g.id} value={g.id}>{g.full_name}, {g.shift} shift</option>)
                : owner
                  ? data.leases.filter((l) => l.status !== "ended").map((l) => <option key={l.id} value={l.id}>{l.unit_label}, {l.tenant_name}</option>)
                  : data.neighbors.map((n) => <option key={n.lease_id} value={n.lease_id}>Flat {n.unit_label}</option>)}
            </Select>)}</Field>
          <Field label="Subject">{(id) => <Input id={id} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={kind === "against_guard" ? "e.g. Gate left open at night" : "e.g. Loud music after midnight"} />}</Field>
          <Field label="Details">{(id) => <Textarea id={id} value={details} onChange={(e) => setDetails(e.target.value)} />}</Field>
          {err ? <ErrorNote message={err} /> : null}
        </div>
      </Sheet>

      {editing ? (
        <UpdateSheet open onClose={() => setEditing(null)} title={editing.subject} statuses={["open", "reviewing", "resolved", "dismissed"]} current={editing.status}
          noteLabel="Resolution" note={editing.resolution}
          onSave={async (s, n) => { await api.updateComplaint(editing.id, s, n); showToast("Complainant notified"); reload(); }}>
          <Detail k={`${editing.filer_label} about ${editing.against_label}`} v={editing.details || "No extra details."} />
        </UpdateSheet>
      ) : null}
    </>
  );
}

/* ----------------------------- extras (owner) ----------------------------- */
function Bookings({ data, reload }: { data: Data; reload: () => void }) {
  const { showToast } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  async function decide(id: string, status: "approved" | "declined" | "ended") {
    setBusy(id);
    try { await api.setBooking(id, status); showToast(`Booking ${status}`); reload(); } finally { setBusy(null); }
  }
  return (
    <Panel className="divide-y divide-line overflow-hidden">
      {data.bookings.length ? data.bookings.map((b) => (
        <Row key={b.id} icon={<CarProfile size={18} />}
          title={`${b.amenity_name}, ${b.unit_label}`}
          meta={`${b.tenant_name}, from ${date(b.start_date)}, ${tk(b.monthly_fee)}/month${b.note ? `. "${b.note}"` : ""}`}
          right={b.status === "requested" ? (
            <span className="flex gap-1.5">
              <Button size="sm" variant="ghost" disabled={busy === b.id} onClick={() => decide(b.id, "declined")}>Decline</Button>
              <Button size="sm" variant="primary" loading={busy === b.id} onClick={() => decide(b.id, "approved")}>Approve</Button>
            </span>
          ) : b.status === "approved" ? (
            <span className="flex items-center gap-2"><StatusBadge status="approved" /><button className="text-[12px] text-muted underline underline-offset-2" onClick={() => decide(b.id, "ended")}>End</button></span>
          ) : <StatusBadge status={b.status} />} />
      )) : <Empty icon={<CarProfile size={20} />} title="No booking requests" body="Garage, generator and storage requests from tenants land here. Approved extras are added to their rent bill." />}
    </Panel>
  );
}

/* --------------------------- move-outs (owner) ---------------------------- */
function MoveOuts({ data, reload }: { data: Data; reload: () => void }) {
  const { showToast } = useSession();
  const [editing, setEditing] = useState<string | null>(null);
  const item = data.moveOuts.find((m) => m.id === editing);
  return (
    <>
      <Panel className="divide-y divide-line overflow-hidden">
        {data.moveOuts.length ? data.moveOuts.map((m) => {
          const lease = data.leases.find((l) => l.id === m.lease_id);
          return (
            <Row key={m.id} onClick={() => setEditing(m.id)} icon={<LeaveIcon size={18} />}
              title={`${m.tenant_name}, ${m.unit_label}`}
              meta={`Leaving ${date(m.planned_date)}${m.reason ? `. ${m.reason}` : ""}`}
              right={<><StatusBadge status={m.status} />{lease ? <span className="text-[12px] text-muted">Advance <Money value={lease.advance_balance} /></span> : null}</>} />
          );
        }) : <Empty icon={<LeaveIcon size={20} />} title="No one is leaving" body="When a tenant gives notice, you'll see their date and the advance you hold." />}
      </Panel>
      {item ? (
        <UpdateSheet open onClose={() => setEditing(null)} title={`${item.tenant_name} is moving out`} statuses={["submitted", "acknowledged"]} current={item.status}
          noteLabel="Reply to tenant" note={item.owner_note}
          onSave={async (s, n) => { await api.updateNotice(item.id, s, n); showToast("Tenant notified"); reload(); }}>
          <Detail k="Planned move-out" v={date(item.planned_date)} />
          <p className="text-[13px] text-muted">Settle the advance from the tenant's page once you've inspected the flat.</p>
        </UpdateSheet>
      ) : null}
    </>
  );
}

/* ------------------------------ offers (owner) ---------------------------- */
function Offers({ data, reload }: { data: Data; reload: () => void }) {
  const { showToast } = useSession();
  const [editing, setEditing] = useState<string | null>(null);
  const item = data.inquiries.find((i) => i.id === editing);
  return (
    <>
      <Panel className="divide-y divide-line overflow-hidden">
        {data.inquiries.length ? data.inquiries.map((i) => (
          <Row key={i.id} onClick={() => setEditing(i.id)} icon={<HandCoins size={18} />}
            title={`${i.tenant_name} wants to buy ${i.unit_label}`}
            meta={`${i.offer_amount ? `Offer ${tk(i.offer_amount)}` : "No figure yet"}, ${label(i.payment_plan)}, ${relative(i.created_at)}`}
            right={<StatusBadge status={i.status} />} />
        )) : <Empty icon={<HandCoins size={20} />} title="No offers" body="Tenants can ask to buy the flat they live in. Mark a flat for sale under Property to invite offers." />}
      </Panel>
      {item ? (
        <UpdateSheet open onClose={() => setEditing(null)} title={`Offer for ${item.unit_label}`} statuses={["sent", "discussing", "accepted", "declined"]} current={item.status}
          noteLabel="Reply" note={item.owner_reply}
          onSave={async (s, n) => { await api.updateInquiry(item.id, s, n); showToast("Tenant notified"); reload(); }}>
          <div className="grid grid-cols-2 gap-2">
            <Detail k="Their offer" v={item.offer_amount ? tk(item.offer_amount) : "Not stated"} />
            <Detail k="Your asking price" v={item.asking_price ? tk(item.asking_price) : "Not set"} />
          </div>
          {item.message ? <Detail k="Message" v={item.message} /> : null}
        </UpdateSheet>
      ) : null}
    </>
  );
}
