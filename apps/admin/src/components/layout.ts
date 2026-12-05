/**
 * Shared height of the fixed admin toolbar. The sidebar brand row, the main
 * content offset and sticky elements all must use the same value so they stay
 * aligned with the toolbar and its bottom divider.
 */
export const HEADER_HEIGHT = 52;

/**
 * Keeps a section pinned directly below the fixed toolbar. Use it for content
 * that must stay visible while the page scrolls, such as order badges and tabs.
 */
export const STICKY_BELOW_HEADER = {
  position: "sticky",
  top: HEADER_HEIGHT,
  zIndex: 2,
  bgcolor: "background.default",
} as const;
