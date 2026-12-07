# /// script
# requires-python = ">=3.12"
# dependencies = ["pillow==13.0.0"]
# ///
"""Make the small copies of the dish photos that the menu's photo view shows.

The photo view puts two photos side by side on a phone, each about 175 CSS px
wide; 480 px covers that on a 2.75x screen at about 40% of the bytes of
the 800 px photo the dish sheet shows (15 KB against 37 KB on average,
measured 2026-12-07). Each public/photos/<file>.webp gets
public/photos/thumb/<file>.webp, made only when missing, and a thumb whose
photo is gone is removed. Run after adding photos:

    uv run app/scripts/thumbs.py
"""

from pathlib import Path

from PIL import Image

WIDTH = 480
PHOTOS = Path(__file__).resolve().parent.parent / "public" / "photos"
THUMBS = PHOTOS / "thumb"


def main() -> None:
    THUMBS.mkdir(exist_ok=True)
    photos = {p.name for p in PHOTOS.glob("*.webp")}
    made = 0
    for name in sorted(photos):
        out = THUMBS / name
        if out.exists():
            continue
        with Image.open(PHOTOS / name) as im:
            height = round(im.height * WIDTH / im.width)
            im.convert("RGB").resize((WIDTH, height), Image.Resampling.LANCZOS).save(out, "WEBP", quality=75, method=6)
        made += 1
    gone = [t for t in THUMBS.glob("*.webp") if t.name not in photos]
    for t in gone:
        t.unlink()
    print(f"{made} made, {len(gone)} removed, {len(photos)} photos")


if __name__ == "__main__":
    main()
