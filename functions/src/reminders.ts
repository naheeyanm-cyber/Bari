import { addDays, db, getData, monthName, notify, shortDate, tk, todayDhaka } from "./lib";

/**
 * Rent due reminders: 3 days before the due date, on the day, then every 3 days while overdue.
 * The owner is told about overdue bills too. Returns how many bills were reminded.
 */
export async function runReminders(today = todayDhaka()): Promise<number> {
  const horizon = addDays(today, 3);
  const snap = await db.collection("invoices").where("status", "in", ["unpaid", "partial"]).where("due_date", "<=", horizon).get();
  let count = 0;
  for (const doc of snap.docs) {
    const inv = doc.data();
    if (inv.last_reminded && inv.last_reminded > addDays(today, -3)) continue;
    const lease = await getData(`leases/${inv.lease_id}`);
    if (!lease || lease.status === "ended") continue;
    const owed = Number(inv.total) - Number(inv.amount_paid || 0);
    const overdue = inv.due_date < today;
    await notify(lease.tenant_id, "rent_due",
      overdue ? "Rent overdue" : inv.due_date === today ? "Rent due today" : "Rent due soon",
      `${tk(owed)} for ${monthName(inv.period)}, due ${shortDate(inv.due_date)}`, `/bills/${doc.id}`);
    if (overdue) {
      await notify(lease.owner_id, "rent_due", "Overdue rent", `${tk(owed)} outstanding on ${inv.bill_no}, Flat ${lease.unit_label}`, "/bills");
    }
    await doc.ref.update({ last_reminded: today });
    count++;
  }
  return count;
}
