import { createHash, randomBytes } from "node:crypto"
import type { Pool } from "pg"
import { verifyPassword } from "./password"

export const lifetime = 8 * 60 * 60
export const cookieName = "__Host-blog-admin"
const digest = (value: string) => createHash("sha256").update(value).digest()

export function cookie(token: string) {
  return [cookieName + "=" + token, "HttpOnly", "Secure", "SameSite=Strict",
    "Path=/", "Max-Age=" + (token ? lifetime : 0)].join("; ")
}

export function readToken(header: string | undefined) {
  const value = header?.split(";").map(item => item.trim())
    .find(item => item.startsWith(cookieName + "="))?.slice(cookieName.length + 1)
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null
}

export async function login(db: Pool, email: string, password: string, ip: string) {
  // Atomic fixed window shared by all function instances. No raw IPs stored.
  const limits = await db.query(`
    INSERT INTO blog_auth.login_limits AS l (bucket, attempts, reset_at)
    VALUES ($1, 1, now() + interval '10 minutes'), ($2, 1, now() + interval '10 minutes')
    ON CONFLICT (bucket) DO UPDATE SET
      attempts = CASE WHEN l.reset_at <= now() THEN 1 ELSE least(l.attempts + 1, 21) END,
      reset_at = CASE WHEN l.reset_at <= now() THEN excluded.reset_at ELSE l.reset_at END
    RETURNING attempts, bucket = $1 AS by_ip
  `, [digest("ip:" + ip), digest("account:" + email)])
  if (limits.rows.some(r => r.attempts > (r.by_ip ? 20 : 8))) return { status: 429 } as const

  const { rows: [admin] } = await db.query(
    "SELECT id, email, password_hash FROM blog_auth.admin_users WHERE email=$1 AND enabled", [email])
  const valid = await verifyPassword(password, admin?.password_hash)
  if (!valid || !admin) return { status: 401 } as const
  const token = randomBytes(32).toString("base64url")
  const result = await db.query(`
    WITH reset AS (DELETE FROM blog_auth.login_limits WHERE bucket=$5)
    INSERT INTO blog_auth.admin_sessions (token_hash, admin_id, expires_at)
    SELECT $1, id, now() + $2 * interval '1 second'
    FROM blog_auth.admin_users WHERE id=$3 AND enabled AND password_hash=$4
  `, [digest(token), lifetime, admin.id, admin.password_hash, digest("account:" + email)])
  if (result.rowCount !== 1) return { status: 401 } as const
  return { status: 200, token, user: { id: admin.id, email: admin.email } } as const
}

export async function session(db: Pool, token: string) {
  const result = await db.query(`
    SELECT u.id, u.email FROM blog_auth.admin_sessions s
    JOIN blog_auth.admin_users u ON s.admin_id = u.id
    WHERE s.token_hash=$1 AND s.expires_at > now() AND u.enabled
  `, [digest(token)])
  return result.rows[0] ?? null
}

export async function logout(db: Pool, token: string) {
  await db.query("DELETE FROM blog_auth.admin_sessions WHERE token_hash=$1", [digest(token)])
}
