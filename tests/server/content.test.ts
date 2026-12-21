// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { Pool } from "pg"
import type { VercelRequest, VercelResponse } from "@vercel/node"
import { login, cookie, logout } from "../../server/auth"
import { hashPassword } from "../../server/password"
import { contentHandler } from "../../server/content-handler"
import type { Resource } from "../../server/content"

const host = process.env.BLOG_TEST_SOCKET
describe.runIf(host?.startsWith("/"))("文章与分类标签接口", () => {
  const config = { host, database: "blog_auth_test", port: Number(process.env.BLOG_TEST_PORT || 5432) }
  const owner = new Pool({ ...config, user: process.env.BLOG_TEST_OWNER })
  const db = new Pool({ ...config, user: "blogauth" })
  const key = randomUUID()
  const email = key + "@example.test"
  const password = randomUUID()
  const draft = { title: "文章", slug: key, content: "正文", category: key, tags: [key+"2", key+"1", key+"2"] }
  let token = ""
  let original: { id: string, updated_at: string } | undefined

  async function call(resource: Resource, method = "GET", query = {}, body = {}, admin = true,
      auth = token, origin = "https://example.test") {
    const req = { method, query, body, headers: { cookie: auth ? cookie(auth) : "", origin,
      host: "example.test", "x-blog-admin": "1", "content-type": "application/json" } }
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() }
    await contentHandler(resource, admin, () => db)(req as unknown as VercelRequest, res as unknown as VercelResponse)
    return { status: res.status.mock.calls.at(-1)?.[0], data: res.json.mock.calls[0][0] }
  }
  beforeAll(async () => {
    vi.stubEnv("VERCEL_ENV", "preview")
    vi.stubEnv("BLOG_DB_KEY", "test")
    await owner.query("INSERT INTO blog_auth.admin_users(email,password_hash) VALUES ($1,$2)",
      [email, await hashPassword(password)])
    const result = await login(db, email, password, key)
    if (result.status !== 200) throw Error("login")
    token = result.token
    original = (await owner.query("SELECT id,updated_at::text FROM blog_content.posts WHERE featured")).rows[0]
  })
  afterAll(async () => {
    await owner.query("DELETE FROM blog_content.posts WHERE slug LIKE $1", [key+"%"])
    if (original) await owner.query("UPDATE blog_content.posts SET featured=true,updated_at=$1 WHERE id=$2",
      [original.updated_at, original.id])
    for (const table of ["categories", "tags"])
      await owner.query("DELETE FROM blog_content."+table+" WHERE name LIKE $1", [key+"%"])
    await owner.query("DELETE FROM blog_auth.admin_users WHERE email=$1", [email])
    await Promise.all([db.end(), owner.end()])
    vi.unstubAllEnvs()
  })

  it("拒绝越权、跨站、错误字段、无效查询和生产访问", async () => {
    expect((await call("posts","POST",{},draft,false)).status).toBe(405)
    expect((await call("posts","POST",{},draft,true,"")).status).toBe(401)
    expect((await call("posts","POST",{},draft,true,token,"https://elsewhere.test")).status).toBe(403)
    expect((await call("posts","POST",{},{...draft,origin:"supabase"})).status).toBe(400)
    expect((await call("posts","GET",{published:"false"},{},false)).status).toBe(400)
    expect((await call("posts","GET",{limit:"101"})).status).toBe(400)
    vi.stubEnv("VERCEL_ENV", "production")
    expect((await call("posts")).status).toBe(200)
    vi.stubEnv("BLOG_DB_KEY", "disabled")
    expect((await call("posts")).status).toBe(404)
    vi.stubEnv("BLOG_DB_KEY", "test")
    vi.stubEnv("VERCEL_ENV", "preview")
  })

  it("草稿、未公开的分类和标签对访客不可见，标签保序去重", async () => {
    const saved = await call("posts","POST",{},draft)
    expect(saved.status).toBe(201)
    const id = saved.data.post.id
    try {
      expect((await call("posts","GET",{id})).data.post).toMatchObject({published:false, tags:[key+"2",key+"1"]})
      expect((await call("posts","GET",{slug:key},{},false)).status).toBe(404)
      expect((await call("posts","GET",{tag:key+"2"},{},false)).data.total).toBe(0)
      for (const resource of ["tags","categories"] as const) {
        const result = await call(resource,"GET",{},{},false)
        expect(result.data[resource].some((v:{name:string})=>v.name.startsWith(key))).toBe(false)
      }
      expect((await call("posts","PATCH",{id},{featured:true})).status).toBe(400)
      expect((await call("posts","PATCH",{id},{published:true})).status).toBe(200)
      const list = await call("posts","GET",{category:key,tag:key+"1",limit:"1"},{},false)
      expect(list.data.posts[0]).not.toHaveProperty("content")
      expect(list.data.total).toBe(1)
      expect((await call("posts","GET",{slug:key},{},false)).data.post.content).toBe("正文")
      expect((await call("posts","PATCH",{id},{tags:[],category:""})).data.post).toMatchObject({tags:[],category:""})
    } finally { expect((await call("posts","DELETE",{id})).status).toBe(200) }
  })

  it("推荐互斥、重复 slug 回滚、下架自动取消推荐", async () => {
    const post = { ...draft, slug:key+"a", published:true, featured:true }
    const a = (await call("posts","POST",{},post)).data.post
    expect((await call("posts","POST",{},post)).status).toBe(409)
    expect((await call("posts","GET",{id:a.id})).data.post.featured).toBe(true)
    const b = (await call("posts","POST",{},{...post,slug:key+"b"})).data.post
    expect((await call("posts","GET",{id:a.id})).data.post.featured).toBe(false)
    expect((await call("posts","PATCH",{id:b.id},{published:false})).data.post.featured).toBe(false)
    expect((await call("posts","PATCH",{id:b.id},{title:"变更",tags:[null]})).status).toBe(400)
    expect((await call("posts","GET",{id:b.id})).data.post.title).toBe(post.title)
  })

  it.each(["categories","tags"] as const)("%s 名称更新、引用保护及删除", async resource => {
    const field = resource === "tags" ? "tag" : "category"
    const item = (await call(resource,"POST",{},{name:key+"new"})).data[field]
    const id = item.id
    const name = key+"renamed"
    expect((await call(resource,"PATCH",{id},{name})).data[field].name).toBe(name)
    const saved = await call("posts","POST",{},{...draft,slug:key+resource,category:name,tags:[name]})
    expect((await call(resource,"DELETE",{id})).status).toBe(409)
    await call("posts","DELETE",{id:saved.data.post.id})
    expect((await call(resource,"DELETE",{id})).status).toBe(200)
    expect((await call(resource,"DELETE",{id})).status).toBe(404)
    const other = resource === "tags" ? "categories" : "tags"
    await owner.query("DELETE FROM blog_content."+other+" WHERE name=$1",[name])
  })

  it("注销后拒绝旧令牌", async () => {
    await logout(db,token)
    expect((await call("tags")).status).toBe(401)
  })
})
