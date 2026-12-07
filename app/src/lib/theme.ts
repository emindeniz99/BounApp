// Light or dark on <html data-theme>. index.html sets it before the first
// paint; this keeps it in step with the student's choice and, when they made
// none, with the phone's setting as it changes.
import { useEffect } from "react"
import { usePrefs } from "./prefs"

const os = () => matchMedia("(prefers-color-scheme: dark)")

export function useTheme(): "light" | "dark" {
  const { theme } = usePrefs()
  const resolved = theme ?? (os().matches ? "dark" : "light")
  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.theme = theme ?? (os().matches ? "dark" : "light")
    }
    apply()
    if (theme) return
    const media = os()
    media.addEventListener("change", apply)
    return () => media.removeEventListener("change", apply)
  }, [theme])
  return resolved
}
