import { useEffect } from "react"
import { Route, Routes, useLocation } from "react-router"
import { useFavoriteTags } from "./lib/onesignal"
import { usePrefs } from "./lib/prefs"
import { useTheme } from "./lib/theme"
import { META, tabOf } from "./meta"
import { Screen } from "./tabs"
import { Shell } from "./ui/Shell"

export function App() {
  useTheme()
  const { lang, favorites } = usePrefs()
  useFavoriteTags(favorites)
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const { pathname } = useLocation()
  useEffect(() => {
    const { title, description } = META[tabOf(pathname)][lang]
    document.title = title
    document.querySelector('meta[name="description"]')?.setAttribute("content", description)
  }, [pathname, lang])

  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Screen tab="today" />} />
        <Route path="menu" element={<Screen tab="menu" />} />
        <Route path="kampus" element={<Screen tab="campus" />} />
        <Route path="daha" element={<Screen tab="more" />} />
        <Route path="*" element={<Screen tab="today" />} />
      </Route>
    </Routes>
  )
}
