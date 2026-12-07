// A closed section behind a button: past academic dates, earlier screenings.
import { Collapsible } from "@base-ui/react/collapsible"
import { ChevronDown } from "lucide-react"
import type { ReactNode } from "react"
import { css } from "../../styled-system/css"

export function Fold({ label, children, defaultOpen = false }: { label: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <Collapsible.Root defaultOpen={defaultOpen} className={css({ display: "flex", flexDirection: "column", gap: "3" })}>
      <Collapsible.Trigger
        className={css({
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: "44px",
          px: "4",
          rounded: "full",
          bg: "surface-2",
          textStyle: "label-md",
          fontWeight: "600",
          color: "fg",
          "& > svg": { color: "muted", transition: "transform 200ms" },
          "&[data-panel-open] > svg": { transform: "rotate(180deg)" },
        })}
      >
        {label}
        <ChevronDown size={18} aria-hidden />
      </Collapsible.Trigger>
      <Collapsible.Panel>{children}</Collapsible.Panel>
    </Collapsible.Root>
  )
}
