// Daha: favorite dishes and when each comes back, the settings in full,
// notifications, adding the app to the home screen, boun.app's other pages
// (the data status among them), and who makes it (the classic page's contact
// and thanks).
import { Radio } from "@base-ui/react/radio"
import { RadioGroup } from "@base-ui/react/radio-group"
import { Switch } from "@base-ui/react/switch"
import { Bell, BellOff, ChevronRight, Download, Heart, HeartOff, Share, X } from "lucide-react"
import { Suspense, lazy, use, useId, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { all, catalog, dishName, entryOf } from "../lib/api"
import { dayMonthYear, daysBetween, longDate } from "../lib/dates"
import { favoriteDishes, withoutDish } from "../lib/favorites"
import { films, usesTmdb } from "../lib/films"
import { CAMPUSES, campus as campusOf } from "../lib/hours"
import { install, platform, standalone, useCanInstall } from "../lib/install"
import { pickFromLocation, stopAutoCampus, useLocateStatus } from "../lib/locate"
import { togglePush, usePushState } from "../lib/onesignal"
import { type Prefs, setPrefs, usePrefs } from "../lib/prefs"
import { useNow } from "../lib/useNow"
import { Links } from "../ui/Links"
import { Hold, Load, Skeleton, hint } from "../ui/Load"
import { card } from "../ui/Meal"
import { PhotoCredits } from "../ui/PhotoCredits"
import { tapTarget } from "../ui/target"

// With its drawer, 30 kB that only a tap on a favorite needs (as in ui/Meal.tsx).
const DishSheet = lazy(() => import("../ui/DishSheet").then((m) => ({ default: m.DishSheet })))

const stack = css({ display: "flex", flexDirection: "column", gap: "6", pb: "6" })
const section = css({ display: "flex", flexDirection: "column", gap: "3" })
const h2 = css({ textStyle: "title-md" })
const row = css({ mx: "4", borderTop: "1px solid token(colors.line)", _first: { borderTop: "none" } })
const caption = css({ textStyle: "caption", color: "muted" })
const favoriteRow = css({ display: "flex", alignItems: "center", gap: "3", width: "100%", minHeight: "54px", py: "2", textAlign: "start" })
const PLAY = "https://play.google.com/store/apps/details?id=com.boun.app"
const switchRoot = `${css({
  position: "relative",
  flexShrink: "0",
  width: "51px",
  height: "31px",
  p: "2px",
  rounded: "full",
  bg: "faint",
  cursor: "pointer",
  transition: "background-color 150ms",
  _checked: { bg: "accent" },
})} ${tapTarget}`
const switchThumb = css({
  display: "block",
  width: "27px",
  height: "27px",
  rounded: "full",
  bg: "surface",
  transition: "transform 150ms",
  _checked: { transform: "translateX(20px)" },
})

export function More() {
  const t = useStrings()
  const { favorites } = usePrefs()
  return (
    <div className={stack}>
      <h1 className={css({ textStyle: "headline-md" })}>{t.tabs.more}</h1>

      <section className={section}>
        <h2 className={h2}>{t.favoritesTitle}</h2>
        {favorites.length === 0 ? (
          <p className={hint}>
            <Heart size={16} aria-hidden className={css({ flexShrink: "0", mt: "0.5" })} />
            {t.noFavorites}
          </p>
        ) : (
          <>
            <Load skeleton={<FavoritesSkeleton keys={favorites} />}>
              <Favorites keys={favorites} />
            </Load>
            <p className={caption}>{t.favoritesNote}</p>
          </>
        )}
      </section>

      <Settings />

      <Install />

      <section className={section}>
        <h2 className={h2}>{t.linksTitle}</h2>
        <Links
          items={[
            { href: "/2019/", title: t.links.page2019, detail: "boun.app/2019" },
            { href: "/status/", title: t.statusTitle, detail: `boun.app/status · ${t.statusDetail}`, from: { fromMore: true } },
            { href: "/api/", title: t.links.api, detail: `boun.app/api · ${t.links.apiDetail}` },
            { href: "https://t.me/BounApp", title: t.links.telegram, detail: "t.me/BounApp" },
            { href: "https://github.com/emindeniz99/BounApp", title: t.links.github, detail: `github.com/emindeniz99/BounApp · ${t.links.githubDetail}` },
          ]}
        />
      </section>

      <PhotoCredits />

      <Suspense fallback={<Hold />}>
        <TmdbCredit />
      </Suspense>

      <section className={section}>
        <h2 className={h2}>{t.aboutTitle}</h2>
        <p className={css({ textStyle: "body-md" })}>{t.unofficial}</p>
        <p className={css({ textStyle: "body-md" })}>{t.aboutText}</p>
        <Links
          items={[
            { href: "mailto:emin@boun.app", title: t.links.email, detail: "emin@boun.app" },
            { href: "https://www.linkedin.com/in/emindeniz99/", title: t.links.linkedin, detail: "linkedin.com/in/emindeniz99" },
          ]}
        />
        <div className={`${card} ${css({ p: "4", display: "flex", flexDirection: "column", gap: "2", textStyle: "body-md" })}`}>
          <h3 className={css({ textStyle: "label-md", fontWeight: "700" })}>{t.thanksTitle}</h3>
          <p>{t.thanksFeedback}</p>
          <p>{t.thanksSupport}</p>
          <p className={css({ textStyle: "label-md", color: "muted" })}>Emin Deniz</p>
        </div>
      </section>
    </div>
  )
}

/** TMDB's terms ask for this notice and their name wherever their data is
 * shown; it appears once films.json carries anything from TMDB. */
function TmdbCredit() {
  const t = useStrings()
  if (!usesTmdb(use(films()))) return null
  return (
    <section className={section}>
      <h2 className={h2}>{t.filmCreditsTitle}</h2>
      <p className={css({ textStyle: "body-md" })}>{t.tmdbCredit}</p>
      <p lang="en" className={caption}>
        This product uses the TMDB API but is not endorsed or certified by TMDB.
      </p>
      <Links items={[{ href: "https://www.themoviedb.org/", title: "TMDB", detail: "themoviedb.org" }]} />
    </section>
  )
}

/** Hidden once boun.app runs from the home screen. */
function Install() {
  const t = useStrings()
  const canInstall = useCanInstall()
  if (standalone()) return null
  const os = platform(navigator.userAgent, navigator.maxTouchPoints)

  return (
    <section className={section}>
      <h2 className={h2}>{t.installTitle}</h2>
      <div className={`${card} ${css({ p: "4", display: "flex", flexDirection: "column", gap: "3" })}`}>
        <p className={css({ textStyle: "body-md" })}>{t.installText}</p>
        {os === "ios" && (
          <p className={css({ display: "flex", alignItems: "flex-start", gap: "2", textStyle: "body-md", fontWeight: "600" })}>
            <Share size={18} aria-hidden className={css({ flexShrink: "0", mt: "0.5", color: "accent" })} />
            {t.installIos}
          </p>
        )}
        {canInstall && (
          <button
            type="button"
            onClick={() => void install()}
            className={css({ display: "flex", alignItems: "center", gap: "2", alignSelf: "flex-start", minHeight: "44px", px: "5", rounded: "full", bg: "accent", color: "on-accent", textStyle: "label-md", fontWeight: "700" })}
          >
            <Download size={17} aria-hidden />
            {t.installButton}
          </button>
        )}
      </div>
      {os !== "ios" && <Links items={[{ href: PLAY, title: t.links.play, detail: "Google Play · com.boun.app" }]} />}
    </section>
  )
}

/** The list's rows, unseen, so the skeleton is as tall as the list at any width and text size. */
function FavoritesSkeleton({ keys }: { keys: string[] }) {
  const t = useStrings()
  return (
    <ul className={css({ bg: "surface-2", rounded: "xl", animation: "pulse 1.4s ease-in-out infinite", "& > *": { visibility: "hidden" } })}>
      {keys.map((key) => (
        <li key={key} className={row}>
          <span className={favoriteRow}>
            <span className={css({ width: "38px", height: "38px", flexShrink: "0" })} />
            <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" })}>
              <span className={css({ textStyle: "body-md", fontWeight: "600" })}>{key}</span>
              <span className={css({ textStyle: "label-sm" })}>{t.never}</span>
            </span>
            <ChevronRight size={18} aria-hidden className={css({ flexShrink: "0" })} />
          </span>
        </li>
      ))}
    </ul>
  )
}

function Favorites({ keys }: { keys: string[] }) {
  const t = useStrings()
  const { lang } = usePrefs()
  const { date: today } = useNow()
  const data = use(all())
  const [openId, setOpenId] = useState<string | null>(null)
  if (!data) return <p className={hint}>{t.offline}</p>

  return (
    <>
      <ul className={card}>
        {favoriteDishes(data, keys, today).map((f) => {
          if (!f.id) {
            return (
              <li key={f.key} className={row}>
                <div className={css({ display: "flex", alignItems: "center", gap: "3", minHeight: "54px", py: "2" })}>
                  <span className={css({ display: "grid", placeItems: "center", width: "38px", height: "38px", flexShrink: "0", rounded: "md", bg: "surface-2", color: "muted" })}>
                    <HeartOff size={18} aria-hidden />
                  </span>
                  <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" })}>
                    <span className={css({ textStyle: "body-md", fontWeight: "600" })}>{f.key}</span>
                    <span className={css({ textStyle: "label-sm", color: "muted" })}>{t.notFound}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={t.removeFavorite(f.key)}
                    onClick={() => setPrefs({ favorites: withoutDish(keys, f.key) })}
                    className={css({ display: "grid", placeItems: "center", width: "44px", height: "44px", flexShrink: "0", rounded: "full", color: "muted", _hover: { bg: "surface-2" } })}
                  >
                    <X size={18} aria-hidden />
                  </button>
                </div>
              </li>
            )
          }
          const detail = f.today ? t.servedToday : f.next ? t.nextOn(longDate(f.next, lang), daysBetween(today, f.next)) : f.last ? t.lastOn(dayMonthYear(f.last, lang)) : t.never
          return (
            <li key={f.key} className={row}>
              <button type="button" onClick={() => setOpenId(f.id!)} className={favoriteRow}>
                <span className={css({ display: "grid", placeItems: "center", width: "38px", height: "38px", flexShrink: "0", rounded: "md", bg: "accent-soft", color: "accent" })}>
                  <Heart size={18} aria-hidden fill="currentColor" />
                </span>
                <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" })}>
                  <span className={css({ textStyle: "body-md", fontWeight: "600" })}>{dishName(data.dishes[f.id] ?? { name: f.key }, lang)}</span>
                  <span className={css({ textStyle: "label-sm", color: f.today ? "accent" : "muted" })}>{detail}</span>
                </span>
                <ChevronRight size={18} aria-hidden className={css({ color: "faint", flexShrink: "0" })} />
              </button>
            </li>
          )
        })}
      </ul>
      <Load skeleton={null}>
        <Sheet id={openId} onClose={() => setOpenId(null)} />
      </Load>
    </>
  )
}

function Sheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const cat = use(catalog()) ?? { dishes: {} }
  const entry = id ? entryOf(cat, id) : undefined
  return <DishSheet dish={entry ?? null} history={entry} id={id ?? undefined} onClose={onClose} />
}

