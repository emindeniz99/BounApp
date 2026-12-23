// The bottom sheet the dish and film sheets share: slides up over a scrim,
// swipes down or Escape to close, and keeps the keyboard inside while open
// (Base UI's drawer). The body is the caller's, a Drawer.Content with a
// Drawer.Title.
import { Drawer } from "@base-ui/react/drawer"
import { X } from "lucide-react"
import type { ReactNode } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"

/** The place of SheetClose in the header row after it. */
export const closeSpace = css({ width: "44px", height: "44px", flexShrink: "0", ml: "auto" })

/** The close button at the end of a header row, which stays at the sheet's top once that row has scrolled
 * away. It goes right before the row, a child of the Drawer.Content (a column with gap 4) so that it can
 * stick all the way down, and takes no height of its own; the row keeps closeSpace free for it. The ring is
 * the sheet's own colour: it shows only over a tile or a chip, which have the button's. */
export function SheetClose() {
  const t = useStrings()
  return (
    <Drawer.Close
      aria-label={t.close}
      className={css({ position: "sticky", top: "3", zIndex: "1", alignSelf: "flex-end", mb: "calc(-44px - token(spacing.4))", display: "grid", placeItems: "center", width: "44px", height: "44px", flexShrink: "0", rounded: "full", bg: "surface-2", color: "muted", boxShadow: "0 0 0 4px token(colors.surface)" })}
    >
      <X size={18} aria-hidden />
    </Drawer.Close>
  )
}

export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Drawer.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Drawer.Portal>
        <Drawer.Backdrop
          className={css({
            position: "fixed",
            inset: "0",
            zIndex: "30",
            bg: "scrim",
            opacity: "calc(1 - var(--drawer-swipe-progress, 0))",
            transition: "opacity 450ms cubic-bezier(0.32, 0.72, 0, 1)",
            "&[data-starting-style], &[data-ending-style]": { opacity: "0" },
          })}
        />
        <Drawer.Viewport className={css({ position: "fixed", inset: "0", zIndex: "40", display: "flex", alignItems: "flex-end", justifyContent: "center", pointerEvents: "none" })}>
          <Drawer.Popup
            className={css({
              "--bleed": "3rem",
              pointerEvents: "auto",
              width: "100%",
              maxWidth: "30rem",
              maxHeight: "calc(85dvh + var(--bleed))",
              mb: "calc(-1 * var(--bleed))",
              pb: "calc(24px + env(safe-area-inset-bottom) + var(--bleed))",
              bg: "surface",
              color: "fg",
              roundedTop: "sheet",
              overflowY: "auto",
              overscrollBehavior: "contain",
              outline: "none",
              transform: "translateY(var(--drawer-swipe-movement-y, 0))",
              transition: "transform 450ms cubic-bezier(0.32, 0.72, 0, 1)",
              "&[data-swiping]": { transitionDuration: "0ms" },
              "&[data-starting-style], &[data-ending-style]": { transform: "translateY(calc(100% - var(--bleed) + 2px))" },
            })}
          >
            {children}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
