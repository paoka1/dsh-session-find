/**
 * DOM-side helpers for navigating and marking a match.
 *
 * Highlights use the CSS Custom Highlight API, so the plugin never wraps,
 * replaces, or injects elements into Chat's own message DOM.
 */
import { findOccurrence } from '../core/search.js'

/**
 * Whether this browser exposes the CSS Custom Highlight API.
 * @returns true when `CSS.highlights` and `Highlight` are usable.
 */
export function supportsHighlights() {
  return typeof CSS !== 'undefined'
    && CSS.highlights !== undefined
    && typeof Highlight === 'function'
}

/**
 * Remove this find bar's live highlight, if any.
 * @param name - highlight registry name owned by one find bar.
 */
export function clearHighlight(name) {
  if (supportsHighlights()) CSS.highlights.delete(name)
}

/**
 * CSS for this find bar's current-match highlight.
 * @param name - highlight registry name owned by one find bar.
 * @returns a stylesheet fragment using theme tokens only.
 */
export function highlightStyle(name) {
  return `::highlight(${name}) { background-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 30%, transparent); color: inherit; }`
}

/**
 * Mark one occurrence inside a rendered message without touching its DOM.
 *
 * The message is flattened to visible text nodes, then searched with the same
 * core matcher used for the result list. When the DOM is formatted differently
 * from the extracted document, the first occurrence in the row is highlighted
 * as a best-effort fallback.
 *
 * @param root - rendered Chat node element for the selected match.
 * @param query - the current query.
 * @param occurrence - zero-based occurrence ordinal within the extracted document.
 * @param options - active matching options (case, whole-word, regex).
 * @param name - highlight registry name owned by one find bar.
 * @returns the rendered DOM Range for the match, or null when no rendered
 *   range could be located. The range is also registered as a highlight when
 *   the CSS Custom Highlight API is available.
 */
export function highlightOccurrence(root, query, occurrence, options, name) {
  if (root === null || root === undefined) return null
  const segments = []
  let text = ''
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    const value = node.nodeValue ?? ''
    if (value.length === 0) continue
    const parent = node.parentElement
    if (parent !== null && parent.closest('[hidden], [aria-hidden="true"], script, style, [data-dsh-session-find]') !== null) {
      continue
    }
    segments.push({ node, start: text.length, end: text.length + value.length })
    text += value
  }
  if (text.length === 0) return null

  const range = findOccurrence(text, query, occurrence, options) ?? findOccurrence(text, query, 0, options)
  if (range === undefined) return null
  const start = range.offset
  const end = range.offset + range.length
  const startSegment = segments.find(segment => start >= segment.start && start < segment.end)
  const endSegment = segments.find(segment => end > segment.start && end <= segment.end)
  if (startSegment === undefined || endSegment === undefined) return null

  const domRange = document.createRange()
  domRange.setStart(startSegment.node, start - startSegment.start)
  domRange.setEnd(endSegment.node, end - endSegment.start)
  if (supportsHighlights()) CSS.highlights.set(name, new Highlight(domRange))
  return domRange
}

/**
 * Find the rendered Chat row for a snapshot node key.
 *
 * The Chat target exposes `data-chat-node-key` on its row wrappers. Assistant
 * replies can have separate reasoning and response parts; navigation prefers
 * the response part so a prose match lands on the visible answer.
 *
 * @param root - conversation root containing the Chat rows.
 * @param key - stable Chat node key from the search document.
 * @returns the best matching visible row, or null when it is not rendered.
 */
export function findChatNodeElement(root, key) {
  const candidates = []
  for (const element of root.querySelectorAll('[data-chat-node-key]')) {
    if (element.getAttribute('data-chat-node-key') !== key) continue
    if (element.closest('[hidden]') !== null) continue
    if (element.getAttribute('data-turn-process-hidden') !== null) continue
    if (element.getClientRects().length === 0) continue
    candidates.push(element)
  }
  if (candidates.length === 0) return null
  return candidates.find(element => element.getAttribute('data-chat-group-part') === 'response')
    ?? candidates.find(element => element.getAttribute('data-chat-group-part') === null)
    ?? candidates[0]
}
