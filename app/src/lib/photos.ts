// Representative dish photos: the university publishes none, so the app
// carries free photos from Wikimedia Commons and Flickr (under CC or public
// domain) and from Pexels, Unsplash and Pixabay (under each site's own
// licence) in public/photos/,
// listed in photos.json by the dish's name key (lib/favorites.ts), so a dish
// keeps its photo across the cafeteria's renumbering, and found by dish
// group (dishKey), so one entry serves every spelling of the dish. A photo
// shows what the dish looks like, never the cafeteria's own plate.
import { KEEP_FAILED_MS } from "./api"
import { dishKey, nameKey } from "./favorites"

export type Photo = {
  /** The file beside photos.json. */
  file: string
  width: number
  height: number
  /** The dish group's name in Turkish and English, as job/dish_groups.json gives it. */
  name: string
  name_en?: string
  /** The photo's own page, which carries its full licence and history. */
  source: string
  author: string
  license: string
  license_url: string
  site: Site
}
export type Site = "commons" | "flickr" | "pexels" | "unsplash" | "pixabay"

/** The site a photo's source page is on, as the credit names it. */
export const SITE_NAME: Record<Site, string> = {
  commons: "Wikimedia Commons",
  flickr: "Flickr",
  pexels: "Pexels",
  unsplash: "Unsplash",
  pixabay: "Pixabay",
}
export type Photos = { photos: Record<string, Photo> }

/** public/photos/, under whatever base the app is served from. */
export const PHOTO_DIR = `${import.meta.env.BASE_URL}photos/`

let cache: Promise<Photos> | undefined

/** photos.json, read once per visit. Without it the app shows no photos rather than failing. */
export function photos(): Promise<Photos> {
  if (!cache) {
    const p: Promise<Photos> = fetch(`${PHOTO_DIR}photos.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Photos>) : { photos: {} }))
      .catch(() => {
        setTimeout(() => (cache = undefined), KEEP_FAILED_MS) // may work on a later try, but not at once (api.ts says why)
        return { photos: {} }
      })
    // Marked the way React's use() reads a settled promise, so a sheet opened
    // after the list arrived renders its photo at once instead of suspending.
    void p.then((value) => Object.assign(p, { status: "fulfilled", value }))
    cache = p
  }
  return cache
}

/**
 * The photo for a dish name, whatever its spelling or case: the entry under
 * this spelling, else one under any spelling of the same dish. A group can
 * hold two photos, so the spelling's own wins.
 */
export function photoOf(p: Photos, name: string): Photo | undefined {
  const exact = p.photos[nameKey(name)]
  if (exact) return exact
  const key = dishKey(name)
  return Object.entries(p.photos).find(([k]) => dishKey(k) === key)?.[1]
}

/** The photo's URL, from the file name the list gives. */
export const photoUrl = (photo: Photo) => PHOTO_DIR + photo.file

/** The 480 px copy (scripts/thumbs.py), for the menu's photo view: sharp at
 * half a phone's width, at about 40% of the full photo's bytes. */
export const THUMB = { width: 480, height: 320 }

/**
 * What a dish's tile in the photo view shows: the small copy of its photo,
 * then the full photo if that copy is missing (a photo added without
 * running scripts/thumbs.py), then the placeholder. Never another dish's
 * photo: a dish without one gets the placeholder.
 */
export function tileSources(p: Photos, name: string): string[] {
  const photo = photoOf(p, name)
  return photo ? [`${PHOTO_DIR}thumb/${photo.file}`, photoUrl(photo)] : []
}
