import { Archive, Bicycle, CarProfile, Lightning, Package, Plus, SunHorizon } from "@phosphor-icons/react";
import { useState } from "react";
import { Button, Empty, ErrorNote, Field, Input, Money, PageHeader, Panel, Row, SectionTitle, Sheet, StatusBadge, Textarea, cx } from "../components/ui";
import { api, useData } from "../lib/api";
import { date, firstOfMonth } from "../lib/format";
import { useSession } from "../lib/session";
import type { Amenity, AmenityKind } from "../lib/types";

const amenityIcons: Record<AmenityKind, typeof CarProfile> = {
  garage: CarProfile, bike_parking: Bicycle, generator: Lightning, rooftop: SunHorizon, storage: Archive, other: Package,
};
/** Icon for an extra; falls back safely if the type is missing or unknown. */
export const amenityIcon = (kind: string | null | undefined) => amenityIcons[kind as AmenityKind] ?? Package;

export function Extras() {
  const { showToast } = useSession();
  const { data, error, loading, reload } = useData(async () => {
    const [amenities, bookings, leases] = await Promise.all([api.amenities(), api.bookings(), api.leases()]);
    return { amenities, bookings, leases };
  });
  const [booking, setBooking] = useState<Amenity | null>(null);
  const [start, setStart] = useState(firstOfMonth(1));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const lease = data?.leases.find((l) => l.status !== "ended");
  const live = (data?.bookings ?? []).filter((b) => b.status === "approved" || b.status === "requested");

  async function request() {
    if (!booking || !lease) return;
    setBusy(true); setErr(null);
    try {
      await api.requestBooking(booking.id, lease.id, start, note || undefined);
      showToast("Request sent to your owner");
      setBooking(null); setNote(""); reload();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }
  async function cancel(id: string) {
    await api.setBooking(id, "cancelled");
    showToast("Request cancelled");
    reload();
  }

  if (error) return <ErrorNote message={error} onRetry={reload} />;

  return (
    <>
      <PageHeader title="Extras" sub="Book a garage slot, generator line or storage. Approved extras are added to your monthly bill." />

      {live.length ? (
        <div className="mb-10">
          <SectionTitle>Yours</SectionTitle>
          <Panel className="divide-y divide-line overflow-hidden">
            {live.map((b) => {
              const Icon = amenityIcon(b.amenity_kind);
              return (
                <Row key={b.id} icon={<Icon size={18} />} title={b.amenity_name || "Extra"}
                  meta={b.status === "approved" ? `Since ${date(b.start_date)}` : `Requested from ${date(b.start_date)}`}
                  right={<>
                    <span className="text-sm"><Money value={b.monthly_fee} className="font-medium" /><span className="text-muted">/mo</span></span>
                    <span className="flex items-center gap-2"><StatusBadge status={b.status} />
                      {b.status === "requested" ? <button onClick={() => cancel(b.id)} className="text-[12px] text-muted underline underline-offset-2">Cancel</button> : null}</span>
                  </>} />
              );
            })}
          </Panel>
        </div>
      ) : null}

      <SectionTitle>Available in your building</SectionTitle>
      {loading || !data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><div className="skeleton h-40" /><div className="skeleton h-40" /><div className="skeleton h-40" /><div className="skeleton h-40" /></div>
      ) : data.amenities.length ? (
        <div className="enter-stagger grid grid-cols-1 gap-3 sm:grid-cols-2">
          {data.amenities.map((a) => {
            const Icon = amenityIcon(a.kind);
            const left = a.capacity - a.taken;
            const mine = live.some((b) => b.amenity_id === a.id);
            return (
              <Panel key={a.id} className={cx("flex flex-col p-5", left <= 0 && !mine && "bg-sunken")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="grid size-10 place-items-center rounded-[8px] border border-line bg-sunken text-ink-soft"><Icon size={20} /></div>
                  <span className="text-right"><Money value={a.monthly_fee} className="text-lg font-semibold" /><span className="text-sm text-muted"> /month</span></span>
                </div>
                <p className="mt-4 font-medium">{a.name}</p>
                <p className="mt-0.5 text-[13px] text-muted">{a.description}</p>
                <div className="mt-auto flex items-center justify-between gap-3 pt-5">
                  <span className="text-[13px] text-muted">{left > 0 ? (a.capacity > 1 ? `${left} of ${a.capacity} free` : "Free") : "Taken"}</span>
                  {mine ? <StatusBadge status="approved" /> :
                    <Button size="sm" variant={left > 0 ? "primary" : "secondary"} disabled={left <= 0} onClick={() => { setBooking(a); setErr(null); }}>
                      <Plus size={14} /> Book
                    </Button>}
                </div>
              </Panel>
            );
          })}
        </div>
      ) : <Panel><Empty icon={<CarProfile size={20} />} title="No extras offered yet" body="Your owner hasn't listed any garage slots or other extras." /></Panel>}

      <Sheet open={Boolean(booking)} onClose={() => setBooking(null)} title={booking ? `Book ${booking.name}` : ""}
        footer={<><Button onClick={() => setBooking(null)}>Cancel</Button><Button variant="primary" loading={busy} onClick={request}>Send request</Button></>}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">Your owner approves the request. From then on <Money value={booking?.monthly_fee} className="font-medium text-ink" /> is added to each rent bill.</p>
          <Field label="Start from">{(id) => <Input id={id} type="date" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
          <Field label="Note for owner" hint="e.g. car model and number plate">{(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          {err ? <ErrorNote message={err} /> : null}
        </div>
      </Sheet>
    </>
  );
}
