// The representative photo at the top of the dish sheet, labelled as an
// example and credited to its photographer under its licence. A dish without
// a photo (or one that fails to load) shows nothing, so the sheet looks as
// it did before photos.
import { use, useState } from "react"
import { css } from "../../styled-system/css"
import { useStrings } from "../i18n"
import { SITE_NAME, photoOf, photoUrl, photos } from "../lib/photos"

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
