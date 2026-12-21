import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import type { VercelRequest, VercelResponse } from "@vercel/node"
import type { Pool } from "pg"
import { contentHandler } from "./content-handler"
import { createLocalPool } from "./database"
import { gamesRouteHandler } from "./game-handler"
import { handler as authHandler } from "./handler"
import { uploadHandler } from "./upload-handler"

type ApiHandler = (req: VercelRequest, res: VercelResponse) => Promise<unknown> | unknown

const MAX_BODY = 2_500_000

function firstHeader(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.split(",")[0]?.trim() || ""
}

function buildApp(connect: () => Pool) {
  const routes: Record<string, ApiHandler> = {
    "/api/auth/login": authHandler("login", connect),
    "/api/auth/logout": authHandler("logout", connect),
    "/api/auth/session": authHandler("session", connect),
    "/api/posts": contentHandler("posts", false, connect),
    "/api/categories": contentHandler("categories", false, connect),
    "/api/tags": contentHandler("tags", false, connect),
    "/api/admin/posts": contentHandler("posts", true, connect),
    "/api/admin/categories": contentHandler("categories", true, connect),
    "/api/admin/tags": contentHandler("tags", true, connect),
    "/api/admin/images": uploadHandler(connect),
    "/api/games": gamesRouteHandler(connect),
  }
  return routes
}

function isPreviewHost(host: string) {
  const name = host.toLowerCase().split(":")[0]
  if (name.startsWith("localhost") || name.startsWith("127.")) return true
  return name.endsWith(".vercel.app") && !name.includes("git-main")
}

function readBody(req: IncomingMessage) {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let settled = false
    const fail = (error: Error) => {
      if (settled) return
      settled = true
      reject(error)
    }
    req.on("data", (chunk: Buffer | string) => {
      if (settled) return
      const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk
      size += buffer.length
      if (size > MAX_BODY) {
        req.removeAllListeners("data")
        req.resume()
        fail(Object.assign(new Error("body_too_large"), { status: 413 }))
        return
      }
      chunks.push(buffer)
    })
    req.on("end", () => {
      if (settled) return
      settled = true
      resolve(Buffer.concat(chunks))
    })
    req.on("error", fail)
  })
}

function sendJson(res: ServerResponse, status: number, value: unknown) {
  if (res.headersSent) {
    if (!res.writableEnded) res.end()
    return
  }
  res.statusCode = status
  res.setHeader("Content-Type", "application/json; charset=utf-8")
  res.setHeader("Cache-Control", "private, no-store")
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.end(JSON.stringify(value))
}

async function dispatch(req: IncomingMessage, res: ServerResponse, prod: Record<string, ApiHandler>, preview: Record<string, ApiHandler>) {
  const url = new URL(req.url || "/", "http://internal.invalid")
  if (url.pathname === "/api/health") {
    sendJson(res, 200, { ok: true })
    return
  }
  const originalHost = firstHeader(req.headers["x-forwarded-host"]) || firstHeader(req.headers.host)
  if (!originalHost) {
    sendJson(res, 400, { error: "invalid_request" })
    return
  }
  // Handlers enforce same-origin CSRF against the public host, which Vercel
  // forwards separately when rewriting to this private origin.
  req.headers.host = originalHost
  const app = isPreviewHost(originalHost) ? preview : prod
  const route = app[url.pathname]
  if (!route) {
    sendJson(res, 404, { error: "not_found" })
    return
  }

  const query: Record<string, string> = Object.create(null)
  for (const [key, value] of url.searchParams) query[key] = value
  const vreq = req as IncomingMessage & VercelRequest
  vreq.query = query

  const raw = await readBody(req)
  const contentType = firstHeader(req.headers["content-type"]).toLowerCase()
  let bodyValue: unknown
  let bodyFailed = false
  if (contentType === "application/json" && raw.length) {
    try { bodyValue = JSON.parse(raw.toString("utf8")) } catch { bodyFailed = true }
  }
  Object.defineProperty(req, "body", {
    configurable: true,
    get() {
      if (bodyFailed) throw new Error("invalid_json")
      return bodyValue
    },
    set(value: unknown) {
      bodyFailed = false
      bodyValue = value
    },
  })

  let finished = false
  const vres: VercelResponse = {
    status(code: number) {
      res.statusCode = code
      return vres
    },
    json(value: unknown) {
      if (finished) return vres
      finished = true
      if (!res.hasHeader("Content-Type")) res.setHeader("Content-Type", "application/json; charset=utf-8")
      res.end(JSON.stringify(value))
      return vres
    },
    end(value?: unknown) {
      if (finished) return vres
      finished = true
      res.end(value as string | Buffer | undefined)
      return vres
    },
    setHeader(name: string, value: number | string | readonly string[]) {
      res.setHeader(name, value as string | number | readonly string[])
      return vres
    },
    getHeader(name: string) {
      return res.getHeader(name)
    },
    removeHeader(name: string) {
      res.removeHeader(name)
      return vres
    },
  } as unknown as VercelResponse

  await route(vreq, vres)
  if (!res.writableEnded) {
    if (!finished) res.end()
  }
}

async function main() {
  const port = Number(process.env.PORT || 8080)
  const host = process.env.HOST || "127.0.0.1"
  const prodPool = createLocalPool(process.env.BLOG_DB_NAME || "blog")
  const previewPool = createLocalPool(process.env.BLOG_DB_PREVIEW_NAME || "blog_preview")
  const prod = buildApp(() => prodPool)
  const preview = buildApp(() => previewPool)

  const server = createServer(async (req, res) => {
    try {
      await dispatch(req, res, prod, preview)
    } catch (error) {
      const status = (error as { status?: number }).status
      if (status === 413) {
        sendJson(res, 413, { error: "body_too_large" })
      } else if (error instanceof Error && error.message === "invalid_json") {
        sendJson(res, 400, { error: "invalid_request" })
      } else {
        console.error("[api]", req.method, req.url, error instanceof Error ? error.message : "unknown")
        sendJson(res, 503, { error: "service_unavailable" })
      }
    }
  })
  server.requestTimeout = 30000
  server.headersTimeout = 15000
  server.listen(port, host, () => console.log(`new-blog api listening on ${host}:${port}`))

  const shutdown = () => {
    server.close(() => {
      void Promise.allSettled([prodPool.end(), previewPool.end()]).then(() => process.exit(0))
    })
    setTimeout(() => process.exit(0), 5000).unref()
  }
  process.on("SIGTERM", shutdown)
  process.on("SIGINT", shutdown)
}

void main()
