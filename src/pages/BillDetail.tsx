import { ArrowLeft, Printer, Receipt } from "@phosphor-icons/react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { BillDocument } from "../components/Documents";
import { RecordPaymentSheet } from "../components/OwnerSheets";
import { Button, ErrorNote, Money, Panel, Row, SectionTitle } from "../components/ui";
import { api, useData } from "../lib/api";
import { date, label } from "../lib/format";
import { useSession } from "../lib/session";

export function BillDetail() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { profile } = useSession();
  const owner = profile?.role === "owner";
  const [paying, setPaying] = useState(false);
  const { data, error, loading, reload } = useData(async () => {
    const d = await api.invoice(id);
    const leases = owner ? await api.leases() : [];
    return { ...d, leases };
  }, [id, owner]);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6 flex items-center justify-between gap-3 no-print">
        <button onClick={() => nav(-1)} className="flex items-center gap-2 text-sm text-muted hover:text-ink"><ArrowLeft size={16} /> Back</button>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => window.print()}><Printer size={16} /> Print</Button>
          {owner && data && data.invoice.status !== "paid" ? <Button size="sm" variant="primary" onClick={() => setPaying(true)}>Record payment</Button> : null}
        </div>
      </div>
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}
      {loading || !data ? <div className="skeleton h-[560px]" /> : (
        <>
          <BillDocument inv={data.invoice} utilities={data.utilities} />
          {data.payments.length ? (
            <div className="mt-8 no-print">
              <SectionTitle>Payments against this bill</SectionTitle>
              <Panel className="divide-y divide-line overflow-hidden">
                {data.payments.map((p) => (
                  <Row key={p.id} to={`/slips/${p.id}`} icon={<Receipt size={18} />} title={p.slip_no} meta={`${date(p.paid_on)}, ${label(p.method)}`} right={<Money value={p.amount} className="font-medium" />} />
                ))}
              </Panel>
            </div>
          ) : null}
          {owner ? (
            <p className="mt-6 text-sm text-muted no-print">Tenant: <Link className="underline underline-offset-2" to={`/tenants/${data.invoice.lease_id}`}>{data.invoice.tenant_name}</Link></p>
          ) : null}
          {owner ? (
            <RecordPaymentSheet open={paying} onClose={() => setPaying(false)} onDone={reload} leases={data.leases} invoices={[data.invoice]} leaseId={data.invoice.lease_id} invoiceId={data.invoice.id} />
          ) : null}
        </>
      )}
    </div>
  );
}
