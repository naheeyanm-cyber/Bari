import { ArrowLeft, Printer, ShareNetwork } from "@phosphor-icons/react";
import { useNavigate, useParams } from "react-router-dom";
import { SlipDocument } from "../components/Documents";
import { Button, ErrorNote } from "../components/ui";
import { api, useData } from "../lib/api";
import { date, label, tk } from "../lib/format";
import { useSession } from "../lib/session";

export function SlipDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { showToast } = useSession();
  const { data, error, loading, reload } = useData(() => api.payment(id), [id]);

  async function share() {
    if (!data) return;
    const text = `Rent slip ${data.slip_no}\n${data.tenant_name}, Flat ${data.unit_label}, ${data.building_name}\n${tk(data.amount)} received on ${date(data.paid_on)} by ${label(data.method)}${data.reference ? ` (${data.reference})` : ""}`;
    try {
      if (navigator.share) await navigator.share({ title: `Rent slip ${data.slip_no}`, text });
      else { await navigator.clipboard.writeText(text); showToast("Slip details copied"); }
    } catch { /* user cancelled */ }
  }

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-6 flex items-center justify-between gap-3 no-print">
        <button onClick={() => nav(-1)} className="flex items-center gap-2 text-sm text-muted hover:text-ink"><ArrowLeft size={16} /> Back</button>
        <div className="flex gap-2">
          <Button size="sm" onClick={share}><ShareNetwork size={16} /> Share</Button>
          <Button size="sm" onClick={() => window.print()}><Printer size={16} /> Print</Button>
        </div>
      </div>
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}
      {loading || !data ? <div className="skeleton h-[520px]" /> : <SlipDocument p={data} />}
    </div>
  );
}
