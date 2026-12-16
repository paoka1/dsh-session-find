/**
 * Pure, framework-free search primitives.
 *
 * This module deliberately knows nothing about DSH, React, or the DOM. It takes
 * plain searchable documents and returns plain match records, so the same query
 * engine can serve the current-session find bar and the planned global search.
 */

/** Default number of characters kept before a match in a result snippet. */
export const SNIPPET_BEFORE = 42

/** Default number of characters kept after a match in a result snippet. */
export const SNIPPET_AFTER = 64

/**
 * Escape a string for use as a literal regular-expression body.
 * @param value - arbitrary literal text.
 * @returns text that matches `value` itself inside a regular expression.
 */
export function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Collapse every whitespace run to one space for single-line result display.
 * @param value - raw text slice.
 * @returns display text with line breaks and indentation flattened.
 */
function flattenWhitespace(value) {
  return value.replace(/\s+/gu, ' ')
}

/**
 * Build a readable excerpt around one match.
 * @param text - the complete searched text.
 * @param offset - match start in UTF-16 code units.
 * @param length - match length in UTF-16 code units.
 * @returns before/match/after pieces with explicit ellipses where text was cut.
 */
export function makeSnippet(text, offset, length) {
  const start = Math.max(0, offset - SNIPPET_BEFORE)
  const end = Math.min(text.length, offset + length + SNIPPET_AFTER)
  const before = `${start > 0 ? '…' : ''}${flattenWhitespace(text.slice(start, offset))}`
  const match = flattenWhitespace(text.slice(offset, offset + length))
  const after = `${flattenWhitespace(text.slice(offset + length, end))}${end < text.length ? '…' : ''}`
  return { before, match, after }
}

/**
 * Compile one literal query into the non-overlapping scan pattern used by both
 * the result builder and the DOM highlighter.
 * @param query - non-empty literal query.
 * @param options - optional matching behavior.
 * @returns a global regular expression over the original string offsets.
 */
function literalPattern(query, options) {
  return new RegExp(escapeRegExp(query), options.caseSensitive === true ? 'gu' : 'giu')
}

/**
 * Locate one occurrence of a query in a single text string.
 *
 * The DOM highlighter uses this after it has joined a rendered row's text
 * nodes, so this helper shares the result builder's exact matching rules.
 *
 * @param text - text to scan.
 * @param query - literal text to locate.
 * @param occurrence - zero-based occurrence ordinal.
 * @param options - optional matching behavior.
 * @returns the match range, or undefined when that occurrence does not exist.
 */
export function findOccurrence(text, query, occurrence = 0, options = {}) {
  if (typeof text !== 'string' || typeof query !== 'string' || query.length === 0) return undefined
  if (!Number.isInteger(occurrence) || occurrence < 0) return undefined
  const pattern = literalPattern(query, options)
  let index = 0
  for (const found of text.matchAll(pattern)) {
    if (found.index === undefined || found[0].length === 0) continue
    if (index === occurrence) return { offset: found.index, length: found[0].length }
    index += 1
  }
  return undefined
}

/**
 * Find every non-overlapping literal occurrence in the supplied documents.
 *
 * Matching is case-insensitive by default. Future advanced modes (regular
 * expressions, whole words, and channel filters) extend this function's
 * options instead of forking the result shape or the UI.
 *
 * @param documents - searchable documents in display order.
 * @param query - literal text to locate.
 * @param options - optional matching behavior.
 * @returns match records in document, then offset order.
 */
export function findMatches(documents, query, options = {}) {
  if (!Array.isArray(documents) || typeof query !== 'string' || query.length === 0) return []
  const pattern = literalPattern(query, options)
  const matches = []

  for (const document of documents) {
    if (document === null || typeof document !== 'object' || typeof document.text !== 'string') continue
    pattern.lastIndex = 0
    let occurrence = 0
    for (const found of document.text.matchAll(pattern)) {
      const offset = found.index
      const length = found[0].length
      if (offset === undefined || length === 0) continue
      matches.push({
        id: `${document.key}:${offset}`,
        key: document.key,
        documentId: document.id,
        role: document.role,
        seq: document.seq,
        turn: document.turn,
        time: document.time,
        offset,
        length,
        occurrence,
        snippet: makeSnippet(document.text, offset, length),
      })
      occurrence += 1
    }
  }

  return matches
}
