import { createHash } from "node:crypto"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import pandacss from "@pandacss/vite"
import react from "@vitejs/plugin-react"
import type { Plugin, Rolldown } from "vite"
import { defineConfig } from "vitest/config"
import { PRECACHED_FONTS, fontSubset, leftOutFont } from "./src/fonts.ts"
import { API } from "./src/lib/api.ts"
import { headFor } from "./src/meta.ts"
import { PAGE_PATHS } from "./src/routes.ts"

// The screen each tab loads on first use (src/tabs.tsx).
const SCREENS: Record<string, string> = { menu: "Menu", campus: "Campus", more: "More", status: "Status" }
// A file a tab's screen reads first, fetched while the code loads. Kampüs's
// academic year files depend on the phone's date; their index does not.
const DATA: Record<string, string[]> = { campus: ["academic/index.json"], status: ["status.json"] }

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
      for (const path of PAGE_PATHS.filter(Boolean)) {
        const data = (DATA[path] ?? []).map((file) => API + file)
        this.emitFile({ type: "asset", fileName: `${path}/index.html`, source: headFor(source, path, { modules: screenFiles(bundle, path), data }) })
      }
      html.source = headFor(source, "")
      // GitHub Pages answers any path it has no file for with /404.html. As
      // the app itself, it lets the router take every URL: an unknown one
      // lands on Bugün (App.tsx) instead of a separate error page. The noindex
      // keeps it out of a search engine whatever status it is served with: it
      // is a copy of the first page.
      this.emitFile({ type: "asset", fileName: "404.html", source: html.source.replace("</head>", `  <meta name="robots" content="noindex" />\n  </head>`) })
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
// serves index.html for every page), /beta/, the worker itself, og.png,
// which only link previews read, the dish photos, which the worker
// keeps one by one as they are seen, and the Inter subsets a Turkish or an
// English page never loads (src/fonts.ts).
// Its version is a hash of those files, so any change installs a new worker.
// Each file outside assets/ (whose names Vite takes from the content) also
// gets its own hash, so a new worker can copy it from the old precache when
// it has not changed instead of downloading it again.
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
        if (name.endsWith(".map") || name.startsWith("beta/") || (name.endsWith(".html") && name !== "index.html") || leftOutFont(name)) continue
        files.set(name, out.type === "chunk" ? out.code : out.source)
      }
      for (const name of readdirSync(publicDir, { recursive: true, encoding: "utf8" })) {
        const path = join(publicDir, name)
        // the worker takes every assets/ URL for a content-hashed one (sw.js)
        if (name.startsWith("assets/")) throw new Error(`public/${name}: public/assets/ would be taken for Vite's hashed files`)
        if (name.startsWith("photos/") && name.endsWith(".webp")) continue // cached one by one as seen (sw.js)
        if (statSync(path).isFile() && name !== "og.png") files.set(name, readFileSync(path))
      }
      const names = [...files.keys()].sort()
      for (const subset of PRECACHED_FONTS) {
        if (!names.some((name) => fontSubset(name) === subset)) throw new Error(`no Inter ${subset} file to precache: did @fontsource-variable/inter rename its files?`)
      }
      const hash = createHash("sha256")
      for (const name of names) hash.update(name).update(files.get(name)!)
      const hashes = Object.fromEntries(
        names.filter((name) => !name.startsWith("assets/")).map((name) => [name, createHash("sha256").update(files.get(name)!).digest("hex").slice(0, 16)]),
      )
      const build = { version: hash.digest("hex").slice(0, 12), files: names, hashes, pages: PAGE_PATHS }
      const source = readFileSync(join(root, "src/sw.js"), "utf8")
      const marker = "const BUILD = __BUILD__"
      if (!source.includes(marker)) throw new Error(`src/sw.js has no "${marker}" to fill in`)
      const filled = source.replace(marker, `const BUILD = ${JSON.stringify(build)}`)
      for (const fileName of [WORKER, ...OLD_WORKERS]) this.emitFile({ type: "asset", fileName, source: filled })
    },
  }
}

// The app was at /beta/ before it moved to the root. /beta/sw.js
// (src/beta-sw.js) retires the beta's service worker in browsers that still
// have it; /beta/ pages themselves fall through to 404.html, the app.
function betaWorker(): Plugin {
  let root = ""
  return {
    name: "boun-app-beta-worker",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      root = config.root
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "beta/sw.js", source: readFileSync(join(root, "src/beta-sw.js"), "utf8") })
    },
  }
}

export default defineConfig({
  base: "/",
  // README.md names the phones. iOS 15 is the last one for an iPhone 6s, 7 and first SE. This lowers syntax
  // only: what a browser lacks at run time is up to the code (src/browsers.test.ts).
  build: { target: ["ios15.4", "safari15.4", "chrome108", "edge108", "firefox121"] },
  plugins: [pandacss(), react(), tabPages(), serviceWorker(), betaWorker()],
  server: {
    fs: { allow: [".."] }, // src/lib/allergens.ts reads job/allergens.json
    // the live data, so `pnpm dev` shows today's menu
    proxy: { "/api": { target: "https://boun.app", changeOrigin: true } },
  },
  test: { include: ["src/**/*.test.ts"] },
})
