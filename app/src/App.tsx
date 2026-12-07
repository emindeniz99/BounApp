import { useEffect } from "react"
import { Navigate, Route, Routes, useLocation } from "react-router"
import { useFavoriteTags } from "./lib/onesignal"
import { usePrefs } from "./lib/prefs"
import { useTheme } from "./lib/theme"
import { META, tabOf } from "./meta"
import { OLD_PATHS } from "./routes"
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
        <Route path="campus" element={<Screen tab="campus" />} />
        <Route path="more" element={<Screen tab="more" />} />
        {Object.entries(OLD_PATHS).map(([old, path]) => (
          <Route key={old} path={old} element={<OldPath to={path} />} />
        ))}
        <Route path="*" element={<Screen tab="today" />} />
      </Route>
    </Routes>
  )
}

/** An old Turkish tab path inside the app: the same page and query at its current path. */
function OldPath({ to }: { to: string }) {
  const { search, hash } = useLocation()
  return <Navigate to={`/${to}/${search}${hash}`} replace />
}