function Settings() {
  const t = useStrings()
  const prefs = usePrefs()
  return (
    <section className={section}>
      <h2 className={h2}>{t.settingsTitle}</h2>
      <div className={`${card} ${css({ p: "4", display: "flex", flexDirection: "column", gap: "5" })}`}>
        <div className={css({ display: "flex", flexDirection: "column", gap: "4" })}>
          {/* a campus picked by hand is never overridden by the location */}
          <Choice label={t.campusLabel} value={prefs.campus} options={CAMPUSES.map((c) => ({ value: c.id, label: c.name[prefs.lang] }))} onChange={(campus) => setPrefs({ campus, autoCampus: false })} />
          <AutoCampus />
        </div>
        <Choice
          label={t.language}
          value={prefs.lang}
          options={[
            { value: "tr", label: "Türkçe" },
            { value: "en", label: "English" },
          ]}
          onChange={(lang) => setPrefs({ lang: lang as Prefs["lang"] })}
        />
        <Choice
          label={t.theme}
          value={prefs.theme ?? "system"}
          options={(["system", "light", "dark"] as const).map((v) => ({ value: v, label: t.themes[v] }))}
          onChange={(v) => setPrefs({ theme: v === "system" ? null : (v as "light" | "dark") })}
        />
        <EatVegan />
      </div>
      <Notifications />
    </section>
  )
}

