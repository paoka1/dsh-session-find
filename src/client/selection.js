/**
 * Resolve the active result after the match list changes.
 *
 * Older history pages prepend matches, so a numeric index no longer names the
 * same result. Prefer the stable match id and clamp only when that result has
 * disappeared.
 *
 * @param matches - current result list.
 * @param activeId - stable id of the selected result, or null.
 * @param fallbackIndex - previous numeric position, used for clamping/adoption.
 * @returns the selected index, or 0 when there are no matches.
 */
export function resolveActiveIndex(matches, activeId, fallbackIndex) {
  if (matches.length === 0) return 0
  if (activeId !== null) {
    const found = matches.findIndex(match => match.id === activeId)
    if (found !== -1) return found
  }
  return Math.min(fallbackIndex, matches.length - 1)
}
