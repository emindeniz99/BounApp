import { useEffect } from "react"
import { Route, Routes } from "react-router"
import { usePrefs } from "./lib/prefs"
import { useTheme } from "./lib/theme"
import { Campus } from "./screens/Campus"
import { Menu } from "./screens/Menu"
import { Soon } from "./screens/Soon"
import { Today } from "./screens/Today"
import { Shell } from "./ui/Shell"

export function App() {
  useTheme()
  const { lang } = usePrefs()
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Today />} />
        <Route path="menu" element={<Menu />} />
        <Route path="kampus" element={<Campus />} />
        <Route path="daha" element={<Soon tab="more" />} />
        <Route path="*" element={<Today />} />
      </Route>
    </Routes>
  )
}
