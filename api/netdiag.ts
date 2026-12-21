import type { VercelRequest, VercelResponse } from "@vercel/node"
import net from "node:net"

async function probe(host: string, port: number) {
  return await new Promise<Record<string, unknown>>((resolve) => {
    const started = Date.now()
    const sock = net.connect({ host, port })
    let done = false
    const finish = (value: Record<string, unknown>) => {
      if (done) return
      done = true
      sock.destroy()
      resolve({ ...value, ms: Date.now() - started })
    }
    sock.setTimeout(5000, () => finish({ ok: false, error: "timeout" }))
    sock.once("connect", () => finish({ ok: true, local: sock.localAddress }))
    sock.once("error", (error: NodeJS.ErrnoException) => finish({ ok: false, error: error.code || error.message }))
  })
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store")
  const host = "1.15.238.15"
  const [p22, p80, p443] = await Promise.all([probe(host, 22), probe(host, 80), probe(host, 443)])
  res.status(200).json({ region: process.env.VERCEL_REGION, p22, p80, p443 })
}
