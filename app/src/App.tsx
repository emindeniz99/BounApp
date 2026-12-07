import { useEffect } from "react"
import { Route, Routes, useLocation } from "react-router"
import { useFavoriteTags } from "./lib/onesignal"
import { usePrefs } from "./lib/prefs"
import { useTheme } from "./lib/theme"
import { META, tabOf } from "./meta"
import { Campus } from "./screens/Campus"
import { Menu } from "./screens/Menu"
import { More } from "./screens/More"
import { Today } from "./screens/Today"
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
        <Route index element={<Today />} />
        <Route path="menu" element={<Menu />} />
        <Route path="kampus" element={<Campus />} />
        <Route path="daha" element={<More />} />
        <Route path="*" element={<Today />} />
      </Route>
    </Routes>
  )
}
