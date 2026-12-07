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

export default defineConfig({
  base: "/beta/",
  plugins: [pandacss(), react(), tabPages()],
  server: {
    // the live data, so `pnpm dev` shows today's menu
    proxy: { "/api": { target: "https://boun.app", changeOrigin: true } },
  },
  test: { include: ["src/**/*.test.ts"] },
})
