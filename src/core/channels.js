/**
 * Searchable conversation content channels.
 *
 * The order is the order used by the scope summary and the scope menu. The
 * default stays message prose so existing find behavior is unchanged.
 */
export const SEARCH_CHANNELS = ['text', 'reasoning', 'tool', 'context']

/** Channels searched when a caller does not supply a selection. */
export const DEFAULT_SEARCH_CHANNELS = ['text']
