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
export const TAB_PATHS: readonly string[] = TABS.map((t) => t.path)
