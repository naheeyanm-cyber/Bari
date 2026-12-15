import { setGlobalOptions } from "firebase-functions/v2/options";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { REGION } from "./lib";
import { runReminders } from "./reminders";

setGlobalOptions({ region: REGION, maxInstances: 10 });

export * from "./triggers";
export * from "./callables";
export * from "./push";

/** Daily at 09:00 Dhaka time. */
export const rentReminders = onSchedule({ schedule: "0 9 * * *", timeZone: "Asia/Dhaka" }, async () => {
  await runReminders();
});
