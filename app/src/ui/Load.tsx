// What a screen shows while its file is on the way (a skeleton) and when it
// cannot arrive (offline, or the server failed): a quiet note and a retry,
// which also runs by itself when the phone comes back online or the tab is
// shown again.
import { WifiOff } from "lucide-react"
import { Component, type ReactNode, Suspense, useEffect, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { forgetFailed } from "../lib/api"
import { tapTarget } from "./target"

export const hint = css({ display: "flex", gap: "2", alignItems: "flex-start", bg: "surface-2", color: "muted", rounded: "md", p: "3", textStyle: "label-sm" })

class Catch extends Component<{ fallback: (retry: () => void) => ReactNode; onRetry: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  retry = () => {
    forgetFailed()
    this.setState({ failed: false })
    this.props.onRetry()
  }
  render() {
    return this.state.failed ? this.props.fallback(this.retry) : this.props.children
  }
}

function Failed({ retry }: { retry: () => void }) {
  const t = useStrings()
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === "visible") retry()
    }
    addEventListener("online", retry)
    document.addEventListener("visibilitychange", onShow)
    return () => {
      removeEventListener("online", retry)
      document.removeEventListener("visibilitychange", onShow)
    }
  }, [retry])
  return (
    <div className={hint} role="status">
      <WifiOff size={16} aria-hidden className={css({ flexShrink: "0", mt: "0.5" })} />
      <span className={css({ flex: "1" })}>{t.offline}</span>
      <button type="button" onClick={retry} className={`${css({ color: "accent", fontWeight: "700" })} ${tapTarget}`}>
        {t.retry}
      </button>
    </div>
  )
}

export function Skeleton({ height }: { height: string }) {
  return <div aria-hidden className={css({ bg: "surface-2", rounded: "xl", animation: "pulse 1.4s ease-in-out infinite" })} style={{ height }} />
}

/** A part whose file is later than this no longer holds back the ones after it: a network that hangs must not hide them. */
const PATIENCE = 2_500

/** While this is in place, nothing after it shows (index.css). How tall a part gets is known only from its file, and
 * one that arrived pushed everything under it away from the finger. The parts after it still ask for their files. */
export function Hold() {
  const [late, setLate] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setLate(true), PATIENCE)
    return () => clearTimeout(id)
  }, [])
  return late ? null : <div data-hold hidden />
}

/** Suspense and an error boundary around a part of a screen that reads a file.
 * hold: what comes after the part waits for it (Hold). Not for one that opens
 * later, by a tap: the page under it would go and come back. Nor for a retry. */
export function Load({ children, skeleton, hold = false }: { children: ReactNode; skeleton: ReactNode; hold?: boolean }) {
  const t = useStrings()
  const [attempt, setAttempt] = useState(0)
  return (
    <Catch key={attempt} onRetry={() => setAttempt((n) => n + 1)} fallback={(retry) => <Failed retry={retry} />}>
      <Suspense
        fallback={
          <>
            {skeleton !== null && <div aria-busy="true" aria-label={t.loading}>{skeleton}</div>}
            {hold && attempt === 0 && <Hold />}
          </>
        }
      >
        {children}
      </Suspense>
    </Catch>
  )
}
