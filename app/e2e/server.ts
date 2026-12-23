// The built site as GitHub Pages serves it, with api/ as /api/v2: a file it
// does not have gets 404.html, which is the app itself (vite.config.ts). A
// real server rather than answers from the test, so that the service worker's
// own requests get the same data as the page's.
import { existsSync, readFileSync, statSync } from "node:fs"
import { createServer } from "node:http"
import { extname } from "node:path"
import { fileURLToPath } from "node:url"

const DIST = fileURLToPath(new URL("../dist", import.meta.url))
const API = fileURLToPath(new URL("./api", import.meta.url))
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" }

createServer((req, res) => {
  if (req.headers.cookie?.includes("offline")) return void req.socket.destroy() // test.ts
  const { pathname } = new URL(req.url ?? "/", "http://localhost")
  const path = pathname.startsWith("/api/v2/") ? API + pathname.slice("/api/v2".length) : DIST + pathname
  let file = path.endsWith("/") ? `${path}index.html` : path
  if (!existsSync(file) || !statSync(file).isFile()) {
    res.statusCode = 404
    file = `${DIST}/404.html`
  }
  res.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream")
  res.setHeader("cache-control", "max-age=600")
  res.end(readFileSync(file))
}).listen(Number(process.env.E2E_PORT ?? 4173), "127.0.0.1") // playwright.config.ts
