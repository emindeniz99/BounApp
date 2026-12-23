import { useEffect } from "react"
import { Navigate, Route, Routes, useLocation } from "react-router"
import { useAutoCampus } from "./lib/locate"
import { useFavoriteTags } from "./lib/onesignal"
import { usePrefs } from "./lib/prefs"
import { useTheme } from "./lib/theme"
import { META, tabOf } from "./meta"
import { Screen } from "./tabs"
import { Shell } from "./ui/Shell"

/** The app was at /beta/ (vite.config.ts): an old link opens the same page at the root, with its day. */
function FromBeta() {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={{ pathname: pathname.replace(/^\/beta\/*/i, "/"), search, hash }} replace />
}

export function App() {
  useTheme()
  const { lang, favorites, autoCampus } = usePrefs()
  useFavoriteTags(favorites)
  useAutoCampus(autoCampus)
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
        <Route path="campus" element={<Screen tab="campus" />} />
        <Route path="more" element={<Screen tab="more" />} />
        <Route path="status" element={<Screen tab="status" />} />
        <Route path="durum" element={<Navigate to="/status/" replace />} />
        <Route path="beta/*" element={<FromBeta />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
