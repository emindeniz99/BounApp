// The bottom sheet the dish and film sheets share: slides up over a scrim,
// swipes down or Escape to close, and keeps the keyboard inside while open
// (Base UI's drawer). The body is the caller's, a Drawer.Content with a
// Drawer.Title.
import { Drawer } from "@base-ui/react/drawer"
import type { ReactNode } from "react"
import { css } from "../../styled-system/css"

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
              maxWidth: "480px",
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
