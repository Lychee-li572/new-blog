import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { Pool } from "pg"
import { database } from "../server/database.ts"

const [source, mode] = process.argv.slice(2)
if (!source || !["--check", "--apply"].includes(mode)) throw Error("Specify export.csv and --check or --apply")
const snapshot = execFileSync("python3", [fileURLToPath(new URL("read-posts.py", import.meta.url)), source],
  { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
const local = process.env.BLOG_TEST_SOCKET
if (local && !local.startsWith("/")) throw Error("Expected local socket")
const targetName = local ? "blog_auth_test" : (process.env.BLOG_DB_NAME || "blog_preview")
if (!["blog_auth_test", "blog_preview", "blog"].includes(targetName)) throw Error("Unexpected target database")
const db = local ? new Pool({ host: local, user: "blogauth", database: targetName,
  port: Number(process.env.BLOG_TEST_PORT || 5432) }) : database()

const client = await db.connect()
try {
  await client.query("BEGIN")
  const { rows: [target] } = await client.query("SELECT current_database() AS db, current_user AS app")
  if (target.db !== targetName || target.app !== "blogauth")
    throw Error("Unexpected target")
  await client.query("LOCK TABLE blog_content.posts, blog_content.categories, blog_content.tags, blog_content.post_tags IN SHARE ROW EXCLUSIVE MODE")
  // Never overwrite changes in the destination. Compare full rows, including microseconds.
  const input = "WITH src AS (SELECT * FROM jsonb_populate_recordset(NULL::blog_content.post_details,$1::jsonb)) "
  const query = sql => client.query(input + sql, [snapshot])
  await query(`INSERT INTO blog_content.categories(name)
    SELECT DISTINCT category FROM src WHERE category<>'' ON CONFLICT DO NOTHING`)
  await query(`INSERT INTO blog_content.tags(name)
    SELECT DISTINCT unnest(tags) FROM src ON CONFLICT DO NOTHING`)
  const inserted = await query(`
    , added AS (
      INSERT INTO blog_content.posts(id,slug,title,summary,content,category_id,cover_image,read_time,
        published,featured,created_at,updated_at,origin)
      SELECT s.id,s.slug,s.title,s.summary,s.content,c.id,s.cover_image,s.read_time,
        s.published,s.featured,s.created_at,s.updated_at,s.origin
      FROM src s LEFT JOIN blog_content.categories c ON c.name=s.category
      ON CONFLICT (id) DO NOTHING RETURNING id
    ), links AS (
      INSERT INTO blog_content.post_tags(post_id,tag_id,position)
      SELECT a.id,t.id,x.ord-1 FROM added a JOIN src s ON s.id=a.id
      CROSS JOIN LATERAL unnest(s.tags) WITH ORDINALITY x(name,ord)
      JOIN blog_content.tags t ON t.name=x.name
    ) SELECT count(*)::int AS inserted FROM added`)
  const { rows: [check] } = await query(`
    SELECT count(*)::int AS total, count(*) FILTER (WHERE s.published)::int AS published,
      count(*) FILTER (WHERE s.featured)::int AS featured,
      count(*) FILTER (WHERE to_jsonb(s) IS DISTINCT FROM to_jsonb(d))::int AS mismatches,
      count(DISTINCT s.id)::int AS unique_ids
    FROM src s LEFT JOIN blog_content.post_details d ON s.id=d.id`)
  if (check.mismatches || check.total !== check.unique_ids) throw Error("Snapshot mismatch or duplicate ID")
  await client.query(mode === "--apply" ? "COMMIT" : "ROLLBACK")
  console.log({ ...target, ...check, ...inserted.rows[0], mode })
} catch (err) {
  await client.query("ROLLBACK")
  console.error("Import rolled back", err.code || err.message)
  process.exitCode = 1
} finally {
  client.release()
  await db.end()
}
