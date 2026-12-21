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

async function check(url: string) {
  const started = Date.now()
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) })
    return { ok: r.ok, status: r.status, ms: Date.now() - started }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "fetch", ms: Date.now() - started }
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store")
  const host = "1.15.238.15"
  const [ipify, baidu, qq, p22, p80, p14393] = await Promise.all([
    check("https://api.ipify.org?format=json"),
    check("https://www.baidu.com/"),
    check("https://www.qq.com/"),
    probe(host, 22), probe(host, 80), probe(host, 14393),
  ])
  res.status(200).json({ region: process.env.VERCEL_REGION, ipify, baidu, qq, p22, p80, p14393 })
}
