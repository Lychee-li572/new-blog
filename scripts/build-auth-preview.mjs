import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const stage = mkdtempSync(join(tmpdir(), "new-blog-auth-"))
const writeConfig = (name, value) => writeFileSync(join(stage, name), JSON.stringify(value, null, 2))

mkdirSync(join(stage, "preview"), { recursive: true })
for (const file of ["index.html", "auth.js"]) {
  copyFileSync(join(root, "preview", file), join(stage, "preview", file))
}
writeConfig("package.json", {
  private: true, engines: { node: "24.x" }, scripts: { build: "cp -r preview dist" },
})
writeConfig("vercel.json", {
  framework: null, buildCommand: "npm run build", outputDirectory: "dist",
  rewrites: [{ source: "/api/:path*", destination: "https://1.15.238.15/api/:path*" }],
  headers: [{ source: "/(.*)", headers: [
    { key: "X-Robots-Tag", value: "noindex" },
    { key: "X-Frame-Options", value: "DENY" },
  ] }],
})
console.log(stage)
