// The representative photo at the top of the dish sheet, labelled as an
// example and credited to its photographer under its licence. A dish without
// a photo (or one that fails to load) shows nothing, so the sheet looks as
// it did before photos.
// The menu's photo view shows the same photos, smaller, on its tiles.
import { type ReactNode, use, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { SITE_NAME, THUMB, photoOf, photoUrl, photos, tileSources } from "../lib/photos"

/** A dish's photo in the menu's photo view, cropped to the tile's frame, or
 * `placeholder` when the dish has none or every source fails. Decorative: the
 * tile names the dish, and the sheet a tap opens credits the photo. */
export function TilePhoto({ name, placeholder }: { name: string; placeholder: ReactNode }) {
  const sources = tileSources(use(photos()), name)
  const [failed, setFailed] = useState(0)
  const src = sources[failed]
  if (!src) return placeholder
  return (
    <img
      key={src}
      src={src}
      alt=""
      width={THUMB.width}
      height={THUMB.height}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(failed + 1)}
      className={css({ position: "absolute", inset: "0", width: "100%", height: "100%", objectFit: "cover", "[data-dimmed] &": { filter: "grayscale(1)" } })}
    />
  )
}

export function DishPhoto({ name, alt }: { name: string; alt: string }) {
  const t = useStrings()
  const photo = photoOf(use(photos()), name)
  const [failed, setFailed] = useState(false)
  if (!photo || failed) return null

  return (
    <figure className={css({ display: "flex", flexDirection: "column", gap: "1", m: "0" })}>
      <div className={css({ position: "relative", aspectRatio: "3 / 2", rounded: "lg", overflow: "hidden", bg: "surface-2" })}>
        <img
          src={photoUrl(photo)}
          alt={alt}
          width={photo.width}
          height={photo.height}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className={css({ display: "block", width: "100%", height: "100%", objectFit: "cover" })}
        />
        <span className={css({ position: "absolute", top: "2", left: "2", px: "2", py: "1", rounded: "sm", bg: "surface", color: "fg", textStyle: "overline", textTransform: "uppercase" })}>
          {t.examplePhoto}
        </span>
      </div>
      <figcaption>
        <a
          href={photo.source}
          target="_blank"
          rel="noreferrer"
          className={css({ display: "flex", alignItems: "center", minHeight: "44px", textStyle: "caption", color: "muted", overflowWrap: "anywhere" })}
        >
          {t.photoCredit(photo.author, photo.license, SITE_NAME[photo.site])}
        </a>
      </figcaption>
    </figure>
  )
}
