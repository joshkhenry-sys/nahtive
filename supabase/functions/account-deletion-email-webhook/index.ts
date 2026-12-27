// Phase 7.5 preflight only. No database client, no sending, no deletion.
// The production worker and delivery persistence must be wired and verified separately.
import { createResendDeletionWebhook } from "../_shared/account-deletion-resend.mjs";
import { createDeletionDeliveryProbeQueue } from "../_shared/account-deletion-email-probe.mjs";

Deno.serve(createResendDeletionWebhook({
  secret: Deno.env.get("RESEND_WEBHOOK_SECRET"),
  queue: createDeletionDeliveryProbeQueue(),
}));
