// The four tabs and their paths under boun.app/. vite.config.ts writes an
// index.html into each folder, so the paths must stay real folders.
export const TABS = [
  { key: "today", path: "" },
  { key: "menu", path: "menu" },
  { key: "campus", path: "kampus" },
  { key: "more", path: "daha" },
] as const

export type TabKey = (typeof TABS)[number]["key"]
export const TAB_PATHS: readonly string[] = TABS.map((t) => t.path)
