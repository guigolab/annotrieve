/**
 * Tailwind classes that grow a small control's click and touch area to 32px without changing how it
 * looks: a transparent ::before box reaches past the control (PRODUCT.md: targets of at least 32px).
 */
/** A 16px box (a checkbox, 14px inside its border) gets 9px on every side. */
export const HIT_AREA = "relative before:absolute before:-inset-[9px] before:content-['']"
/** A one-line chip (14 to 16px high) gets 10px above and below, 4px to the sides. */
export const HIT_AREA_CHIP = "relative before:absolute before:-inset-x-1 before:-inset-y-2.5 before:content-['']"
/** A 12px icon button (a chip's remove cross) gets 10px on every side. */
export const HIT_AREA_ICON = "relative before:absolute before:-inset-2.5 before:content-['']"
