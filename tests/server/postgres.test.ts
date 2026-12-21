// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { randomUUID } from "node:crypto"
import { Pool } from "pg"
import { login, logout, session } from "../../server/auth"
import { hashPassword } from "../../server/password"

// Opt in only with a local Unix socket and a dedicated test database.
const host = process.env.BLOG_TEST_SOCKET
describe.runIf(host?.startsWith("/"))("PostgreSQL 管理员集成", () => {
  const config = { host, database: "blog_auth_test", port: Number(process.env.BLOG_TEST_PORT || 5432) }
  const owner = new Pool({ ...config, user: process.env.BLOG_TEST_OWNER })
  const db = new Pool({ ...config, user: "blogauth" })
  const email = randomUUID() + "@example.test"
  const password = randomUUID()
  const ip = randomUUID()

  beforeAll(async () => {
    await owner.query("INSERT INTO blog_auth.admin_users(email,password_hash) VALUES ($1,$2)",
      [email, await hashPassword(password)])
  })
  afterAll(async () => {
    await owner.query("DELETE FROM blog_auth.admin_users WHERE email=$1", [email])
    await Promise.all([db.end(), owner.end()])
  })

  it("应用角色不能创建管理员", async () => {
    await expect(db.query("INSERT INTO blog_auth.admin_users DEFAULT VALUES")).rejects.toMatchObject({ code: "42501" })
  })

  it("登录、查询、撤销及禁用检查", async () => {
    expect((await login(db, email, "wrong", ip)).status).toBe(401)
    const result = await login(db, email, password, ip)
    if (result.status !== 200) throw new Error("login failed")
    expect(await session(db, result.token)).toEqual(result.user)
    await owner.query("UPDATE blog_auth.admin_users SET enabled=false WHERE email=$1", [email])
    expect(await session(db, result.token)).toBeNull()
    await owner.query("UPDATE blog_auth.admin_users SET enabled=true WHERE email=$1", [email])
    await logout(db, result.token)
    expect(await session(db, result.token)).toBeNull()
  })

  it("过期会话被拒绝", async () => {
    const result = await login(db, email, password, ip)
    if (result.status !== 200) throw new Error("login failed")
    await owner.query(`UPDATE blog_auth.admin_sessions SET created_at=now()-interval '2 days',
      expires_at=now()-interval '1 day' WHERE admin_id=$1`, [result.user.id])
    expect(await session(db, result.token)).toBeNull()
  })

  it("并发失败尝试触发跨 IP 账户限流", async () => {
    const target = randomUUID() + "@example.test"
    const results = await Promise.all(Array.from({ length: 9 }, () => login(db, target, "wrong", randomUUID())))
    expect(results.filter(r => r.status === 401)).toHaveLength(8)
    expect(results.filter(r => r.status === 429)).toHaveLength(1)
  })
})
