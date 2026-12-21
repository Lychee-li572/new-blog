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
    sock.setTimeout(4000, () => finish({ ok: false, error: "timeout" }))
    sock.once("connect", () => finish({ ok: true }))
    sock.once("error", (error: NodeJS.ErrnoException) => finish({ ok: false, error: error.code || error.message }))
  })
}

async function external() {
  const started = Date.now()
  try {
    const r = await fetch("https://api.ipify.org?format=json", { signal: AbortSignal.timeout(4000) })
    return { ok: r.ok, status: r.status, text: (await r.text()).slice(0, 120), ms: Date.now() - started }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "fetch", ms: Date.now() - started }
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store")
  const host = "1.15.238.15"
  const [p22, p80, ext] = await Promise.all([probe(host, 22), probe(host, 80), external()])
  res.status(200).json({ region: process.env.VERCEL_REGION, p22, p80, ext })
}
