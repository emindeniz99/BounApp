// The four tabs and their paths under boun.app/. vite.config.ts writes an
// index.html into each folder, so the paths must stay real folders. Paths are
// English for every interface language; the language is a setting, not a path.
export const TABS = [
  { key: "today", path: "" },
  { key: "menu", path: "menu" },
  { key: "campus", path: "campus" },
  { key: "more", path: "more" },
] as const

export type TabKey = (typeof TABS)[number]["key"]

/** Every page: the tabs, and /status/, which Diğer links to. */
export const PAGES = [...TABS, { key: "status", path: "status" }] as const
export type PageKey = (typeof PAGES)[number]["key"]
export const PAGE_PATHS: readonly string[] = PAGES.map((p) => p.path)
