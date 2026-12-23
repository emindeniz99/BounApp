// The frame every tab shares: the header (wordmark, date, campus, language,
// theme) and the bottom tab bar. The tab's screen renders in between.
import { ChevronDown, Compass, Ellipsis, House, MapPin, Moon, Sun, UtensilsCrossed } from "lucide-react"
import { Suspense, ViewTransition, lazy } from "react"
import { NavLink, Outlet, useLocation } from "react-router"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { longDate } from "../lib/dates"
import { campus } from "../lib/hours"
import { setPrefs, usePrefs } from "../lib/prefs"
import { useTheme } from "../lib/theme"
import { useNow } from "../lib/useNow"
import { tabOf } from "../meta"
import { TABS, type TabKey } from "../routes"
import { tapTarget } from "./target"

const CampusMenu = lazy(() => import("./CampusMenu").then((m) => ({ default: m.CampusMenu })))

const TAB_ICONS: Record<TabKey, typeof House> = { today: House, menu: UtensilsCrossed, campus: Compass, more: Ellipsis }

const column = css({ maxWidth: "30rem", mx: "auto", px: "4" })

export const campusTrigger = `${css({
  display: "flex",
  alignItems: "center",
  gap: "1",
  minHeight: "36px",
  pl: "3",
  pr: "2",
  rounded: "full",
  bg: "surface",
  boxShadow: "card",
  textStyle: "label-md",
  fontWeight: "600",
  _dark: { bg: "surface-2" },
})} ${tapTarget}`

function CampusButton({ name }: { name: string }) {
  return (
    <>
      <MapPin size={15} aria-hidden />
      {name}
      <ChevronDown size={15} aria-hidden />
    </>
  )
}

const iconButton = css({
  display: "grid",
  placeItems: "center",
  minWidth: "44px",
  minHeight: "44px",
  rounded: "full",
  color: "muted",
  textStyle: "label-md",
  _hover: { bg: "surface-2" },
})

export function Shell() {
  const t = useStrings()
  const prefs = usePrefs()
  const theme = useTheme()
  const now = useNow()
  const { pathname } = useLocation()
  const name = campus(prefs.campus).name[prefs.lang]
  // the name holds the visible text, so voice control finds the button by it
  const campusName = `${t.campusLabel}: ${name}`

  return (
    <div className={css({ minHeight: "100dvh", pb: "calc(60px + 1rem + env(safe-area-inset-bottom))" })}>
      <header className={column}>
        <div className={css({ display: "flex", alignItems: "center", gap: "1", pt: "4", pb: "3", _largeText: { flexWrap: "wrap" } })}>
          <div className={css({ flex: "1", minWidth: "0", _largeText: { flexBasis: "100%" } })}>
            <p className={css({ textStyle: "wordmark" })}>boun.app</p>
            <p className={css({ textStyle: "label-sm", color: "muted" })}>{longDate(now.date, prefs.lang)}</p>
          </div>

          {/* Base UI's menu and its positioning code are a fifth of the main
              bundle, and nobody picks a campus in the first second: the same
              button shows until the menu's code has loaded. */}
          <Suspense
            fallback={
              <button type="button" aria-label={campusName} className={campusTrigger}>
                <CampusButton name={name} />
              </button>
            }
          >
            <CampusMenu label={campusName}>
              <CampusButton name={name} />
            </CampusMenu>
          </Suspense>

          <button
            type="button"
            className={iconButton}
            aria-label={`${t.langButton}, ${t.langLabel}`}
            onClick={() => setPrefs({ lang: prefs.lang === "tr" ? "en" : "tr" })}
          >
            <span className={css({ fontWeight: "700" })}>{t.langButton}</span>
          </button>
          <button
            type="button"
            className={iconButton}
            aria-label={t.themeLabel}
            onClick={() => setPrefs({ theme: theme === "dark" ? "light" : "dark" })}
          >
            {theme === "dark" ? <Sun size={19} aria-hidden /> : <Moon size={19} aria-hidden />}
          </button>
        </div>
      </header>

      {/* A tab's code arrives on first use (App.tsx); switching tabs is a
          transition, so the old tab stays until the new one can show. */}
      <Suspense fallback={null}>
        {/* Only between tabs (key), not when a tab's data arrives (update): React ignores every tap from
            the start of a view transition until the browser has its picture of the old page. */}
        <ViewTransition key={tabOf(pathname)} update="none">
          <main className={column}>
            <Outlet />
          </main>
        </ViewTransition>
      </Suspense>

      <nav
        aria-label={t.sections}
        className={css({
          position: "fixed",
          insetX: "0",
          bottom: "0",
          zIndex: "10",
          bg: "surface",
          borderTop: "1px solid token(colors.line)",
          pb: "env(safe-area-inset-bottom)",
        })}
      >
        <ul className={css({ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", maxWidth: "30rem", mx: "auto", px: "2", py: "2", _largeText: { gridTemplateColumns: "repeat(4, auto)", justifyContent: "space-between", px: "1" } })}>
          {TABS.map((tab) => {
            const Icon = TAB_ICONS[tab.key]
            return (
              <li key={tab.key}>
                {/* no "end": a link and a reload open /menu/, which "end" would not take for /menu; "/" matches only itself anyway */}
                <NavLink
                  to={`/${tab.path}`}
                  className={css({
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "0.5",
                    minHeight: "52px",
                    justifyContent: "center",
                    color: "muted",
                    textStyle: "caption",
                    fontWeight: "600",
                    "& > span:first-child": { display: "grid", placeItems: "center", width: "56px", height: "30px", rounded: "full" },
                    _currentPage: {
                      color: "accent",
                      "& > span:first-child": { bg: "accent-soft" },
                    },
                  })}
                >
                  <span>
                    <Icon size={20} aria-hidden />
                  </span>
                  {t.tabs[tab.key]}
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
