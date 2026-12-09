// Each tab's title and description, in both languages. The build writes the
// Turkish ones into the tab's page with its canonical URL and Open Graph tags
// (headFor, from vite.config.ts), so a link to boun.app/menu/ previews as the
// menu; the app sets the title and description again when the tab or the
// language changes (App.tsx).
import { TABS, type TabKey } from "./routes"

export const SITE = "https://boun.app"
/** 1200x630, public/og.png */
export const OG_IMAGE = `${SITE}/og.png`

type Meta = { title: string; description: string }

export const META: Record<TabKey, Record<"tr" | "en", Meta>> = {
  today: {
    tr: {
      title: "boun.app · Boğaziçi yemekhane menüsü",
      description: "Boğaziçi yemekhanesinde şimdi ne var: bugünün menüsü, sıradaki mekik, hava, akademik takvim ve SineBU.",
    },
    en: {
      title: "boun.app · Boğaziçi cafeteria menu",
      description: "What the Boğaziçi cafeteria serves now: today's menu, the next shuttle, the weather, the academic calendar and SineBU.",
    },
  },
  menu: {
    tr: {
      title: "Menü · boun.app",
      description: "Boğaziçi yemekhanesinin her günkü menüsü: kahvaltı, öğle ve akşam, vegan ve paket menü, kaloriler ve 2019'dan beri her yemek.",
    },
    en: {
      title: "Menu · boun.app",
      description: "The Boğaziçi cafeteria's menu for any day: breakfast, lunch and dinner, vegan and take-away menus, calories, and every dish since 2019.",
    },
  },
  campus: {
    tr: {
      title: "Kampüs · boun.app",
      description: "Boğaziçi akademik takvimi, SineBU programı, etkinlikler, yemekhane saatleri ve ücretleri, mekik seferleri ve kampüs bağlantıları.",
    },
    en: {
      title: "Campus · boun.app",
      description: "Boğaziçi's academic calendar, the SineBU programme, events, cafeteria hours and prices, shuttles and campus links.",
    },
  },
  more: {
    tr: {
      title: "Daha · boun.app",
      description: "Favori yemekler, ayarlar, bildirimler, boun.app'i telefona ekleme ve verinin ne kadar güncel olduğu.",
    },
    en: {
      title: "More · boun.app",
      description: "Favourite dishes, settings, notifications, adding boun.app to your phone, and how fresh the data is.",
    },
  },
}

/** The tab a path shows; an unknown path shows Bugün (App.tsx's "*" route). */
export function tabOf(pathname: string): TabKey {
  const first = pathname.split("/").find(Boolean) ?? ""
  return TABS.find((t) => t.path === first)?.key ?? "today"
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")

/** index.html with the tab's Turkish title and description, its canonical URL,
 * Open Graph tags, a modulepreload for each of the tab's own files (modules)
 * and a preload for the data its first screen shows (data, as the app fetches
 * it: same-origin, no credentials beyond the default). */
export function headFor(html: string, path: string, { modules = [], data = [] }: { modules?: readonly string[]; data?: readonly string[] } = {}): string {
  const tab = TABS.find((t) => t.path === path)
  if (!tab) throw new Error(`no tab at "${path}"`)
  const { title, description } = META[tab.key].tr
  const url = `${SITE}/${path ? `${path}/` : ""}`
  const titleTag = /<title>[^<]*<\/title>/
  const descriptionTag = /<meta name="description" content="[^"]*" \/>/
  if (!titleTag.test(html) || !descriptionTag.test(html) || !html.includes("</head>")) {
    throw new Error("index.html has no <title>, description or </head> to fill in")
  }
  const tags = [
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="boun.app" />`,
    `<meta property="og:locale" content="tr_TR" />`,
    `<meta property="og:locale:alternate" content="en_GB" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${escape(title)}" />`,
    `<meta property="og:description" content="${escape(description)}" />`,
    `<meta property="og:image" content="${OG_IMAGE}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="boun.app" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    // the page may already load a file (Vite links the main bundle's own imports)
    ...modules.filter((file) => !html.includes(`"/${file}"`)).map((file) => `<link rel="modulepreload" crossorigin href="/${file}" />`),
    ...data.map((url) => `<link rel="preload" as="fetch" crossorigin href="${url}" />`),
  ]
  return html
    .replace(titleTag, () => `<title>${escape(title)}</title>`)
    .replace(descriptionTag, () => `<meta name="description" content="${escape(description)}" />`)
    .replace(/[ \t]*<\/head>/, () => `${tags.map((t) => `    ${t}\n`).join("")}  </head>`)
}
