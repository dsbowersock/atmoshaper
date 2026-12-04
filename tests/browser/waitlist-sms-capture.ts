import { createServer } from "node:http"

type CapturedWaitlistSms = { to: string; message: string; key: string | string[] | undefined }

/** This sink records test delivery without contacting a carrier. */
export async function startWaitlistSmsCapture(endpoint: string) {
  const url = new URL(endpoint)
  if (!/^http:\/\/127\.0\.0\.1:\d+\/waitlist-sms$/.test(url.href)) {
    throw new Error("Waitlist SMS QA requires its loopback capture endpoint.")
  }
  const texts: CapturedWaitlistSms[] = []
  const server = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/waitlist-sms") {
      response.writeHead(404).end()
      return
    }
    let body = ""
    for await (const chunk of request) body += chunk
    const { to, message } = JSON.parse(body)
    texts.push({ to, message, key: request.headers["idempotency-key"] })
    response.writeHead(204).end()
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(Number(url.port), "127.0.0.1", resolve)
  })
  return {
    texts,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}
