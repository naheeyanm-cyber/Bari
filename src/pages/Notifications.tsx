import { Bell, CarProfile, ChatCircleText, HandCoins, Lightning, Receipt, SignOut as LeaveIcon, Wrench, WarningCircle, CheckCircle } from "@phosphor-icons/react";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Empty, ErrorNote, PageHeader, Panel, SkeletonList, cx } from "../components/ui";
import { api, useData } from "../lib/api";
import { relative } from "../lib/format";
import { useSession } from "../lib/session";

const icons: Record<string, typeof Bell> = {
  rent_bill: Receipt, rent_paid: CheckCircle, rent_due: WarningCircle, utility: Lightning, maintenance: Wrench,
  complaint: ChatCircleText, booking: CarProfile, move_out: LeaveIcon, purchase: HandCoins,
};

export function Notifications() {
  const nav = useNavigate();
  const { refreshUnread, unread } = useSession();
  const { data, error, loading, reload } = useData(() => api.notifications());
  useEffect(() => { reload(); }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps

  async function open(id: string, link: string | null) {
    await api.markRead(id);
    refreshUnread();
    if (link) nav(link);
  }
  async function readAll() {
    await api.markAllRead();
    refreshUnread(); reload();
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Notifications" sub="Rent bills, payments, due reminders and replies to your requests"
        actions={data?.some((n) => !n.read_at) ? <Button size="sm" onClick={readAll}>Mark all read</Button> : null} />
      {error ? <ErrorNote message={error} onRetry={reload} /> : null}
      <Panel className="divide-y divide-line overflow-hidden">
        {loading && !data ? <SkeletonList /> : data?.length ? data.map((n) => {
          const Icon = icons[n.kind] ?? Bell;
          return (
            <button key={n.id} onClick={() => open(n.id, n.link)} className={cx("flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-sunken", !n.read_at && "bg-sunken/60")}>
              <span className={cx("mt-0.5 grid size-9 shrink-0 place-items-center rounded-[8px] border border-line",
                n.kind === "rent_due" ? "bg-red-bg text-red-fg" : n.kind === "rent_paid" ? "bg-green-bg text-green-fg" : "bg-surface text-ink-soft")}>
                <Icon size={18} weight={n.read_at ? "regular" : "fill"} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className={cx("truncate text-[15px]", n.read_at ? "font-normal" : "font-semibold")}>{n.title}</span>
                  <span className="shrink-0 text-[12px] text-muted">{relative(n.created_at)}</span>
                </span>
                {n.body ? <span className="mt-0.5 block text-[13px] text-muted">{n.body}</span> : null}
              </span>
            </button>
          );
        }) : <Empty icon={<Bell size={20} />} title="You're all caught up" body="New bills, payment slips and replies will show up here." />}
      </Panel>
    </div>
  );
}
