// "Takvime ekle": a small menu of calendar apps, as the header's campus
// picker (CampusMenu.tsx), in two forms used by every calendar on Kampüs
// (academic dates, SineBU, events): SubscribeMenu subscribes to a feed,
// AddEventMenu adds one item still to come. Its popup sits above the sheet
// (z-index 40).
import { Menu } from "@base-ui/react/menu"
import { CalendarPlus, Check, Copy, Download } from "lucide-react"
import { type ReactNode, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { type CalendarEvent, type Feed, download, eventIcs, feedLinks, googleEventUrl } from "../lib/calendar"

export type CalendarChoice =
  | { key: string; label: string; href: string; download?: string }
  | { key: string; label: string; onSelect: () => void; icon?: "download" }
  | { key: string; label: string; copy: string }

const item = css({
  display: "flex",
  alignItems: "center",
  gap: "2",
  minHeight: "44px",
  px: "3",
  textStyle: "body-md",
  color: "fg",
  cursor: "pointer",
  outline: "none",
  _highlighted: { bg: "surface-2" },
})

function CalendarMenu({ label, heading, choices, trigger, className }: { label: string; heading: string; choices: readonly CalendarChoice[]; trigger: ReactNode; className: string }) {
  const t = useStrings()
  const [copied, setCopied] = useState(false)
  return (
    <Menu.Root onOpenChange={(open) => open && setCopied(false)}>
      <Menu.Trigger aria-label={label} className={className}>
        {trigger}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end" collisionPadding={12} className={css({ zIndex: "50" })}>
          <Menu.Popup className={css({ minWidth: "236px", _largeText: { maxWidth: "calc(100vw - 24px)", maxHeight: "var(--available-height)", overflowY: "auto" }, py: "1", bg: "surface", color: "fg", rounded: "md", boxShadow: "card", border: "1px solid token(colors.line)", outline: "none" })}>
            <Menu.Group>
              <Menu.GroupLabel className={css({ px: "3", pt: "2", pb: "1", textStyle: "caption", color: "muted" })}>{heading}</Menu.GroupLabel>
              {choices.map((c) =>
                "href" in c ? (
                  <Menu.LinkItem
                    key={c.key}
                    href={c.href}
                    // a web page opens in a new tab; webcal: and a download stay
                    target={c.href.startsWith("https:") && !c.download ? "_blank" : undefined}
                    rel="noreferrer"
                    download={c.download}
                    closeOnClick
                    className={item}
                  >
                    {c.download && <Download size={16} aria-hidden className={css({ color: "muted" })} />}
                    {c.label}
                  </Menu.LinkItem>
                ) : "copy" in c ? (
                  <Menu.Item
                    key={c.key}
                    closeOnClick={false}
                    onClick={() => void navigator.clipboard?.writeText(c.copy).then(() => setCopied(true), () => undefined)}
                    className={item}
                  >
                    {copied ? <Check size={16} aria-hidden className={css({ color: "accent" })} /> : <Copy size={16} aria-hidden className={css({ color: "muted" })} />}
                    <span aria-live="polite">{copied ? t.calCopied : c.label}</span>
                  </Menu.Item>
                ) : (
                  <Menu.Item key={c.key} onClick={c.onSelect} className={item}>
                    {c.icon === "download" && <Download size={16} aria-hidden className={css({ color: "muted" })} />}
                    {c.label}
                  </Menu.Item>
                ),
              )}
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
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
