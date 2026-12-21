import { build } from "esbuild"
import { mkdirSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../", import.meta.url))
const outfile = resolve(root, process.argv[2] || "dist-api/server.cjs")
mkdirSync(dirname(outfile), { recursive: true })
await build({
  entryPoints: [resolve(root, "server/standalone.ts")],
  outfile,
  bundle: true,
  platform: "node",
  target: "node24",
  format: "cjs",
  sourcemap: false,
  legalComments: "none",
  external: ["pg-native", "cpu-features"],
  logLevel: "info",
})
console.log(outfile)
