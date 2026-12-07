// The frame every tab shares: the header (wordmark, date, campus, language,
// theme) and the bottom tab bar. The tab's screen renders in between.
import { Menu } from "@base-ui/react/menu"
import { Check, ChevronDown, Compass, Ellipsis, House, MapPin, Moon, Sun, UtensilsCrossed } from "lucide-react"
import { ViewTransition } from "react"
import { NavLink, Outlet } from "react-router"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { longDate } from "../lib/dates"
import { CAMPUSES, campus } from "../lib/hours"
import { setPrefs, usePrefs } from "../lib/prefs"
import { useTheme } from "../lib/theme"
import { useNow } from "../lib/useNow"
import { TABS, type TabKey } from "../routes"

const TAB_ICONS: Record<TabKey, typeof House> = { today: House, menu: UtensilsCrossed, campus: Compass, more: Ellipsis }

const column = css({ maxWidth: "480px", mx: "auto", px: "4" })

const iconButton = css({
  display: "grid",
  placeItems: "center",
  minWidth: "44px",
  height: "44px",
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

  return (
    <div className={css({ minHeight: "100dvh", pb: "calc(76px + env(safe-area-inset-bottom))" })}>
      <header className={column}>
        <div className={css({ display: "flex", alignItems: "center", gap: "1", pt: "4", pb: "3" })}>
          <div className={css({ flex: "1", minWidth: "0" })}>
            <p className={css({ textStyle: "wordmark", display: "flex", alignItems: "center", gap: "1.5" })}>
              boun.app
              <span className={css({ textStyle: "badge", bg: "accent-soft", color: "accent", rounded: "sm", px: "1.5", py: "0.5" })}>beta</span>
            </p>
            <p className={css({ textStyle: "label-sm", color: "muted" })}>{longDate(now.date, prefs.lang)}</p>
          </div>

          <Menu.Root>
            <Menu.Trigger
              aria-label={t.campusLabel}
              className={css({
                display: "flex",
                alignItems: "center",
                gap: "1",
                height: "36px",
                pl: "3",
                pr: "2",
                rounded: "full",
                bg: "surface",
                boxShadow: "card",
                textStyle: "label-md",
                fontWeight: "600",
                _dark: { bg: "surface-2" },
              })}
            >
              <MapPin size={15} aria-hidden />
              {campus(prefs.campus).name[prefs.lang]}
              <ChevronDown size={15} aria-hidden />
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner sideOffset={8} align="end" className={css({ zIndex: "20" })}>
                <Menu.Popup
                  className={css({
                    minWidth: "200px",
                    py: "1",
                    bg: "surface",
                    color: "fg",
                    rounded: "md",
                    boxShadow: "card",
                    border: "1px solid token(colors.line)",
                    outline: "none",
                  })}
                >
                  <Menu.RadioGroup value={prefs.campus} onValueChange={(campus: string) => setPrefs({ campus })}>
                    {CAMPUSES.map((c) => (
                      <Menu.RadioItem
                        key={c.id}
                        value={c.id}
                        closeOnClick
                        className={css({
                          display: "grid",
                          gridTemplateColumns: "20px 1fr",
                          alignItems: "center",
                          gap: "2",
                          minHeight: "44px",
                          px: "3",
                          textStyle: "body-md",
                          cursor: "pointer",
                          outline: "none",
                          _highlighted: { bg: "surface-2" },
                        })}
                      >
                        <Menu.RadioItemIndicator className={css({ color: "accent", gridColumn: "1" })}>
                          <Check size={16} aria-hidden />
                        </Menu.RadioItemIndicator>
                        <span className={css({ gridColumn: "2" })}>{c.name[prefs.lang]}</span>
                      </Menu.RadioItem>
                    ))}
                  </Menu.RadioGroup>
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>

          <button
            type="button"
            className={iconButton}
            aria-label={t.langLabel}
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

      <ViewTransition>
        <main className={column}>
          <Outlet />
        </main>
      </ViewTransition>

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
        <ul className={css({ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", maxWidth: "480px", mx: "auto", px: "2", py: "2" })}>
          {TABS.map((tab) => {
            const Icon = TAB_ICONS[tab.key]
            return (
              <li key={tab.key}>
                <NavLink
                  to={`/${tab.path}`}
                  end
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