/** "Vegan yiyorum": every meal list leads with the vegan dish (lib/meal.ts). */
function EatVegan() {
  const t = useStrings()
  const { vegan } = usePrefs()
  const id = useId()
  return (
    <div className={css({ display: "flex", alignItems: "center", gap: "3" })}>
      <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "0.5" })}>
        <span id={id} className={css({ textStyle: "label-md", fontWeight: "700" })}>
          {t.eatVegan}
        </span>
        <span className={caption}>{t.eatVeganHelp}</span>
      </span>
      <Switch.Root aria-labelledby={id} checked={vegan} onCheckedChange={(checked) => setPrefs({ vegan: checked })} className={switchRoot}>
        <Switch.Thumb className={switchThumb} />
      </Switch.Root>
    </div>
  )
}

/** The "pick campus from my location" switch (lib/locate.ts) and what it found. */
function AutoCampus() {
  const t = useStrings()
  const prefs = usePrefs()
  const status = useLocateStatus()
  const id = useId()
  const a = t.autoCampus
  const on = prefs.autoCampus
  const line: Record<typeof status.kind, string | null> = {
    idle: null,
    locating: a.locating,
    found: status.kind === "found" ? a.found(campusOf(status.campus).name[prefs.lang]) : null,
    away: a.away,
    denied: a.denied,
    unsupported: a.unsupported,
    tap: a.tap,
    failed: a.failed,
  }
  const text = on ? line[status.kind] : null
  const retry = on && (status.kind === "tap" || status.kind === "failed" || status.kind === "denied")

  return (
    <div className={css({ display: "flex", flexDirection: "column", gap: "2" })}>
      <div className={css({ display: "flex", alignItems: "center", gap: "3" })}>
        <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "0.5" })}>
          <span id={id} className={css({ textStyle: "label-md", fontWeight: "700" })}>
            {a.title}
          </span>
          <span className={caption}>{a.help}</span>
        </span>
        <Switch.Root
          aria-labelledby={id}
          checked={on}
          onCheckedChange={(checked) => (checked ? void pickFromLocation() : stopAutoCampus())}
          className={switchRoot}
        >
          <Switch.Thumb className={switchThumb} />
        </Switch.Root>
      </div>
      {/* a live region, so a screen reader hears what the phone found */}
      <div role="status" className={css({ display: "flex", alignItems: "center", gap: "3", _empty: { display: "none" } })}>
        {text && (
          <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "0.5" })}>
            <span className={css({ textStyle: "label-sm", fontWeight: "600", color: status.kind === "found" ? "accent" : "fg" })}>{text}</span>
            {status.kind === "denied" && <span className={caption}>{platform(navigator.userAgent, navigator.maxTouchPoints) === "ios" ? a.deniedIos : a.deniedOther}</span>}
          </span>
        )}
        {retry && (
          <button
            type="button"
            onClick={() => void pickFromLocation()}
            className={css({ flexShrink: "0", minHeight: "44px", px: "4", rounded: "full", bg: "surface-2", color: "fg", textStyle: "label-md", fontWeight: "700" })}
          >
            {a.locateNow}
          </button>
        )}
      </div>
    </div>
  )
}

