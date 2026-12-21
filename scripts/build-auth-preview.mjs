import { execFileSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const stage = mkdtempSync(join(tmpdir(), "new-blog-auth-"))
const readConfig = name => JSON.parse(readFileSync(join(root, name), "utf8"))
const writeConfig = (name, value) => writeFileSync(join(stage, name), JSON.stringify(value, null, 2))
const { pg, ssh2 } = readConfig("package.json").dependencies
const runtime = readConfig("vercel.json").functions["api/**/*.ts"]

execFileSync(process.execPath, [
  join(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.server.json",
  "--noEmit", "false", "--outDir", stage,
], { cwd: root, stdio: "inherit" })

mkdirSync(join(stage, "preview"))
for (const file of ["index.html", "auth.js"]) {
  copyFileSync(join(root, "preview", file), join(stage, "preview", file))
}
writeConfig("package.json", {
  private: true, engines: { node: "24.x" }, scripts: { build: "cp -r preview dist" },
  dependencies: { pg, ssh2 },
})
writeConfig("vercel.json", {
  framework: null, buildCommand: "npm run build", outputDirectory: "dist",
  functions: { "api/**/*.js": runtime },
  headers: [{ source: "/(.*)", headers: [
    { key: "X-Robots-Tag", value: "noindex" },
    { key: "X-Frame-Options", value: "DENY" },
  ] }],
})
console.log(stage)
