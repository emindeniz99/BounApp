// The design tokens of DESIGN.md's front matter, for code. panda.config.ts
// builds Panda's tokens from this file; tokens.test.ts keeps the two equal.
// Hex and rgba values live here and nowhere else in the app.

/** Light value, and the dark one where it differs. */
export const colors = {
  bg: { light: "#F5F6FA", dark: "#070B14" },
  surface: { light: "#FFFFFF", dark: "#0F1522" },
  "surface-2": { light: "#EDF0F6", dark: "#182033" },
  fg: { light: "#0B1426", dark: "#EAF0FA" },
  muted: { light: "#4A5568", dark: "#A3AFC2" },
  faint: { light: "#8A94A6", dark: "#6E7A90" },
  accent: { light: "#1346B0", dark: "#8DB0FF" },
  "accent-soft": { light: "#E4EBFA", dark: "#1A2A4D" },
  "on-accent": { light: "#FFFFFF", dark: "#071022" },
  line: { light: "#E4E8F0", dark: "#1E2838" },
  hero: { light: "#0F2E73", dark: "#13265A" },
  "hero-fg": { light: "#FFFFFF", dark: "#FFFFFF" },
  "hero-muted": { light: "#C6D2EE", dark: "#BBC8E6" },
  "hero-ok": { light: "#5EE9B5", dark: "#5EE9B5" },
  chart: { light: "#1346B0", dark: "#749BF2" },
} as const

/** Colours with no hex form, so not in DESIGN.md's front matter (its prose names them). */
export const translucent = {
  "hero-track": { light: "rgba(255, 255, 255, 0.18)", dark: "rgba(255, 255, 255, 0.16)" },
  scrim: { light: "rgba(11, 20, 38, 0.42)", dark: "rgba(0, 0, 0, 0.6)" },
} as const

/** Card shadow: light mode only (DESIGN.md, Elevation & Depth). */
export const shadow = {
  card: { light: "0 1px 2px rgba(11, 20, 38, 0.06), 0 4px 16px rgba(11, 20, 38, 0.05)", dark: "none" },
} as const

export const fontFamily = "Inter Variable, Inter, system-ui, sans-serif"

type Type = { fontSize: string; fontWeight: number; lineHeight: number; letterSpacing: string }

export const typography = {
  wordmark: { fontSize: "1.1875rem", fontWeight: 800, lineHeight: 1.2, letterSpacing: "-0.03em" },
  display: { fontSize: "2.125rem", fontWeight: 750, lineHeight: 1, letterSpacing: "-0.04em" },
  "headline-lg": { fontSize: "1.875rem", fontWeight: 800, lineHeight: 1.05, letterSpacing: "-0.035em" },
  "headline-md": { fontSize: "1.75rem", fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.035em" },
  stat: { fontSize: "2rem", fontWeight: 800, lineHeight: 1, letterSpacing: "-0.05em" },
  "stat-sm": { fontSize: "1.375rem", fontWeight: 800, lineHeight: 1.1, letterSpacing: "-0.03em" },
  "title-lg": { fontSize: "1.5rem", fontWeight: 800, lineHeight: 1.2, letterSpacing: "-0.03em" },
  "title-md": { fontSize: "1.25rem", fontWeight: 750, lineHeight: 1.25, letterSpacing: "-0.025em" },
  "body-lg": { fontSize: "1rem", fontWeight: 600, lineHeight: 1.35, letterSpacing: "-0.015em" },
  "body-md": { fontSize: "0.9375rem", fontWeight: 400, lineHeight: 1.5, letterSpacing: "-0.011em" },
  "label-md": { fontSize: "0.875rem", fontWeight: 650, lineHeight: 1.35, letterSpacing: "-0.011em" },
  "label-sm": { fontSize: "0.8125rem", fontWeight: 650, lineHeight: 1.35, letterSpacing: "-0.011em" },
  caption: { fontSize: "0.75rem", fontWeight: 650, lineHeight: 1.35, letterSpacing: "0em" },
  overline: { fontSize: "0.75rem", fontWeight: 700, lineHeight: 1.35, letterSpacing: "0.07em" },
  badge: { fontSize: "0.6875rem", fontWeight: 750, lineHeight: 1.2, letterSpacing: "0.02em" },
} as const satisfies Record<string, Type>

export const rounded = {
  xs: "3px",
  sm: "8px",
  md: "12px",
  lg: "16px",
  xl: "20px",
  "2xl": "24px",
  sheet: "28px",
  full: "9999px",
} as const

export const spacing = {
  "0.5": "2px",
  "1": "4px",
  "1.5": "6px",
  "2": "8px",
  "3": "12px",
  "4": "16px",
  "5": "20px",
  "6": "24px",
  "8": "32px",
} as const
