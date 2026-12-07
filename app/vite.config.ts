import { createHash } from "node:crypto"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import pandacss from "@pandacss/vite"
import react from "@vitejs/plugin-react"
import type { Plugin } from "vite"
import { defineConfig } from "vitest/config"
import { TAB_PATHS } from "./src/routes.ts"

// GitHub Pages has no rewrite rules: a shared link to /beta/menu/ must find a
// file. Each tab gets its own copy of index.html; a day goes in the query.
function tabPages(): Plugin {
  return {
    name: "boun-app-tab-pages",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const html = bundle["index.html"]
      if (html?.type !== "asset") throw new Error("index.html is missing from the bundle")
      for (const path of TAB_PATHS.filter(Boolean)) {
        this.emitFile({ type: "asset", fileName: `${path}/index.html`, source: html.source })
      }
    },
  }
}

// The service worker (src/sw.js) precaches the app: every file the build
// makes or copies from public/, except the tab copies of index.html (the
// worker serves index.html for every page) and itself. Its version is a hash
// of those files, so any change installs a new worker.
function serviceWorker(): Plugin {
  let root = ""
  let publicDir = ""
  return {
    name: "boun-app-service-worker",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      root = config.root
      publicDir = config.publicDir
    },
    generateBundle(_, bundle) {
      const files = new Map<string, string | Uint8Array>()
      for (const [name, out] of Object.entries(bundle)) {
        if (name.endsWith(".map") || (name.endsWith(".html") && name !== "index.html")) continue
        files.set(name, out.type === "chunk" ? out.code : out.source)
      }
      for (const name of readdirSync(publicDir, { recursive: true, encoding: "utf8" })) {
        const path = join(publicDir, name)
        if (statSync(path).isFile()) files.set(name, readFileSync(path))
      }
      const names = [...files.keys()].sort()
      const hash = createHash("sha256")
      for (const name of names) hash.update(name).update(files.get(name)!)
      const build = { version: hash.digest("hex").slice(0, 12), files: names }
      const source = readFileSync(join(root, "src/sw.js"), "utf8")
      const marker = "const BUILD = __BUILD__"
      if (!source.includes(marker)) throw new Error(`src/sw.js has no "${marker}" to fill in`)
      const filled = source.replace(marker, `const BUILD = ${JSON.stringify(build)}`)
      this.emitFile({ type: "asset", fileName: "sw.js", source: filled })
    },
  }
}

export default defineConfig({
  base: "/beta/",
  plugins: [pandacss(), react(), tabPages(), serviceWorker()],
  server: {
    // the live data, so `pnpm dev` shows today's menu
    proxy: { "/api": { target: "https://boun.app", changeOrigin: true } },
  },
  test: { include: ["src/**/*.test.ts"] },
})
