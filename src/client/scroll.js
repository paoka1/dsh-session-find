/**
 * Conversation scroll positioning for the current find match.
 *
 * Centering a whole Chat row is not precise enough: the match may sit deep
 * inside a long message, and the DSH header, the sticky composer seat, or this
 * plugin's own panel can cover the rows at the edges. This helper centers the
 * matched DOM Range inside the part of the scrollport that is actually usable.
 */

/** Space kept between the focused match and the usable viewport edges. */
export const SAFE_BAND_PADDING = 12

/** Minimum usable band height before this helper falls back to the full scrollport. */
export const MIN_SAFE_BAND_HEIGHT = 56

/**
 * Subtract overlays from a scrollport rectangle.
 * @param scrollRect - the scrollport's client rectangle.
 * @param topObstacles - rectangles covering the top of the scrollport.
 * @param bottomObstacles - rectangles covering the bottom of the scrollport.
 * @param padding - inset applied to both usable edges.
 * @returns the vertical band between the obstacles, after padding.
 */
export function computeSafeBand(
  scrollRect,
  topObstacles = [],
  bottomObstacles = [],
  padding = SAFE_BAND_PADDING,
) {
  let top = scrollRect.top
  let bottom = scrollRect.bottom
  for (const rect of topObstacles) {
    if (rect.bottom <= scrollRect.top || rect.top >= scrollRect.bottom) continue
    top = Math.max(top, Math.min(rect.bottom, scrollRect.bottom))
  }
  for (const rect of bottomObstacles) {
    if (rect.top >= scrollRect.bottom || rect.bottom <= scrollRect.top) continue
    bottom = Math.min(bottom, Math.max(rect.top, scrollRect.top))
  }
  return { top: top + padding, bottom: bottom - padding }
}

/**
 * Compute a scrollTop that places a focus center at a target band center.
 * @param input - current scroll position, limits, and vertical centers.
 * @returns the clamped scrollTop.
 */
export function scrollTopForCenter({ scrollTop, maxScrollTop, focusCenter, bandCenter }) {
  const next = scrollTop + focusCenter - bandCenter
  return Math.max(0, Math.min(maxScrollTop, next))
}

/**
 * Read the first painted rectangle of a DOM Range.
 * @param range - rendered match range, or null.
 * @returns the first non-empty client rect, or null.
 */
function firstClientRect(range) {
  if (range === null || range === undefined) return null
  for (const rect of range.getClientRects()) {
    if (rect.width > 0 && rect.height > 0) return rect
  }
  return null
}

/**
 * Find the nearest vertically scrollable ancestor as a fallback.
 * @param element - starting element.
 * @returns a scrollable element, or null.
 */
function scrollableAncestor(element) {
  let current = element.parentElement
  while (current !== null) {
    const style = window.getComputedStyle(current)
    if (/(auto|scroll|overlay)/u.test(style.overflowY) && current.scrollHeight > current.clientHeight + 1) {
      return current
    }
    current = current.parentElement
  }
  return null
}

/**
 * Scroll the conversation so the matched text is visible below its header and
 * above the composer. The match range is preferred over the whole message row;
 * when no range is available the row itself is the focus.
 *
 * @param input - conversation root, header trigger, target row, match range, and find panel.
 * @returns whether a scroll container was found and positioned.
 */
export function scrollMatchIntoView({ root, trigger, target, range, panel }) {
  if (root === null || root === undefined || target === null || target === undefined) return false
  const scroller = root.querySelector('[data-conversation-scroll]') ?? scrollableAncestor(target)
  if (scroller === null) return false
  const scrollRect = scroller.getBoundingClientRect()
  if (scrollRect.width <= 0 || scrollRect.height <= 0) return false
  const focusRect = firstClientRect(range) ?? target.getBoundingClientRect()
  if (focusRect.width <= 0 && focusRect.height <= 0) return false

  const header = trigger?.closest('header') ?? null
  const topObstacles = header === null ? [] : [header.getBoundingClientRect()]
  const bottomObstacles = [...root.querySelectorAll('[data-composer-seat]')]
    .map(element => element.getBoundingClientRect())

  let band = computeSafeBand(scrollRect, topObstacles, bottomObstacles)
  if (panel !== null && panel !== undefined) {
    const panelRect = panel.getBoundingClientRect()
    const overlapsFocus = panelRect.right > focusRect.left
      && panelRect.left < focusRect.right
      && panelRect.bottom > scrollRect.top
      && panelRect.top < scrollRect.bottom
    if (overlapsFocus) {
      const withPanel = computeSafeBand(scrollRect, [...topObstacles, panelRect], bottomObstacles)
      if (withPanel.bottom - withPanel.top >= MIN_SAFE_BAND_HEIGHT) band = withPanel
    }
  }
  if (band.bottom - band.top < MIN_SAFE_BAND_HEIGHT) {
    const fallback = computeSafeBand(scrollRect, [], [])
    if (fallback.bottom - fallback.top > band.bottom - band.top) band = fallback
  }
  if (band.bottom <= band.top) band = { top: scrollRect.top, bottom: scrollRect.bottom }

  const maxScrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight)
  const next = scrollTopForCenter({
    scrollTop: scroller.scrollTop,
    maxScrollTop,
    focusCenter: focusRect.top + focusRect.height / 2,
    bandCenter: (band.top + band.bottom) / 2,
  })
  if (Math.abs(next - scroller.scrollTop) > 0.5) scroller.scrollTop = next
  return true
}

/**
 * Keep a just-requested match in view while Chat settles its own scroll state.
 *
 * Chat may still be following the tail, restoring a reading position, or
 * finishing a scroll animation when a find navigation runs. Re-aim on scroll
 * events for a short window; real input outside the find panel or its header
 * trigger releases the hold so the reader immediately regains control.
 *
 * @param input - conversation root, a re-aim callback, and a maximum hold time.
 * @returns a cleanup function; the hold also expires on its own.
 */
export function pinMatchScroll({ root, reapply, timeoutMs = 1500 }) {
  if (typeof window === 'undefined') return () => {}
  const scroller = root?.querySelector('[data-conversation-scroll]') ?? null
  if (scroller === null) return () => {}
  let active = true
  let timer
  const onScroll = () => {
    if (active) reapply()
  }
  const release = () => {
    if (!active) return
    active = false
    if (timer !== undefined) window.clearTimeout(timer)
    scroller.removeEventListener('scroll', onScroll)
    window.removeEventListener('wheel', onInput, true)
    window.removeEventListener('touchstart', onInput, true)
    window.removeEventListener('pointerdown', onInput, true)
    window.removeEventListener('keydown', onInput, true)
  }
  const onInput = (event) => {
    const target = event.target
    if (target !== null && typeof target.closest === 'function'
      && target.closest('[data-dsh-session-find], [data-dsh-session-find-trigger]') !== null) return
    release()
  }
  scroller.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('wheel', onInput, { capture: true, passive: true })
  window.addEventListener('touchstart', onInput, { capture: true, passive: true })
  window.addEventListener('pointerdown', onInput, { capture: true })
  window.addEventListener('keydown', onInput, { capture: true })
  timer = window.setTimeout(release, timeoutMs)
  return release
}
