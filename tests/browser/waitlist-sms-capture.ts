import { createServer } from "node:http"

type CapturedWaitlistSms = { to: string; message: string; key: string | string[] | undefined }

/** This sink records test delivery without contacting a carrier. */
export async function startWaitlistSmsCapture(endpoint: string) {
  const url = new URL(endpoint)
  const port = Number(url.port)
  // Match the sender's configured URL rule and reject a normalized low port before binding.
  if (!/^http:\/\/127\.0\.0\.1:\d{4,5}\/waitlist-sms$/.test(endpoint) || port < 1000) {
    throw new Error("Waitlist SMS QA requires a loopback capture endpoint with a four- or five-digit port.")
  }
  const texts: CapturedWaitlistSms[] = []
  const server = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/waitlist-sms") {
      response.writeHead(404).end()
      return
    }
    let payload: Partial<CapturedWaitlistSms> | null = null
    try {
      request.setEncoding("utf8")
      let body = ""
      for await (const chunk of request) body += chunk
      payload = JSON.parse(body)
    } catch {
      // An interrupted upload can close the socket before a 400 can be sent.
      if (response.destroyed || response.writableEnded) return
    }
    if (typeof payload?.to !== "string" || typeof payload.message !== "string") {
      response.writeHead(400).end()
      return
    }
    texts.push({ to: payload.to, message: payload.message, key: request.headers["idempotency-key"] })
    response.writeHead(204).end()
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(port, "127.0.0.1", resolve)
  })
  return {
    texts,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}
