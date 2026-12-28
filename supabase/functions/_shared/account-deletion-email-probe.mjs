// Accept only Resend's synthetic delivery address after signature and subject
// verification by createResendDeletionWebhook. No database or customer writes.
// Everything else is retryable until the real delivery queue is deployed.
export function createDeletionDeliveryProbeQueue() {
 return {
  recordDelivery: async (_id, recipient) => recipient === "delivered@resend.dev",
 };
}
