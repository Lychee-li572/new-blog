import { createHash } from "node:crypto"
import { Socket } from "node:net"
import { Duplex } from "node:stream"
import { Pool } from "pg"
import { Client, type ClientChannel } from "ssh2"

interface Connection {
  host: string
  fingerprint: string
  privateKey: string
}

// Each pg socket has its own SSH transport. The server forces this channel
// to the local PostgreSQL socket and authenticates the Unix user via peer.
class PgSocket extends Duplex {
  private ssh = new Client()
  private channel?: ClientChannel
  constructor(private readonly config: Connection) { super() }

  setNoDelay() { return this }
  ref() { return this }
  unref() { return this }
  connect() {
    const { host, fingerprint, privateKey } = this.config
    this.ssh.on("error", error => this.destroy(error))
    this.ssh.once("close", () => this.destroy())
    this.ssh.once("ready", () => {
      this.ssh.setNoDelay(true)
      this.ssh.exec("blog-db", (error, channel) => {
        if (error) return this.destroy(error)
        if (this.destroyed) return channel.destroy()
        this.channel = channel
        channel.on("error", (err: Error) => this.destroy(err))
        channel.once("close", () => this.destroy())
        channel.on("data", (data: Buffer) => {
          if (!this.push(data)) channel.pause()
        })
        this.emit("connect")
      })
    })
    // pg registers its error listener immediately after connect() returns.
    queueMicrotask(() => {
      if (this.destroyed) return
      try {
        // Disable Nagle before the SSH handshake: Vercel's high-latency path to
        // the server turns Nagle/delayed-ACK handshake exchanges into ~9s+.
        const socket = new Socket()
        socket.setNoDelay(true)
        socket.connect({ host, port: 22 })
        this.ssh.connect({
          sock: socket, host, username: "blogauth", privateKey, readyTimeout: 15000,
          algorithms: { serverHostKey: ["ssh-ed25519"] },
          hostVerifier: (key: Buffer) => createHash("sha256").update(key).digest("base64") === fingerprint,
        })
      } catch { this.destroy(new Error("SSH configuration error")) }
    })
    return this
  }
  _read() { this.channel?.resume() }
  _write(data: Buffer, _encoding: BufferEncoding, done: (error?: Error | null) => void) {
    if (!this.channel) return done(new Error("SSH channel unavailable"))
    this.channel.write(data, done)
  }
  _final(done: () => void) {
    this.channel?.end()
    done()
    this.destroy()
  }
  _destroy(error: Error | null, done: (error: Error | null) => void) {
    this.ssh.destroy()
    done(error)
  }
}

export function createLocalPool(databaseName: string) {
  const pool = new Pool({
    user: "blogauth", database: databaseName,
    host: process.env.BLOG_DB_SOCKET_DIR || "/var/run/postgresql",
    max: 4, idleTimeoutMillis: 25000, connectionTimeoutMillis: 5000,
    query_timeout: 7000, maxLifetimeSeconds: 240,
  })
  pool.on("error", (error) => console.error("[db] idle client error", error.message))
  return pool
}

let pool: Pool | undefined
export function database() {
  if (pool) return pool
  const {
    BLOG_DB_HOST: host,
    BLOG_DB_FINGERPRINT: fingerprint,
    BLOG_DB_KEY: privateKey,
    BLOG_DB_NAME: databaseName,
  } = process.env
  if (!host || !fingerprint || !privateKey) throw new Error("Missing database configuration")
  pool = new Pool({
    user: "blogauth", database: databaseName || "blog_preview", application_name: "new_blog_auth",
    ssl: false, stream: () => new PgSocket({ host, fingerprint, privateKey: Buffer.from(privateKey, "base64").toString() }),
    max: 2, idleTimeoutMillis: 25000, connectionTimeoutMillis: 20000,
    query_timeout: 7000, maxLifetimeSeconds: 240,
  })
  pool.on("error", () => console.warn("Idle database connection closed"))
  return pool
}
