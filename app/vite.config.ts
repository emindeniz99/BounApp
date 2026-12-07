import { createHash } from "node:crypto"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import pandacss from "@pandacss/vite"
import react from "@vitejs/plugin-react"
import type { Plugin, Rolldown } from "vite"
import { defineConfig } from "vitest/config"
import { API } from "./src/lib/api.ts"
import { headFor } from "./src/meta.ts"
import { OLD_PATHS, TAB_PATHS } from "./src/routes.ts"

// The screen each tab loads on first use (src/tabs.tsx).
const SCREENS: Record<string, string> = { menu: "Menu", campus: "Campus", more: "More" }
// The file a tab's largest text comes from, fetched while the code loads.
const DATA: Record<string, string[]> = { campus: ["academic.json"] }

/** The files a tab's screen needs beyond the main bundle, so its page can
 * preload them instead of waiting for the main bundle to ask. */
function screenFiles(bundle: Rolldown.OutputBundle, path: string): string[] {
  const screen = SCREENS[path]
  if (!screen) return []
  const chunks = Object.values(bundle).flatMap((out) => (out.type === "chunk" ? [out] : []))
  const start = chunks.find((c) => c.facadeModuleId?.endsWith(`/src/screens/${screen}.tsx`))
  if (!start) throw new Error(`no chunk for src/screens/${screen}.tsx`)
  const files = new Set<string>()
  const visit = (name: string) => {
    const chunk = bundle[name]
    if (chunk?.type !== "chunk" || chunk.isEntry || files.has(name)) return
    files.add(name)
    chunk.imports.forEach(visit)
  }
  visit(start.fileName)
  return [...files]
}

// GitHub Pages has no rewrite rules: a shared link to /menu/ must find a
// file. Each tab gets its own copy of index.html, with its own title,
// description, canonical URL and preloads (src/meta.ts); a day goes in the
// query.
function tabPages(): Plugin {
  return {
    name: "boun-app-tab-pages",
    apply: "build",
    enforce: "post",
    generateBundle(_, bundle) {
      const html = bundle["index.html"]
      if (html?.type !== "asset") throw new Error("index.html is missing from the bundle")
      const source = String(html.source)
      for (const path of TAB_PATHS.filter(Boolean)) {
        const data = (DATA[path] ?? []).map((file) => API + file)
        this.emitFile({ type: "asset", fileName: `${path}/index.html`, source: headFor(source, path, { modules: screenFiles(bundle, path), data }) })
      }
      html.source = headFor(source, "")
    },
  }
}

// The app's worker is served as /OneSignalSDKWorker.js: OneSignal's app is
// set up as a "Typical Site", so the SDK registers that path whatever
// OneSignal.init says (lib/onesignal.ts), and the app registers the same.
// It was also the classic page's worker (SDK v15), as were the other three:
// each serves the app's worker too, so a browser that still has one installs
// the app's worker at its next update check instead of keeping the old one.
// The page never registered pr-sw.js or pwabuilder-sw.js in this
// repository's history (only OneSignal's), but both files were published.
const WORKER = "OneSignalSDKWorker.js"
const OLD_WORKERS = ["OneSignalSDKUpdaterWorker.js", "pr-sw.js", "pwabuilder-sw.js"]

// The service worker (src/sw.js) precaches the app: every file the build
// makes or copies from public/ (the lazy-loaded tabs' chunks included, so
// each tab opens offline), except the tab copies of index.html (the worker
// serves index.html for every page), /beta/, the worker itself and og.png,
// which only link previews read.
// Its version is a hash of those files, so any change installs a new worker.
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
        if (name.endsWith(".map") || name.startsWith("beta/") || (name.endsWith(".html") && name !== "index.html")) continue
        files.set(name, out.type === "chunk" ? out.code : out.source)
      }
      for (const name of readdirSync(publicDir, { recursive: true, encoding: "utf8" })) {
        const path = join(publicDir, name)
        if (statSync(path).isFile() && name !== "og.png") files.set(name, readFileSync(path))
      }
      const names = [...files.keys()].sort()
      const hash = createHash("sha256")
      for (const name of names) hash.update(name).update(files.get(name)!)
      const build = { version: hash.digest("hex").slice(0, 12), files: names, pages: TAB_PATHS }
      const source = readFileSync(join(root, "src/sw.js"), "utf8")
      const marker = "const BUILD = __BUILD__"
      if (!source.includes(marker)) throw new Error(`src/sw.js has no "${marker}" to fill in`)
      const filled = source.replace(marker, `const BUILD = ${JSON.stringify(build)}`)
      for (const fileName of [WORKER, ...OLD_WORKERS]) this.emitFile({ type: "asset", fileName, source: filled })
    },
  }
}

// Old URLs people and installed apps still open: the app was at /beta/ before
// it moved to the root, and two tabs had Turkish paths (OLD_PATHS). Each old
// page sends the browser to the same tab and query at its current URL, and
// /beta/sw.js (src/beta-sw.js) retires the beta's service worker.
function betaRedirects(): Plugin {
  let root = ""
  return {
    name: "boun-app-beta-redirects",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      root = config.root
    },
    generateBundle() {
      // old folder -> current path; "" is the root
      const moves: [string, string][] = [
        ...TAB_PATHS.map((path): [string, string] => [path ? `beta/${path}` : "beta", path]),
        ...Object.entries(OLD_PATHS).flatMap(([old, path]): [string, string][] => [[old, path], [`beta/${old}`, path]]),
      ]
      for (const [from, path] of moves) {
        const target = path ? `/${path}/` : "/"
        const html = [
          "<!doctype html>",
          '<html lang="tr">',
          '<meta charset="utf-8" />',
          "<title>boun.app</title>",
          `<link rel="canonical" href="https://boun.app${target}" />`,
          `<script>location.replace(${JSON.stringify(target)} + location.search + location.hash)</script>`,
          `<meta http-equiv="refresh" content="0; url=${target}" />`,
          `<p><a href="${target}">boun.app${target}</a></p>`,
          "",
        ].join("\n")
        this.emitFile({ type: "asset", fileName: `${from}/index.html`, source: html })
      }
      this.emitFile({ type: "asset", fileName: "beta/sw.js", source: readFileSync(join(root, "src/beta-sw.js"), "utf8") })
    },
  }
}

export default defineConfig({
  base: "/",
  plugins: [pandacss(), react(), tabPages(), serviceWorker(), betaRedirects()],
  server: {
    // the live data, so `pnpm dev` shows today's menu
    proxy: { "/api": { target: "https://boun.app", changeOrigin: true } },
  },
  test: { include: ["src/**/*.test.ts"] },
})
