// Only a valid signed Resend delivery event can persist an exact job receipt.
// The service role key remains in the Edge runtime; no direct deletion is possible here.
import { createResendDeletionWebhook } from "../_shared/account-deletion-resend.mjs";
import { createDeletionDeliveryStore } from "../_shared/account-deletion-delivery-store.mjs";
Deno.serve(createResendDeletionWebhook({
  secret: Deno.env.get("RESEND_WEBHOOK_SECRET"),
  queue: createDeletionDeliveryStore({
    projectUrl: Deno.env.get("SUPABASE_URL"),
    serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  }),
}));