/** OneSignal push, as the classic page's subscribe link offered it. Only on boun.app. */
function Notifications() {
  const t = useStrings()
  const state = usePushState()
  const [busy, setBusy] = useState(false)
  if (!state) return null
  // iOS has web push only for a site added to the home screen
  const ios = state === "unsupported" && platform(navigator.userAgent, navigator.maxTouchPoints) === "ios" && !standalone()
  const action = state === "off" ? t.push.turnOn : state === "on" ? t.push.turnOff : null
  const toggle = () => {
    setBusy(true)
    togglePush()
      .catch((err: unknown) => console.warn("notifications not changed:", err))
      .finally(() => setBusy(false))
  }

  return (
    <div className={`${card} ${css({ display: "flex", alignItems: "center", gap: "3", minHeight: "54px", px: "4", py: "2" })}`}>
      <span className={css({ display: "grid", placeItems: "center", width: "38px", height: "38px", flexShrink: "0", rounded: "md", bg: "accent-soft", color: "accent" })}>
        {state === "on" ? <Bell size={18} aria-hidden /> : <BellOff size={18} aria-hidden />}
      </span>
      <span className={css({ flex: "1", minWidth: "0", display: "flex", flexDirection: "column" })}>
        <span className={css({ textStyle: "body-md", fontWeight: "600" })}>{t.push.title}</span>
        <span className={css({ textStyle: "label-sm", color: "muted" })}>{ios ? t.push.ios : t.push[state]}</span>
      </span>
      {action && (
        <button
          type="button"
          disabled={busy}
          onClick={toggle}
          className={css({
            flexShrink: "0",
            minHeight: "44px",
            px: "4",
            rounded: "full",
            textStyle: "label-md",
            fontWeight: "700",
            ...(state === "off" ? { bg: "accent", color: "on-accent" } : { bg: "surface-2", color: "fg" }),
            _disabled: { cursor: "progress" },
          })}
        >
          {action}
        </button>
      )}
    </div>
  )
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }) {
  const id = useId()
  return (
    <div className={css({ display: "flex", flexDirection: "column", gap: "2" })}>
      <span id={id} className={css({ textStyle: "label-md", fontWeight: "700" })}>
        {label}
      </span>
      <RadioGroup aria-labelledby={id} value={value} onValueChange={(v) => onChange(v as string)} className={css({ display: "flex", flexWrap: "wrap", gap: "2" })}>
        {options.map((o) => (
          <label
            key={o.value}
            className={`${css({
              display: "flex",
              alignItems: "center",
              gap: "2",
              minHeight: "40px",
              pl: "3",
              pr: "4",
              rounded: "full",
              bg: "surface-2",
              color: "fg",
              textStyle: "label-md",
              fontWeight: "500",
              cursor: "pointer",
              "&:has([data-checked])": { bg: "accent", color: "on-accent", fontWeight: "700" },
            })} ${tapTarget}`}
          >
            <Radio.Root
              value={o.value}
              className={css({ display: "grid", placeItems: "center", width: "18px", height: "18px", rounded: "full", border: "2px solid currentColor", flexShrink: "0" })}
            >
              <Radio.Indicator className={css({ width: "8px", height: "8px", rounded: "full", bg: "currentColor" })} />
            </Radio.Root>
            {o.label}
          </label>
        ))}
      </RadioGroup>
    </div>
  )
}
