import { Buildings, Door, Plus, ShieldCheck } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Badge, Button, Empty, ErrorNote, Field, Input, Money, PageHeader, Panel, Row, SectionTitle, Select, Sheet, SkeletonList } from "../components/ui";
import { api, useData } from "../lib/api";
import { label, tk } from "../lib/format";
import { useSession } from "../lib/session";
import type { AmenityKind, Unit } from "../lib/types";
import { amenityIcon } from "./Extras";

type SheetKind = "building" | "unit" | "amenity" | "guard" | null;

export function Properties() {
  const { showToast } = useSession();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [editUnit, setEditUnit] = useState<Unit | null>(null);
  const { data, error, loading, reload } = useData(async () => {
    const [buildings, units, amenities, guards, leases] = await Promise.all([api.buildings(), api.units(), api.amenities(), api.guards(), api.leases()]);
    return { buildings, units, amenities, guards, leases };
  });
  const tenantOf = (unitId: string) => data?.leases.find((l) => l.unit_id === unitId && l.status !== "ended");
  const b0 = data?.buildings[0];

  return (
    <>
      <PageHeader title="Property" sub={b0 ? [b0.address, b0.area, b0.city].filter(Boolean).join(", ") : "Add your building to get started"}
        actions={<Button onClick={() => setSheet("building")}><Plus size={16} /> Building</Button>} />
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}

      {!loading && data && !data.buildings.length ? (
        <Panel><Empty icon={<Buildings size={20} />} title="No building yet" body="Add your building, then its flats, garage slots and guards." action={<Button variant="primary" onClick={() => setSheet("building")}>Add building</Button>} /></Panel>
      ) : (
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section>
            <SectionTitle action={<Button size="sm" onClick={() => setSheet("unit")}><Plus size={14} /> Flat</Button>}>Flats</SectionTitle>
            <Panel className="divide-y divide-line overflow-hidden">
              {loading || !data ? <SkeletonList rows={6} /> : data.units.map((u) => {
                const t = tenantOf(u.id);
                return (
                  <Row key={u.id} onClick={() => setEditUnit(u)} icon={<span className="text-[13px] font-semibold">{u.label}</span>}
                    title={t ? t.tenant_name : "Vacant"}
                    meta={[u.bedrooms ? `${u.bedrooms} bed` : null, u.size_sqft ? `${u.size_sqft} sq ft` : null, `${tk(u.base_rent)} rent`].filter(Boolean).join(", ")}
                    right={<span className="flex gap-1.5">{u.is_for_sale ? <Badge tone="blue">For sale</Badge> : null}{!t ? <Badge tone="yellow">Vacant</Badge> : null}</span>} />
                );
              })}
            </Panel>
          </section>

          <div className="flex flex-col gap-10">
            <section>
              <SectionTitle action={<Button size="sm" onClick={() => setSheet("amenity")}><Plus size={14} /> Extra</Button>}>Extras for tenants</SectionTitle>
              <Panel className="divide-y divide-line overflow-hidden">
                {loading || !data ? <SkeletonList rows={3} /> : data.amenities.length ? data.amenities.map((a) => {
                  const Icon = amenityIcon[a.kind];
                  return <Row key={a.id} icon={<Icon size={18} />} title={a.name} meta={`${a.taken} of ${a.capacity} booked`} right={<span className="text-sm"><Money value={a.monthly_fee} className="font-medium" /><span className="text-muted">/mo</span></span>} />;
                }) : <Empty icon={<Door size={20} />} title="No extras" body="Garage slots, bike parking, generator lines or storage tenants can book." />}
              </Panel>
            </section>

            <section>
              <SectionTitle action={<Button size="sm" onClick={() => setSheet("guard")}><Plus size={14} /> Guard</Button>}>Guards</SectionTitle>
              <Panel className="divide-y divide-line overflow-hidden">
                {loading || !data ? <SkeletonList rows={2} /> : data.guards.length ? data.guards.map((g) => (
                  <Row key={g.id} icon={<ShieldCheck size={18} />} title={g.full_name} meta={g.phone ?? ""} right={<Badge>{label(g.shift)} shift</Badge>} />
                )) : <Empty icon={<ShieldCheck size={20} />} title="No guards listed" body="Tenants can raise complaints about listed guards." />}
              </Panel>
            </section>
          </div>
        </div>
      )}

      {data ? (
        <>
          <BuildingSheet open={sheet === "building"} onClose={() => setSheet(null)} onDone={() => { showToast("Building added"); reload(); }} />
          <UnitSheet open={sheet === "unit" || Boolean(editUnit)} unit={editUnit} buildings={data.buildings.map((b) => ({ id: b.id, name: b.name }))}
            onClose={() => { setSheet(null); setEditUnit(null); }} onDone={(m) => { showToast(m); reload(); }} />
          <AmenitySheet open={sheet === "amenity"} buildings={data.buildings.map((b) => ({ id: b.id, name: b.name }))} onClose={() => setSheet(null)} onDone={() => { showToast("Extra added"); reload(); }} />
          <GuardSheet open={sheet === "guard"} buildings={data.buildings.map((b) => ({ id: b.id, name: b.name }))} onClose={() => setSheet(null)} onDone={() => { showToast("Guard added"); reload(); }} />
        </>
      ) : null}
    </>
  );
}

