// Inter comes in one file per subset (@fontsource-variable/inter, main.tsx),
// and the browser loads a file only when the page shows a letter in its
// unicode-range. A Turkish or an English page loads one, latin: ğ, ş, İ and ₺
// come from a face of their own in the CSS (index.css). The service worker
// precaches only that one (vite.config.ts); the others (latin-ext, cyrillic,
// greek, vietnamese) stay deployed, and a browser that meets such a letter, as
// in a foreign director's name, fetches its file over the network.
export const PRECACHED_FONTS = ["latin"]

/** The subset of a built Inter file (assets/inter-latin-ext-wght-normal-<hash>.woff2). */
export const fontSubset = (name: string) => /^assets\/inter-(.+)-wght-normal-[\w-]+\.woff2$/.exec(name)?.[1]

/** Whether a built file is one of Inter's subsets left out of the precache. */
export function leftOutFont(name: string): boolean {
  const subset = fontSubset(name)
  return subset !== undefined && !PRECACHED_FONTS.includes(subset)
}
