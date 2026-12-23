// "Takvime ekle": a small menu of calendar apps, as the header's campus
// picker (CampusMenu.tsx), in two forms used by every calendar on Kampüs
// (academic dates, SineBU, events): SubscribeMenu subscribes to a feed,
// AddEventMenu adds one item still to come. Its popup (CalendarPopup.tsx) sits
// above the sheet (z-index 40).
import { CalendarPlus } from "lucide-react"
import { type ReactNode, Suspense, lazy } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type CalendarEvent, type Feed, download, eventIcs, feedLinks, googleEventUrl } from "../lib/calendar"

export type CalendarChoice =
  | { key: string; label: string; href: string; download?: string }
  | { key: string; label: string; onSelect: () => void; icon?: "download" }
  | { key: string; label: string; copy: string }

export type CalendarMenuProps = { label: string; heading: string; choices: readonly CalendarChoice[]; trigger: ReactNode; className: string }

// Base UI's menu is 40 kB with its positioning code, and Kampüs has a menu on nearly every row: the same
// buttons show until the code is here, as the header's campus menu does (Shell.tsx).
const CalendarPopup = lazy(() => import("./CalendarPopup").then((m) => ({ default: m.CalendarPopup })))

function CalendarMenu(props: CalendarMenuProps) {
  return (
    <Suspense
      fallback={
        <button type="button" aria-label={props.label} className={props.className}>
          {props.trigger}
        </button>
      }
    >
      <CalendarPopup {...props} />
    </Suspense>
  )
}

const subscribeTrigger = css({ display: "flex", alignItems: "center", gap: "1.5", minHeight: "44px", textStyle: "label-md", fontWeight: "600", color: "accent", whiteSpace: "nowrap" })

/** A section heading's "Takvime ekle": subscribe to the feed in the calendar app of one's choice. */
export function SubscribeMenu({ feed, label, heading }: { feed: Feed; label: string; heading: string }) {
  const t = useStrings()
  const links = feedLinks(location.host, feed)
  return (
    <CalendarMenu
      label={label}
      heading={heading}
      className={subscribeTrigger}
      trigger={
        <>
          <CalendarPlus size={17} aria-hidden />
          {t.addToCalendar}
        </>
      }
      choices={[
        { key: "google", label: t.calGoogle, href: links.google },
        { key: "apple", label: t.calApple, href: links.webcal },
        { key: "outlook", label: t.calOutlook, href: links.outlook },
        { key: "download", label: t.calDownload, href: links.https, download: feed.file },
        { key: "copy", label: t.calCopy, copy: links.https },
      ]}
    />
  )
}

/** As a meal row's "+": a 44px button around a 30px round tile. */
const addTrigger = css({
  display: "grid",
  placeItems: "center",
  width: "44px",
  height: "44px",
  flexShrink: "0",
  rounded: "full",
  color: "accent",
  "& > span": { display: "grid", placeItems: "center", width: "30px", height: "30px", rounded: "full", bg: "surface-2" },
})

/** One item still to come: Google Calendar, or an .ics file made here (offline too). Its trigger is a
 * round calendar-plus button unless one is given (the film sheet shows the screening's time). */
export function AddEventMenu({ event, label, heading, trigger, className }: { event: CalendarEvent; label: string; heading: string; trigger?: ReactNode; className?: string }) {
  const t = useStrings()
  return (
    <CalendarMenu
      label={label}
      heading={heading}
      choices={[
        { key: "google", label: t.calGoogle, href: googleEventUrl(event) },
        { key: "ics", label: t.calFile, icon: "download", onSelect: () => download(eventIcs(event, new Date()), event.file) },
      ]}
      trigger={
        trigger ?? (
          <span>
            <CalendarPlus size={16} aria-hidden />
          </span>
        )
      }
      className={className ?? addTrigger}
    />
  )
}
