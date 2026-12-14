import { route } from "@/lib/api";
import { assertCron } from "@/lib/cron";
import { processDueJobs } from "@/lib/orders/fulfillment";

export const maxDuration = 300;

/** Runs every few minutes: executes due fulfillment jobs (with retry/backoff). */
export const GET = route("cron.fulfillment", async (req) => {
  assertCron(req);
  return processDueJobs(25);
});
