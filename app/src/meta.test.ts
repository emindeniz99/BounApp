// A link to a tab, shared in WhatsApp or found in a search, must describe that
// tab and point at boun.app (not /beta/ or the preview's host), and the build
// must stop rather than publish pages that lost their metadata.
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { META, SITE, headFor, tabOf } from "./meta"
import { PAGES } from "./routes"

const INDEX = readFileSync(new URL("../index.html", import.meta.url), "utf8")

describe("headFor", () => {
  it("gives each tab's page its own Turkish title, description and canonical URL", () => {
    const titles = new Set<string>()
    for (const tab of PAGES) {
      const html = headFor(INDEX, tab.path)
      const url = tab.path ? `${SITE}/${tab.path}/` : `${SITE}/`
      expect(html).toContain(`<title>${META[tab.key].tr.title}</title>`)
      expect(html).toContain(`<meta name="description" content="${META[tab.key].tr.description}" />`)
      expect(html).toContain(`<link rel="canonical" href="${url}" />`)
      expect(html).toContain(`<meta property="og:url" content="${url}" />`)
      expect(html).toContain(`<meta property="og:image" content="${SITE}/og.png" />`)
      expect(html.match(/<title>/g)).toHaveLength(1)
      expect(html.match(/name="description"/g)).toHaveLength(1)
      titles.add(META[tab.key].tr.title)
    }
    expect(titles.size).toBe(PAGES.length)
  })

  it("preloads a tab's own files once, and none the page already loads", () => {
    const page = INDEX.replace("</head>", '<link rel="modulepreload" crossorigin href="/assets/runtime.js">\n</head>')
    const html = headFor(page, "menu", { modules: ["assets/Menu-1.js", "assets/runtime.js", "assets/DishSheet-2.js"] })
    expect(html.match(/assets\/runtime\.js/g)).toHaveLength(1)
    expect(html).toContain('<link rel="modulepreload" crossorigin href="/assets/Menu-1.js" />')
    expect(html).toContain('<link rel="modulepreload" crossorigin href="/assets/DishSheet-2.js" />')
  })

  it("preloads data in the mode fetch() uses, or the browser downloads it twice", () => {
    const html = headFor(INDEX, "campus", { data: ["/api/v2/academic.json"] })
    expect(html).toContain('<link rel="preload" as="fetch" crossorigin href="/api/v2/academic.json" />')
  })

  it("stops the build when index.html has nothing to fill in", () => {
    expect(() => headFor(INDEX.replace(/<title>[^<]*<\/title>/, ""), "menu")).toThrow(/no <title>/)
    expect(() => headFor(INDEX.replace(/<meta name="description"[^>]*>/, ""), "menu")).toThrow(/description/)
    expect(() => headFor(INDEX, "beta")).toThrow(/no tab/)
  })
})

describe("sitemap.xml", () => {
  // Beside the app in the repository, as it also lists /api/.
  const root = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8")

  it("lists every page by its canonical address, and robots.txt names it", () => {
    const listed = [...root("sitemap.xml").matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1])
    expect(listed).toEqual([...PAGES.map((p) => `${SITE}/${p.path ? `${p.path}/` : ""}`), `${SITE}/api/`])
    expect(root("robots.txt")).toContain(`\nSitemap: ${SITE}/sitemap.xml\n`)
  })
})

describe("tabOf", () => {
  it("finds the tab with or without the trailing slash, and Bugün for anything else", () => {
    expect(tabOf("/")).toBe("today")
    expect(tabOf("/menu")).toBe("menu")
    expect(tabOf("/menu/")).toBe("menu")
    expect(tabOf("/campus/")).toBe("campus")
    expect(tabOf("/more")).toBe("more")
    expect(tabOf("/status/")).toBe("status")
    expect(tabOf("/nope/")).toBe("today")
  })

  it("has a title and description for every tab in both languages", () => {
    for (const tab of PAGES) {
      for (const lang of ["tr", "en"] as const) {
        expect(META[tab.key][lang].title).toContain("boun.app")
        expect(META[tab.key][lang].description.length).toBeGreaterThan(50)
      }
    }
  })
})
