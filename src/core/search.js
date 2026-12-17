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
 * Compile one query into the global pattern used by the result builder and the
 * DOM highlighter.
 *
 * Options are independent toggles:
 * - `regex` treats the query as a regular expression instead of literal text;
 * - `caseSensitive` drops the Unicode-aware `i` flag;
 * - `wholeWord` requires non-word characters on both sides of the match.
 *
 * @param query - query text; an empty query compiles to a null pattern.
 * @param options - optional matching behavior.
 * @returns a global pattern or a human-readable compile error.
 */
export function compileSearch(query, options = {}) {
  if (typeof query !== 'string' || query.length === 0) return { ok: true, pattern: null }
  const base = options.regex === true ? query : escapeRegExp(query)
  const source = options.wholeWord === true
    ? `(?<![\\p{L}\\p{N}_])(?:${base})(?![\\p{L}\\p{N}_])`
    : base
  try {
    return { ok: true, pattern: new RegExp(source, options.caseSensitive === true ? 'gu' : 'giu') }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * Locate one occurrence of a query in a single text string.
 *
 * The DOM highlighter uses this after it has joined a rendered row's text
 * nodes, so this helper shares the result builder's exact matching rules.
 *
 * @param text - text to scan.
 * @param query - query text to locate.
 * @param occurrence - zero-based occurrence ordinal.
 * @param options - optional matching behavior.
 * @returns the match range, or undefined when that occurrence does not exist.
 */
export function findOccurrence(text, query, occurrence = 0, options = {}) {
  if (typeof text !== 'string' || typeof query !== 'string' || query.length === 0) return undefined
  if (!Number.isInteger(occurrence) || occurrence < 0) return undefined
  const compiled = compileSearch(query, options)
  if (!compiled.ok || compiled.pattern === null) return undefined
  const pattern = compiled.pattern
  let index = 0
  for (const found of text.matchAll(pattern)) {
    if (found.index === undefined || found[0].length === 0) continue
    if (index === occurrence) return { offset: found.index, length: found[0].length }
    index += 1
  }
  return undefined
}

/**
 * Find every non-overlapping occurrence in the supplied documents.
 *
 * Matching is case-insensitive literal text by default. The `regex`,
 * `caseSensitive`, and `wholeWord` options mirror DSH's find controls. A
 * regular expression that matches an empty string contributes no result.
 *
 * @param documents - searchable documents in display order.
 * @param query - query text to locate.
 * @param options - optional matching behavior.
 * @returns match records in document, then offset order.
 * @throws {SyntaxError} when `regex` is enabled and the pattern does not compile.
 */
export function findMatches(documents, query, options = {}) {
  if (!Array.isArray(documents) || typeof query !== 'string' || query.length === 0) return []
  const compiled = compileSearch(query, options)
  if (!compiled.ok) throw new SyntaxError(compiled.error)
  const pattern = compiled.pattern
  if (pattern === null) return []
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
        id: `${document.id ?? document.key}:${offset}`,
        key: document.key,
        documentId: document.id ?? document.key,
        role: document.role,
        channel: document.channel,
        nodeKind: document.nodeKind,
        part: document.part,
        callId: document.callId,
        callPath: document.callPath,
        label: document.label,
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
