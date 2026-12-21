import type { Pool, PoolClient } from "pg"

export type Resource = "posts" | "categories" | "tags"
export class RequestError extends Error {
  constructor(public status: number, code: string) { super(code) }
}
function invalid(): never { throw new RequestError(400, "invalid_request") }
export function validId(id: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) invalid()
  return id
}
function required(row: unknown) {
  if (!row) throw new RequestError(404, "not_found")
  return row
}
function label(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 100 || value.includes("\0")) invalid()
  return value.trim()
}
function page(value: string | undefined, fallback: number, min: number, max: number) {
  if (value === undefined) return fallback
  if (!/^\d+$/.test(value) || +value < min || +value > max) invalid()
  return +value
}

export async function readContent(db: Pool, resource: Resource, admin: boolean, q: Record<string, string>) {
  if (resource !== "posts") {
    if (Object.keys(q).length) invalid()
    const join = resource === "tags"
      ? "LEFT JOIN blog_content.post_tags pt ON pt.tag_id=x.id LEFT JOIN blog_content.posts p ON p.id=pt.post_id"
      : "LEFT JOIN blog_content.posts p ON p.category_id=x.id"
    const { rows } = await db.query(`
      SELECT x.id,x.name,count(p.id)::int AS post_count
      FROM blog_content.${resource} x ${join}
      ${admin ? "" : "WHERE p.published"}
      GROUP BY x.id ORDER BY x.name,x.id`)
    return { [resource]: rows }
  }

  const params: (string | number)[] = []
  const where = admin ? [] : ["published"]
  const bind = (value: string | number) => "$" + params.push(value)
  if (q.id !== undefined || q.slug !== undefined) {
    if (Object.keys(q).length !== 1 || (q.id !== undefined && !admin)) invalid()
    where.push(q.id !== undefined ? "id=" + bind(validId(q.id)) : "slug=" + bind(q.slug))
    const { rows } = await db.query(`SELECT * FROM blog_content.post_details WHERE ${where.join(" AND ")}`, params)
    return { post: required(rows[0]) }
  }

  for (const [key, value] of Object.entries(q)) {
    switch (key) {
      case "category": where.push("category=" + bind(value)); break
      case "tag": where.push(bind(value) + "=ANY(tags)"); break
      case "q": {
        const search = bind(value)
        where.push(`strpos(lower(title || ' ' || coalesce(summary,'')),lower(${search}))>0`)
        break
      }
      case "featured":
      case "published":
        if (key === "published" && !admin) invalid()
        if (!["true", "false"].includes(value)) invalid()
        where.push(key + "=" + bind(value) + "::boolean")
        break
      case "limit": case "offset": break
      default: invalid()
    }
  }
  const limit = page(q.limit, 20, 1, 100)
  const offset = page(q.offset, 0, 0, 1000000)
  const { rows } = await db.query(`
    WITH matches AS (
      SELECT id,slug,title,summary,category,tags,cover_image,read_time,published,featured,created_at,updated_at,origin
      FROM blog_content.post_details ${where.length ? "WHERE " + where.join(" AND ") : ""}
    )
    SELECT count(*)::int AS total,coalesce((SELECT json_agg(batch) FROM (
      SELECT * FROM matches ORDER BY ${admin ? "created_at" : "updated_at"} DESC,id
      LIMIT ${bind(limit)} OFFSET ${bind(offset)}
    ) batch),'[]') AS posts FROM matches`, params)
  return { ...rows[0], limit, offset }
}

type Body = Record<string, unknown>
function postFields(body: Body) {
  const fields: Body = {}
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === "string" && value.includes("\0")) invalid()
    switch (key) {
      case "title": case "slug":
        if (typeof value !== "string" || !value.trim() || value.length > (key === "slug" ? 255 : 500)) invalid()
        fields[key] = value.trim()
        break
      case "content":
        if (typeof value !== "string") invalid()
        fields[key] = value
        break
      case "summary": case "cover_image":
        if (value !== null && (typeof value !== "string" || value.length > 4096)) invalid()
        fields[key] = value
        break
      case "read_time":
        if (value !== null && (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100000)) invalid()
        fields[key] = value
        break
      case "featured": case "published":
        if (typeof value !== "boolean") invalid()
        fields[key] = value
        break
      case "category": case "tags": break
      default: invalid()
    }
  }
  return fields
}

