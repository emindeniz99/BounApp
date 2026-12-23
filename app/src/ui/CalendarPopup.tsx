// The calendar menus' popup (CalendarMenu.tsx), with Base UI's menu: its own file, so that Kampüs shows
// before this code is here.
import { Menu } from "@base-ui/react/menu"
import { Check, Copy, Download } from "lucide-react"
import { useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import type { CalendarMenuProps } from "./CalendarMenu"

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

export function CalendarPopup({ label, heading, choices, trigger, className }: CalendarMenuProps) {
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
