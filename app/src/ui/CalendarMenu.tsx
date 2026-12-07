// "Takvime ekle": a small menu of calendar apps, as the header's campus
// picker (CampusMenu.tsx). On Kampüs it subscribes to sinebu.ics; in the film
// sheet it adds one screening. Its popup sits above the sheet (z-index 40).
import { Menu } from "@base-ui/react/menu"
import { Check, Copy, Download } from "lucide-react"
import { type ReactNode, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"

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

export function CalendarMenu({ label, heading, choices, trigger, className }: { label: string; heading: string; choices: readonly CalendarChoice[]; trigger: ReactNode; className: string }) {
  const t = useStrings()
  const [copied, setCopied] = useState(false)
  return (
    <Menu.Root onOpenChange={(open) => open && setCopied(false)}>
      <Menu.Trigger aria-label={label} className={className}>
        {trigger}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end" collisionPadding={12} className={css({ zIndex: "50" })}>
          <Menu.Popup className={css({ minWidth: "236px", py: "1", bg: "surface", color: "fg", rounded: "md", boxShadow: "card", border: "1px solid token(colors.line)", outline: "none" })}>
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
