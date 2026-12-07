// Inter comes in one file per subset (@fontsource-variable/inter, main.tsx),
// and the browser loads a file only when the page shows a letter in its
// unicode-range. A Turkish or an English page loads two: latin, and latin-ext
// for ğ, ş, İ and ₺. The service worker precaches only those
// (vite.config.ts); the others (cyrillic, greek, vietnamese) stay deployed,
// and a browser that meets such a letter fetches its file over the network.
export const PRECACHED_FONTS = ["latin", "latin-ext"]

/** The subset of a built Inter file (assets/inter-latin-ext-wght-normal-<hash>.woff2). */
export const fontSubset = (name: string) => /^assets\/inter-(.+)-wght-normal-[\w-]+\.woff2$/.exec(name)?.[1]

/** Whether a built file is one of Inter's subsets left out of the precache. */
export function leftOutFont(name: string): boolean {
  const subset = fontSubset(name)
  return subset !== undefined && !PRECACHED_FONTS.includes(subset)
}
