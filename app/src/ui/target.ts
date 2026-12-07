import { css } from "../../styled-system/css"

/** Makes a small control's tap target 44px tall (DESIGN.md, Layout) without
 * changing how it looks: an invisible layer, centred on it, takes the taps.
 * A scrolling row clips the layer, so such a row needs 5px of padding (with
 * a matching negative margin) above and below its 34px chips. */
export const tapTarget = css({
  position: "relative",
  _before: { content: '""', position: "absolute", insetX: "0", top: "50%", height: "44px", transform: "translateY(-50%)" },
})
