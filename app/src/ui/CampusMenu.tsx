// The header's campus picker. Shell.tsx loads it after the first paint and
// shows the same button (campusTrigger) until it is here.
import { Menu } from "@base-ui/react/menu"
import { Check } from "lucide-react"
import type { ReactNode } from "react"
import { css } from "../../styled-system/css"
import { CAMPUSES } from "../lib/hours"
import { setPrefs, usePrefs } from "../lib/prefs"
import { campusTrigger } from "./Shell"

export function CampusMenu({ label, children }: { label: string; children: ReactNode }) {
  const prefs = usePrefs()
  return (
    <Menu.Root>
      <Menu.Trigger aria-label={label} className={campusTrigger}>
        {children}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={8} align="end" className={css({ zIndex: "20" })}>
          <Menu.Popup
            className={css({
              minWidth: "200px",
              _largeText: { maxHeight: "var(--available-height)", overflowY: "auto" },
              py: "1",
              bg: "surface",
              color: "fg",
              rounded: "md",
              boxShadow: "card",
              border: "1px solid token(colors.line)",
              outline: "none",
            })}
          >
            {/* a campus picked by hand turns off picking it from the location,
                even when it is the one already shown */}
            <Menu.RadioGroup value={prefs.campus} onValueChange={(campus: string) => setPrefs({ campus, autoCampus: false })}>
              {CAMPUSES.map((c) => (
                <Menu.RadioItem
                  key={c.id}
                  value={c.id}
                  closeOnClick
                  onClick={() => prefs.autoCampus && setPrefs({ autoCampus: false })}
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
  )
}