async function savePost(client: PoolClient, id: string | undefined, body: Body) {
  const fields = postFields(body)
  if (id) {
    const { rows } = await client.query("SELECT published FROM blog_content.posts WHERE id=$1 FOR UPDATE", [id])
    required(rows[0])
    if (fields.featured && !(fields.published ?? rows[0].published)) invalid()
  } else {
    if (!fields.slug || !fields.title || fields.content === undefined || (fields.featured && !fields.published)) invalid()
    if (fields.read_time === undefined) fields.read_time = 5
  }
  if (fields.published === false) fields.featured = false
  if (fields.featured) {
    await client.query("UPDATE blog_content.posts SET featured=false,updated_at=now() WHERE featured")
  }
  if ("category" in body) {
    fields.category_id = null
    if (body.category !== null && body.category !== "") {
      const { rows } = await client.query(`INSERT INTO blog_content.categories(name) VALUES ($1)
        ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id`, [label(body.category)])
      fields.category_id = rows[0].id
    }
  }
  const keys = Object.keys(fields)
  const values = Object.values(fields)
  if (id) {
    const assignments = keys.map((key, i) => key + "=$" + (i + 1))
    assignments.push("updated_at=now()")
    await client.query(`UPDATE blog_content.posts SET ${assignments.join(",")} WHERE id=$${values.length+1}`, [...values, id])
  } else {
    const { rows } = await client.query(`INSERT INTO blog_content.posts(${keys.join(",")})
      VALUES (${keys.map((_, i) => "$" + (i + 1)).join(",")}) RETURNING id`, values)
    id = rows[0].id
  }
  if ("tags" in body) {
    if (!Array.isArray(body.tags) || body.tags.length > 50) invalid()
    const tags = [...new Set(body.tags.map(label))]
    await client.query("DELETE FROM blog_content.post_tags WHERE post_id=$1", [id])
    await client.query(`WITH names AS (SELECT * FROM unnest($2::text[]) WITH ORDINALITY AS n(name,ord)),
      saved AS (INSERT INTO blog_content.tags(name) SELECT name FROM names
        ON CONFLICT(name) DO UPDATE SET name=excluded.name RETURNING id,name)
      INSERT INTO blog_content.post_tags(post_id,tag_id,position)
      SELECT $1,s.id,n.ord-1 FROM saved s JOIN names n USING(name)`, [id, tags])
  }
  return { post: (await client.query("SELECT * FROM blog_content.post_details WHERE id=$1", [id])).rows[0] }
}

export async function writeContent(db: Pool, resource: Resource, method: string, id: string | undefined, data: unknown) {
  if (method === "POST" ? id !== undefined : !id) invalid()
  if (id) validId(id)
  if (!data || typeof data !== "object" || Array.isArray(data)) invalid()
  const body = data as Body
  const keys = Object.keys(body)
  if (method === "DELETE" ? keys.length : !keys.length) invalid()
  const client = await db.connect()
  try {
    await client.query("BEGIN")
    // Serialize low-volume editorial writes, including competing featured changes.
    await client.query("SELECT pg_advisory_xact_lock(918633, 1)")
    let result
    if (method === "DELETE") {
      const { rows } = await client.query(`DELETE FROM blog_content.${resource} WHERE id=$1 RETURNING id`, [id])
      required(rows[0])
      result = { deleted: id }
    } else if (resource === "posts") {
      result = await savePost(client, id, body)
    } else {
      if (keys.length !== 1 || keys[0] !== "name") invalid()
      const name = label(body.name)
      const { rows } = id
        ? await client.query(`UPDATE blog_content.${resource} SET name=$1 WHERE id=$2 RETURNING *`, [name,id])
        : await client.query(`INSERT INTO blog_content.${resource}(name) VALUES ($1) RETURNING *`, [name])
      result = { [resource === "tags" ? "tag" : "category"]: required(rows[0]) }
    }
    await client.query("COMMIT")
    return result
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  } finally {
    client.release()
  }
}
