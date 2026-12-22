import { defineConfig } from "@pandacss/dev"
import { colors, fontFamily, rounded, shadow, spacing, translucent, typography } from "./src/design/tokens"

type Pair = { light: string; dark: string }
const semantic = (group: Record<string, Pair>) =>
  Object.fromEntries(Object.entries(group).map(([name, v]) => [name, { value: { base: v.light, _dark: v.dark } }]))
const plain = (group: Record<string, string>) => Object.fromEntries(Object.entries(group).map(([k, v]) => [k, { value: v }]))

export default defineConfig({
  // preset-base gives the utilities and conditions. preset-panda's palette
  // and scales are left out, so the only tokens are DESIGN.md's.
  presets: ["@pandacss/preset-base"],
  preflight: true,
  include: ["./src/**/*.{ts,tsx}"],
  exclude: [],
  jsxFramework: "react",
  outdir: "styled-system",
  // index.html sets data-theme on <html> before the first paint: the saved
  // choice, or the phone's setting (src/lib/theme.ts keeps it in step).
  // largeText: the student's browser sets text so large that a row made for a phone no longer fits it. Here
  // 1em is that text size (16px unless changed), so a 390px phone gets there from about 125%, and at the
  // usual size nothing does: the narrowest phone, 320px, is 20em.
  conditions: { extend: { dark: '[data-theme="dark"] &', largeText: "@media (max-width: 19.5em)" } },
  theme: {
    keyframes: { pulse: { "50%": { opacity: "0.55" } } },
    tokens: {
      spacing: plain(spacing),
      radii: plain(rounded),
      fonts: { body: { value: fontFamily } },
    },
    semanticTokens: {
      colors: semantic({ ...colors, ...translucent }),
      shadows: semantic(shadow),
    },
    textStyles: Object.fromEntries(Object.entries(typography).map(([name, value]) => [name, { value }])),
  },
  globalCss: {
    html: {
      bg: "bg",
      color: "fg",
      fontFamily: "body",
      fontFeatureSettings: '"cv11"',
      letterSpacing: "-0.011em",
      WebkitTapHighlightColor: "transparent",
      colorScheme: "light",
      // the page never scrolls sideways; rows that scroll do so inside
      // themselves (clip, unlike hidden, makes no scroll container)
      overflowX: "clip",
      // the tab bar lies over the page (ui/Shell.tsx): what the browser scrolls to stops above it
      scrollPaddingBottom: "calc(68px + 1rem + env(safe-area-inset-bottom))",
    },
    // and above the tray, which sticks over the tab bar (ui/Tray.tsx)
    "html:has([data-tray])": { scrollPaddingBottom: "calc(90px + 5rem + env(safe-area-inset-bottom))" },
    // not _dark: that condition matches inside the themed element, and this
    // is the element itself
    'html[data-theme="dark"]': { colorScheme: "dark" },
    body: { minHeight: "100dvh", overflowX: "clip" },
    "button, a": { cursor: "pointer" },
    ":focus-visible": { outline: "2px solid token(colors.accent)", outlineOffset: "2px" },
    "@media (prefers-reduced-motion: reduce)": {
      "*, *::before, *::after": { animationDuration: "0.01ms !important", transitionDuration: "0.01ms !important" },
    },
  },
})
