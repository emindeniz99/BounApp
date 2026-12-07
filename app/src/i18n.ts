// Interface text in Turkish and English. Dish names stay as the university
// writes them until the English batch lands in dishes.json.
import type { Category, Variant } from "./lib/api"
import type { Meal } from "./lib/hours"
import { atTime, hhmm } from "./lib/hours"
import { usePrefs } from "./lib/prefs"
import type { TabKey } from "./routes"

type Lang = "tr" | "en"

const tr = {
  tabs: { today: "Bugün", menu: "Menü", campus: "Kampüs", more: "Daha" } satisfies Record<TabKey, string>,
  meals: { breakfast: "Kahvaltı", lunch: "Öğle", dinner: "Akşam" } satisfies Record<Meal, string>,
  variants: { standard: "Standart", vegan: "Vegan", package: "Paket", vegetarian: "Vejetaryen" } satisfies Record<Variant, string>,
  categories: { soup: "Çorba", main: "Ana yemek", side: "Yanında", extra: "Seçmeli" } satisfies Record<Category, string>,
  allergens: { gluten: "Gluten", milk: "Süt", eggs: "Yumurta", nuts: "Kabuklu yemiş", sesame: "Susam", celery: "Kereviz", fish: "Balık", soy: "Soya", mustard: "Hardal" } as Record<string, string>,
  now: "Şimdi",
  tomorrow: "Yarın",
  next: "Sonra",
  fullMenu: "Tüm menü",
  closesAt: (m: number) => `${atTime(m)} kapanıyor`,
  startsAt: (m: number) => `${atTime(m)} başlıyor`,
  left: (m: number) => `${Math.floor(m / 60)} sa ${m % 60} dk kaldı`,
  startsIn: (m: number) => (m >= 60 ? `${Math.floor(m / 60)} sa ${m % 60} dk sonra` : `${m} dk sonra`),
  over: "Bugünkü servis bitti",
  overHint: "Yarının ilk öğünü aşağıda.",
  noMenu: "Bu gün için menü yok",
  noService: "Bu kampüste bugün servis yok",
  veganNote: "Vegan, üniversitenin etiketi. İçindekilere bakın.",
  tonight: "SineBU bugün",
  days: "gün",
  dayLeft: (n: number) => (n === 0 ? "Bugün" : n === 1 ? "Yarın" : `${n} gün`),
  newBadge: "Yeni",
  kcal: "kcal",
  noKcal: "kcal yok",
  servedSince: (since: string) => `kez menüde · ilk ${since}`,
  firstTime: "İlk kez menüde",
  mayContain: "İçerebilir (listeye göre)",
  ingredients: "İçindekiler",
  noIngredients: "Üniversite bu yemeğin içeriğini yazmamış.",
  favorite: "Favori",
  inFavorites: "Favorilerde",
  uniPage: "Üniversitenin sayfası",
  google: "Google'da ara",
  close: "Kapat",
  campusLabel: "Kampüs",
  langButton: "EN",
  langLabel: "Switch to English",
  themeLabel: "Temayı değiştir",
  sections: "Bölümler",
  variantLabel: "Menü türü",
  loading: "Yükleniyor",
  offline: "Bağlantı yok. İnternet gelince yeniden denenecek.",
  retry: "Yeniden dene",
  soon: "Bu bölüm yakında.",
  window: (w: readonly [number, number]) => `${hhmm(w[0])}–${hhmm(w[1])}`,
}

type Strings = typeof tr

const en: Strings = {
  tabs: { today: "Today", menu: "Menu", campus: "Campus", more: "More" },
  meals: { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner" },
  variants: { standard: "Standard", vegan: "Vegan", package: "Take-away", vegetarian: "Vegetarian" },
  categories: { soup: "Soup", main: "Main", side: "Sides", extra: "Extras" },
  allergens: { gluten: "Gluten", milk: "Milk", eggs: "Eggs", nuts: "Tree nuts", sesame: "Sesame", celery: "Celery", fish: "Fish", soy: "Soy", mustard: "Mustard" },
  now: "Now",
  tomorrow: "Tomorrow",
  next: "Next",
  fullMenu: "Full menu",
  closesAt: (m) => `closes at ${hhmm(m)}`,
  startsAt: (m) => `starts at ${hhmm(m)}`,
  left: (m) => `${Math.floor(m / 60)} h ${m % 60} min left`,
  startsIn: (m) => (m >= 60 ? `in ${Math.floor(m / 60)} h ${m % 60} min` : `in ${m} min`),
  over: "Service is over for today",
  overHint: "Tomorrow's first meal is below.",
  noMenu: "No menu for this day",
  noService: "No service on this campus today",
  veganNote: "Vegan is the university's label. Check the ingredients.",
  tonight: "SineBU today",
  days: "days",
  dayLeft: (n) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : `${n} days`),
  newBadge: "New",
  kcal: "kcal",
  noKcal: "no kcal",
  servedSince: (since) => `times on the menu · first ${since}`,
  firstTime: "First time on the menu",
  mayContain: "May contain (per the list)",
  ingredients: "Ingredients",
  noIngredients: "The university lists no ingredients for this dish.",
  favorite: "Favorite",
  inFavorites: "In favorites",
  uniPage: "University page",
  google: "Search Google",
  close: "Close",
  campusLabel: "Campus",
  langButton: "TR",
  langLabel: "Türkçe'ye geç",
  themeLabel: "Change theme",
  sections: "Sections",
  variantLabel: "Menu type",
  loading: "Loading",
  offline: "No connection. It will try again when you are back online.",
  retry: "Try again",
  soon: "This section is coming soon.",
  window: tr.window,
}

export const STRINGS: Record<Lang, Strings> = { tr, en }
export type { Strings }

export function useStrings(): Strings {
  return STRINGS[usePrefs().lang]
}
