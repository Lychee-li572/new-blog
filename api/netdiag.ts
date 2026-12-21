import type { VercelRequest, VercelResponse } from "@vercel/node"
import { createHash } from "node:crypto"
import { Client } from "ssh2"

async function sshProbe() {
  const started = Date.now()
  const events: string[] = []
  const host = process.env.BLOG_DB_HOST!
  const fingerprint = process.env.BLOG_DB_FINGERPRINT!
  const privateKey = Buffer.from(process.env.BLOG_DB_KEY!, "base64").toString()
  return await new Promise<Record<string, unknown>>((resolve) => {
    const client = new Client()
    let done = false
    const finish = (value: Record<string, unknown>) => {
      if (done) return
      done = true
      try { client.end() } catch {}
      resolve({ ...value, ms: Date.now() - started, events })
    }
    const timer = setTimeout(() => finish({ ok: false, error: "probe_timeout" }), 18000)
    client.on("banner", () => events.push("banner"))
    client.on("ready", () => {
      events.push("ready")
      client.exec("blog-db", (error, stream) => {
        if (error) return finish({ ok: false, error: error.message })
        events.push("exec")
        clearTimeout(timer)
        finish({ ok: true })
      })
    })
    client.on("error", (error) => {
      events.push("error")
      clearTimeout(timer)
      finish({ ok: false, error: error.message })
    })
    try {
      client.connect({
        host, port: 22, username: "blogauth", privateKey, readyTimeout: 15000,
        algorithms: { serverHostKey: ["ssh-ed25519"] },
        hostVerifier: (key: Buffer) => createHash("sha256").update(key).digest("base64") === fingerprint,
      })
    } catch (error) {
      finish({ ok: false, error: error instanceof Error ? error.message : "config" })
    }
  })
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store")
  const result = await sshProbe()
  res.status(200).json({ region: process.env.VERCEL_REGION, ...result })
}
