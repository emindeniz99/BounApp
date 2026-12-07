// Sentry (script errors) and Hotjar (its survey is hidden: index.css), with the classic page's
// IDs, so the app reports to the same projects as that page did.
// Both load after the page has, from their own hosts: the service worker
// leaves other hosts to the browser, so offline they simply fail to load.

const SENTRY = {
  src: "https://browser.sentry-cdn.com/5.14.1/bundle.min.js",
  integrity: "sha384-uNLty2kYRXkczv6MLytto1fP/VzNBKjYpUNIpNa3yvW0CYZrzJE4TyvUBDHtbMmq",
  dsn: "https://d532276965f449f3aa7d1f84fd1ded9e@sentry.io/5002022",
}
const HOTJAR = { hjid: 1230497, hjsv: 6 }

type Hotjar = ((...args: unknown[]) => void) & { q?: unknown[][] }

declare global {
  interface Window {
    Sentry?: { init(options: { dsn: string }): void }
    hj?: Hotjar
    _hjSettings?: typeof HOTJAR
  }
}

function script(src: string, attrs: Partial<HTMLScriptElement> = {}): HTMLScriptElement {
  const el = Object.assign(document.createElement("script"), { src, async: true }, attrs)
  document.head.append(el)
  return el
}

export function loadTrackers() {
  script(SENTRY.src, { integrity: SENTRY.integrity, crossOrigin: "anonymous" }).onload = () => window.Sentry?.init({ dsn: SENTRY.dsn })

  // Hotjar's own snippet: a queue for calls made before its script arrives.
  const hj: Hotjar = (...args) => void (hj.q ??= []).push(args)
  window.hj ??= hj
  window._hjSettings = HOTJAR
  script(`https://static.hotjar.com/c/hotjar-${HOTJAR.hjid}.js?sv=${HOTJAR.hjsv}`)
}
