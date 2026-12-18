// The dish photos are other people's work, shown under their licences. These
// tests hold the list to what makes that lawful and honest: only free
// licences, every photo credited and linked to its source, and every file
// the list names actually shipped (and none shipped that it does not name).
import { readFileSync, readdirSync } from "node:fs"
import { describe, expect, test } from "vitest"
import { learnDishKeys } from "./api"
import { nameKey, spellingKey } from "./favorites"
import { PHOTO_DIR, type Photo, type Photos, SITE_NAME, type Site, THUMB, photoOf, tileSources } from "./photos"

const DIR = new URL("../../public/photos/", import.meta.url)
const list: Photos = JSON.parse(readFileSync(new URL("photos.json", DIR), "utf8"))
const entries = Object.entries(list.photos)

// The owner allowed the free licences on Commons and Flickr (CC0, public
// domain, CC BY, CC BY-SA) and each stock site's own licence. Commons and
// Flickr host many licences, so the free ones are picked out; a stock site
// has exactly one, and a photo from one site never carries another's.
const FREE = /^(CC0|Public domain|CC BY(-SA)? \d\.\d)$/
const RULES: Record<Site, { source: RegExp; license: RegExp; license_url: RegExp }> = {
  commons: { source: /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, license: FREE, license_url: /^https:\/\// },
  flickr: { source: /^https:\/\/www\.flickr\.com\/photos\/[^/]+\/\d+$/, license: FREE, license_url: /^https:\/\// },
  pexels: { source: /^https:\/\/www\.pexels\.com\/photo\/[a-z0-9-]+-\d+\/$/, license: /^Pexels License$/, license_url: /^https:\/\/www\.pexels\.com\/license\/$/ },
  unsplash: { source: /^https:\/\/unsplash\.com\/photos\/[A-Za-z0-9_-]+$/, license: /^Unsplash License$/, license_url: /^https:\/\/unsplash\.com\/license$/ },
  pixabay: { source: /^https:\/\/pixabay\.com\/photos\/[a-z0-9-]+-\d+\/$/, license: /^Pixabay Content License$/, license_url: /^https:\/\/pixabay\.com\/service\/license-summary\/$/ },
}
/** What breaks those rules in a photo's entry: its site, or a field the site does not allow. */
const problems = (p: Photo): string[] => {
  const rule = RULES[p.site] as (typeof RULES)[Site] | undefined
  if (!rule) return ["site"]
  return (["source", "license", "license_url"] as const).filter((f) => !rule[f].test(p[f]))
}

describe("photos.json", () => {
  test("has photos", () => {
    expect(entries.length).toBeGreaterThan(0)
  })

  test("uses only the licences the owner allowed, each on the site that grants it", () => {
    for (const [key, p] of entries) expect(problems(p), key).toEqual([])
  })

  test("credits every photo to a named author", () => {
    for (const [key, p] of entries) {
      expect(p.author.trim(), key).not.toBe("")
      expect(p.author, key).not.toMatch(/[<>]/) // no HTML left from the source's metadata
    }
  })

  test("is keyed the way favorites are, so a respelled dish finds its photo", () => {
    for (const [key] of entries) expect(nameKey(key)).toBe(key)
  })

  test("names only files that ship, and every shipped photo is named", () => {
    const shipped = readdirSync(DIR).filter((f) => f.endsWith(".webp")).sort()
    const named = [...new Set(entries.map(([, p]) => p.file))].sort()
    expect(named).toEqual(shipped)
  })
})

describe("photo licences", () => {
  const pexels: Photo = {
    file: "pembe-sultan.webp",
    width: 800,
    height: 533,
    name: "Pembe Sultan",
    source: "https://www.pexels.com/photo/vegetable-salad-on-white-ceramic-bowl-7362673/",
    author: "Engin Akyurt",
    license: "Pexels License",
    license_url: "https://www.pexels.com/license/",
    site: "pexels",
  }
  const commons: Photo = { ...pexels, source: "https://commons.wikimedia.org/wiki/File:Example.jpg", license: "CC BY-SA 4.0", license_url: "https://creativecommons.org/licenses/by-sa/4.0/", site: "commons" }

  test("names every site a photo may come from, so no credit reads 'undefined'", () => {
    for (const site of Object.keys(RULES) as Site[]) expect(SITE_NAME[site], site).toMatch(/\S/)
  })

  test("accepts a stock photo under its own site's licence, and a Commons photo under CC", () => {
    expect(problems(pexels)).toEqual([])
    expect(problems({ ...pexels, site: "unsplash", source: "https://unsplash.com/photos/vegetable-salad-0HCZyL-eh_0", license: "Unsplash License", license_url: "https://unsplash.com/license" })).toEqual([])
    expect(problems({ ...pexels, site: "pixabay", source: "https://pixabay.com/photos/salad-cabbage-1223859/", license: "Pixabay Content License", license_url: "https://pixabay.com/service/license-summary/" })).toEqual([])
    expect(problems(commons)).toEqual([])
  })

  test("refuses a licence the site does not grant, since only the photo's own page can grant one", () => {
    expect(problems({ ...pexels, license: "CC BY 4.0" })).toEqual(["license"])
    expect(problems({ ...pexels, license: "Unsplash License", license_url: "https://unsplash.com/license" })).toEqual(["license", "license_url"])
    expect(problems({ ...commons, license: "Pexels License" })).toEqual(["license"])
    expect(problems({ ...commons, license: "CC BY-NC 4.0" })).toEqual(["license"])
  })

  test("refuses a photo whose page is not on the site its credit names", () => {
    expect(problems({ ...pexels, source: "https://unsplash.com/photos/vegetable-salad-0HCZyL-eh_0" })).toEqual(["source"])
    expect(problems({ ...pexels, source: "https://www.example.com/photo/salad-7362673/" })).toEqual(["source"])
    expect(problems({ ...pexels, site: "instagram" as Site })).toEqual(["site"])
  })
})

// The photo view shows a tile per dish, two to a row; the 480 px copies keep
// a day's tiles at under half the bytes of the full photos (scripts/thumbs.py).
describe("photo view thumbnails", () => {
  const THUMBS = new URL("thumb/", DIR)
  /** A WebP's size from its header: the lossy (VP8), lossless (VP8L) or extended (VP8X) form. */
  const size = (file: URL) => {
    const b = readFileSync(file)
    const chunk = b.toString("latin1", 12, 16)
    if (chunk === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
    if (chunk === "VP8L") {
      const bits = b.readUInt32LE(21)
      return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]
    }
    if (chunk === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]
    throw new Error(`${file}: not a WebP`)
  }

  test("every photo has its small copy, and no copy outlives its photo (run scripts/thumbs.py after adding photos)", () => {
    const shipped = readdirSync(DIR).filter((f) => f.endsWith(".webp")).sort()
    const thumbs = readdirSync(THUMBS).filter((f) => f.endsWith(".webp")).sort()
    expect(thumbs).toEqual(shipped)
  })

  test("the copies are the size the tiles are drawn at, so the frame and the photo agree", () => {
    for (const f of readdirSync(THUMBS).filter((f) => f.endsWith(".webp"))) expect(size(new URL(f, THUMBS)), f).toEqual([THUMB.width, THUMB.height])
  })

  test("are smaller than the photos they stand for: the point of them is the data a phone saves", () => {
    const bytes = (dir: URL) => readdirSync(dir).filter((f) => f.endsWith(".webp")).reduce((n, f) => n + readFileSync(new URL(f, dir)).length, 0)
    expect(bytes(THUMBS)).toBeLessThan(bytes(DIR) / 2)
  })
})

describe("tileSources", () => {
  const photos: Photos = {
    photos: { "ezogelin çorba": { file: "ezogelin-corba.webp", width: 800, height: 533, name: "Ezogelin Çorba", source: "", author: "A", license: "CC0", license_url: "", site: "commons" } },
  }

  test("tries the small copy first, then the full photo, so a photo added without its copy still shows", () => {
    expect(tileSources(photos, "Ezogelin Çorba")).toEqual([`${PHOTO_DIR}thumb/ezogelin-corba.webp`, `${PHOTO_DIR}ezogelin-corba.webp`])
  })

  test("finds the photo whatever the menu's spelling, as the sheet does", () => {
    expect(tileSources(photos, "EZOGELİN  ÇORBA")[0]).toBe(`${PHOTO_DIR}thumb/ezogelin-corba.webp`)
  })

  test("gives a dish without a photo nothing, so its tile shows the placeholder, never another dish's photo", () => {
    expect(tileSources(photos, "Mercimek Çorba")).toEqual([])
    expect(tileSources({ photos: {} }, "Ezogelin Çorba")).toEqual([])
  })
})

describe("photoOf", () => {
  const photos: Photos = {
    photos: { "ezogelin çorba": { file: "ezogelin-corba.webp", width: 800, height: 533, name: "Ezogelin Çorba", source: "", author: "A", license: "CC0", license_url: "", site: "commons" } },
  }

  test("finds a photo whatever the menu's spelling or case", () => {
    expect(photoOf(photos, "Ezogelin  Çorba")?.file).toBe("ezogelin-corba.webp")
    expect(photoOf(photos, "EZOGELİN ÇORBA")?.file).toBe("ezogelin-corba.webp")
  })

  test("gives nothing for a dish without a photo, so the sheet shows none", () => {
    expect(photoOf(photos, "Mercimek Çorba")).toBeUndefined()
  })

  test("finds the photo of another spelling in the dish's group, but prefers the spelling's own", () => {
    const two: Photos = {
      photos: {
        "etsiz kuru fasulye": { ...photos.photos["ezogelin çorba"]!, file: "etsiz-kuru-fasulye.webp" },
        "kuru fasülye yemeği": { ...photos.photos["ezogelin çorba"]!, file: "kuru-fasulye-yemegi.webp" },
      },
    }
    learnDishKeys({ "kuru fasulye yemeği": "etsiz kuru fasulye", "etsiz kuru fasulye yemeği": "etsiz kuru fasulye" })
    expect(photoOf(two, "Etsiz Kuru Fasulye Yemeği")?.file).toBe("etsiz-kuru-fasulye.webp")
    expect(photoOf(two, "Kuru Fasülye Yemeği")?.file).toBe("kuru-fasulye-yemegi.webp")
    learnDishKeys({})
  })
})

describe("photos.json and the dish groups", () => {
  test("lists one entry per photo of a dish, since any spelling of the group finds it", () => {
    const seen = new Map<string, string>()
    for (const [key, p] of entries) {
      const at = `${spellingKey(key)} ${p.file}`
      expect(seen.get(at), key).toBeUndefined()
      seen.set(at, key)
    }
  })
})

// The credits list (Daha > Fotoğraflar) titles each photo by the names in
// photos.json. A dish is shown by its group's name everywhere else, so a
// photo named otherwise reads as a different dish; when the groups file
// renames or merges a group, these names must follow.
describe("photos.json names", () => {
  type Group = { tr: string; en: string; names: string[] }
  const groups: Group[] = JSON.parse(readFileSync(new URL("../../../job/dish_groups.json", import.meta.url), "utf8")).groups
  const groupOf = new Map(groups.flatMap((g) => g.names.map((n) => [spellingKey(n), g] as const)))

  test("each photo belongs to a dish group and carries that group's Turkish and English name", () => {
    for (const [key, p] of entries) {
      const g = groupOf.get(spellingKey(key))
      expect(g, key).toBeDefined()
      expect(p.name_en, key).toBe(g!.en)
      expect(p.name, key).toBe(g!.tr)
    }
  })
})
