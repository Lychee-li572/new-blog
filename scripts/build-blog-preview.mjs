import { execFileSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const stage = mkdtempSync(join(tmpdir(), "new-blog-blog-"))
const web = mkdtempSync(join(tmpdir(), "new-blog-web-"))

const readConfig = name => JSON.parse(readFileSync(join(root, name), "utf8"))
const writeConfig = (name, value) => writeFileSync(join(stage, name), JSON.stringify(value, null, 2))
const dependencies = readConfig("package.json").dependencies
const pg = dependencies.pg
const ssh2 = dependencies.ssh2
const blob = dependencies["@vercel/blob"]
const runtime = readConfig("vercel.json").functions["api/**/*.ts"]

function readEnvValues(file) {
  try {
    const values = {}
    for (const line of readFileSync(join(root, file), "utf8").split(/\r?\n/)) {
      const match = line.match(/^([A-Z0-9_]+)=(.*)$/)
      if (match) values[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, "")
    }
    return values
  } catch {
    return {}
  }
}

function walk(dir) {
  const files = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) files.push(...walk(path))
    else files.push(path)
  }
  return files
}

try {
  // 1. 编译 Vercel Functions（api/ 与 server/）
  execFileSync(process.execPath, [
    join(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.server.json",
    "--noEmit", "false", "--outDir", stage,
  ], { cwd: root, stdio: "inherit" })

  // 2. 在独立目录构建前端，不复制 .env.local，避免 Supabase 凭据进入产物
  for (const name of ["index.html", "src", "public", "package.json", "tsconfig.json", "vite.config.ts"]) {
    cpSync(join(root, name), join(web, name), { recursive: true })
  }
  symlinkSync(join(root, "node_modules"), join(web, "node_modules"), "dir")

  const env = { ...process.env }
  delete env.VITE_SUPABASE_URL
  delete env.VITE_SUPABASE_ANON_KEY
  env.BLOG_SKIP_PHOTOS = "1"

  execFileSync(process.execPath, [
    join(root, "node_modules/vite/bin/vite.js"), "build",
    "--outDir", join(stage, "dist"), "--emptyOutDir",
  ], { cwd: web, env, stdio: "inherit" })

  // 3. 确认构建产物不含本机真实 Supabase 凭据
  const localEnv = readEnvValues(".env.local")
  const secrets = [localEnv.VITE_SUPABASE_URL, localEnv.VITE_SUPABASE_ANON_KEY]
    .filter(value => typeof value === "string" && value.length >= 12)
  for (const file of walk(join(stage, "dist"))) {
    const text = readFileSync(file, "utf8")
    for (const secret of secrets) {
      if (text.includes(secret)) throw new Error(`预览产物包含本机 Supabase 配置: ${relative(stage, file)}`)
    }
  }

  // 4. 生成独立部署配置：静态前端 + HKG 函数 + SPA 回退
  mkdirSync(join(stage, "dist"), { recursive: true })
  writeConfig("package.json", {
    private: true,
    engines: { node: "24.x" },
    scripts: { build: "node -e \"require('fs').accessSync('dist/index.html')\"" },
    dependencies: { pg, ssh2, "@vercel/blob": blob },
  })
  writeConfig("vercel.json", {
    framework: null,
    buildCommand: "npm run build",
    outputDirectory: "dist",
    functions: { "api/**/*.js": runtime },
    rewrites: [
      { source: "/((?!api/|games/|toolbox-assets/).*)", destination: "/index.html" },
    ],
    headers: [{
      source: "/(.*)",
      headers: [
        { key: "X-Robots-Tag", value: "noindex" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    }],
  })
  console.log(stage)
} finally {
  rmSync(web, { recursive: true, force: true })
}
