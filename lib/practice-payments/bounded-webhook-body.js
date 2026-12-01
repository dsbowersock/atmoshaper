const MAX_WEBHOOK_BYTES = 128 * 1024

/** Read original processor bytes with a storage bound even if no length header is sent. */
export async function boundedWebhookBody(request) {
  if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_BYTES) throw new Error("Webhook body too large.")
  const reader = request.body?.getReader()
  if (!reader) throw new Error("Missing webhook body.")
  const chunks = []
  let size = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) return Buffer.concat(chunks, size)
    size += value.byteLength
    if (size > MAX_WEBHOOK_BYTES) {
      await reader.cancel().catch(() => undefined)
      throw new Error("Webhook body too large.")
    }
    chunks.push(Buffer.from(value))
  }
}