type B = { id: string; name: string };
const digits = (v: string) => v.replace(/[^\d]/g, "");

function useForm<T extends Record<string, string>>(initial: T, open: boolean) {
  const [f, setF] = useState(initial);
  useEffect(() => { if (open) setF(initial); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return [f, (k: keyof T, num = false) => (e: { target: { value: string } }) => setF({ ...f, [k]: num ? digits(e.target.value) : e.target.value }), setF] as const;
}

function Saver({ onClose, busy, onSave, cta }: { onClose: () => void; busy: boolean; onSave: () => void; cta: string }) {
  return <><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} onClick={onSave}>{cta}</Button></>;
}

function useSubmit(onClose: () => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null);
    try { await fn(); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return { busy, err, setErr, run };
}

function BuildingSheet({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [f, on] = useForm({ name: "", address: "", area: "", city: "Dhaka" }, open);
  const s = useSubmit(onClose);
  return (
    <Sheet open={open} onClose={onClose} title="Add a building" footer={<Saver onClose={onClose} busy={s.busy} cta="Add building" onSave={() => {
      if (!f.name || !f.address) return s.setErr("Name and address are required.");
      s.run(async () => { await api.addBuilding(f); onDone(); });
    }} />}>
      <div className="flex flex-col gap-4">
        <Field label="Building name">{(id) => <Input id={id} value={f.name} onChange={on("name")} placeholder="e.g. Shapla Residency" />}</Field>
        <Field label="House and road">{(id) => <Input id={id} value={f.address} onChange={on("address")} placeholder="House 12, Road 7" />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Area">{(id) => <Input id={id} value={f.area} onChange={on("area")} placeholder="Dhanmondi" />}</Field>
          <Field label="City">{(id) => <Input id={id} value={f.city} onChange={on("city")} />}</Field>
        </div>
        {s.err ? <ErrorNote message={s.err} /> : null}
      </div>
    </Sheet>
  );
}

function UnitSheet({ open, unit, buildings, onClose, onDone }: { open: boolean; unit: Unit | null; buildings: B[]; onClose: () => void; onDone: (msg: string) => void }) {
  const init = {
    building: unit?.building_id ?? buildings[0]?.id ?? "", label: unit?.label ?? "", floor: unit?.floor?.toString() ?? "", bedrooms: unit?.bedrooms?.toString() ?? "",
    size: unit?.size_sqft?.toString() ?? "", rent: unit?.base_rent.toString() ?? "", service: unit?.service_charge.toString() ?? "",
    sale: unit?.is_for_sale ? "yes" : "no", asking: unit?.asking_price?.toString() ?? "",
  };
  const [f, on] = useForm(init, open);
  const s = useSubmit(onClose);
  const n = (v: string) => (v ? Number(v) : null);
  return (
    <Sheet open={open} onClose={onClose} title={unit ? `Flat ${unit.label}` : "Add a flat"} footer={<Saver onClose={onClose} busy={s.busy} cta={unit ? "Save" : "Add flat"} onSave={() => {
      if (!f.label || !Number(f.rent)) return s.setErr("Flat number and rent are required.");
      const row = { label: f.label, floor: n(f.floor), bedrooms: n(f.bedrooms), size_sqft: n(f.size), base_rent: Number(f.rent), service_charge: Number(f.service) || 0, is_for_sale: f.sale === "yes", asking_price: f.sale === "yes" ? n(f.asking) : null };
      s.run(async () => {
        if (unit) { await api.updateUnit(unit.id, row); onDone("Flat updated"); }
        else { await api.addUnit({ building_id: f.building, ...row }); onDone("Flat added"); }
      });
    }} />}>
      <div className="flex flex-col gap-4">
        {!unit && buildings.length > 1 ? <Field label="Building">{(id) => <Select id={id} value={f.building} onChange={on("building")}>{buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>}</Field> : null}
        <div className="grid grid-cols-3 gap-3">
          <Field label="Flat no.">{(id) => <Input id={id} value={f.label} onChange={on("label")} placeholder="4B" />}</Field>
          <Field label="Floor">{(id) => <Input id={id} inputMode="numeric" value={f.floor} onChange={on("floor", true)} />}</Field>
          <Field label="Bedrooms">{(id) => <Input id={id} inputMode="numeric" value={f.bedrooms} onChange={on("bedrooms", true)} />}</Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Size (sq ft)">{(id) => <Input id={id} inputMode="numeric" value={f.size} onChange={on("size", true)} />}</Field>
          <Field label="Rent (Tk)">{(id) => <Input id={id} inputMode="numeric" value={f.rent} onChange={on("rent", true)} />}</Field>
          <Field label="Service (Tk)">{(id) => <Input id={id} inputMode="numeric" value={f.service} onChange={on("service", true)} />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Open to selling?" hint="Tenants see the asking price">{(id) => <Select id={id} value={f.sale} onChange={on("sale")}><option value="no">No</option><option value="yes">Yes</option></Select>}</Field>
          {f.sale === "yes" ? <Field label="Asking price (Tk)">{(id) => <Input id={id} inputMode="numeric" value={f.asking} onChange={on("asking", true)} />}</Field> : null}
        </div>
        {s.err ? <ErrorNote message={s.err} /> : null}
      </div>
    </Sheet>
  );
}

const kinds: AmenityKind[] = ["garage", "bike_parking", "generator", "rooftop", "storage", "other"];
function AmenitySheet({ open, buildings, onClose, onDone }: { open: boolean; buildings: B[]; onClose: () => void; onDone: () => void }) {
  const [f, on] = useForm({ building: buildings[0]?.id ?? "", name: "", kind: "garage", fee: "", capacity: "1", description: "" }, open);
  const s = useSubmit(onClose);
  return (
    <Sheet open={open} onClose={onClose} title="Add an extra" footer={<Saver onClose={onClose} busy={s.busy} cta="Add extra" onSave={() => {
      if (!f.name) return s.setErr("Give it a name, e.g. Garage slot G-4.");
      s.run(async () => { await api.addAmenity({ building_id: f.building, name: f.name, kind: f.kind as AmenityKind, monthly_fee: Number(f.fee) || 0, capacity: Math.max(Number(f.capacity) || 1, 1), description: f.description || undefined }); onDone(); });
    }} />}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">{(id) => <Select id={id} value={f.kind} onChange={on("kind")}>{kinds.map((k) => <option key={k} value={k}>{label(k)}</option>)}</Select>}</Field>
          <Field label="Name">{(id) => <Input id={id} value={f.name} onChange={on("name")} placeholder="Garage slot G-4" />}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Monthly fee (Tk)">{(id) => <Input id={id} inputMode="numeric" value={f.fee} onChange={on("fee", true)} />}</Field>
          <Field label="Spots" hint="How many tenants can book it">{(id) => <Input id={id} inputMode="numeric" value={f.capacity} onChange={on("capacity", true)} />}</Field>
        </div>
        <Field label="Description">{(id) => <Input id={id} value={f.description} onChange={on("description")} />}</Field>
        {s.err ? <ErrorNote message={s.err} /> : null}
      </div>
    </Sheet>
  );
}

function GuardSheet({ open, buildings, onClose, onDone }: { open: boolean; buildings: B[]; onClose: () => void; onDone: () => void }) {
  const [f, on] = useForm({ building: buildings[0]?.id ?? "", name: "", phone: "", shift: "day" }, open);
  const s = useSubmit(onClose);
  return (
    <Sheet open={open} onClose={onClose} title="Add a guard" footer={<Saver onClose={onClose} busy={s.busy} cta="Add guard" onSave={() => {
      if (!f.name) return s.setErr("Name is required.");
      s.run(async () => { await api.addGuard({ building_id: f.building, full_name: f.name, phone: f.phone || undefined, shift: f.shift }); onDone(); });
    }} />}>
      <div className="flex flex-col gap-4">
        <Field label="Name">{(id) => <Input id={id} value={f.name} onChange={on("name")} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Mobile">{(id) => <Input id={id} type="tel" value={f.phone} onChange={on("phone")} />}</Field>
          <Field label="Shift">{(id) => <Select id={id} value={f.shift} onChange={on("shift")}><option value="day">Day</option><option value="night">Night</option><option value="rotating">Rotating</option></Select>}</Field>
        </div>
        {s.err ? <ErrorNote message={s.err} /> : null}
      </div>
    </Sheet>
  );
}
