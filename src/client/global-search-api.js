/**
 * Browser transport for the plugin-owned Host search route.
 *
 * Requests stay same-origin and carry the browser's existing Harness session.
 * Responses are normalized here so the React view can render malformed or
 * older responses as a local error instead of throwing during render.
 */
import { SEARCH_ROUTE_PATH } from '../core/route.js'

/** Search request failure with a stable code the view can localize. */
export class GlobalSearchError extends Error {
  /**
   * @param code - stable failure code.
   * @param status - optional HTTP status.
   */
  constructor(code, status = 0) {
    super(code)
    this.name = 'GlobalSearchError'
    this.code = code
    this.status = status
  }
}

/**
 * Whether a value is a non-empty string.
 * @param value - value to check.
 * @returns whether it is a non-empty string.
 */
function nonEmptyString(value) {
  return typeof value === 'string' && value.length > 0
}

/**
 * Read a nullable string field from a response.
 * @param value - raw field.
 * @param field - field name for diagnostics.
 * @returns string or null.
 */
function nullableString(value, field) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') {
    throw new GlobalSearchError(`invalid-response:${field}`)
  }
  return value
}

/**
 * Normalize one Host event match.
 * @param value - raw match.
 * @returns clean match metadata.
 */
function normalizeMatch(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new GlobalSearchError('invalid-response:match')
  }
  if (!Number.isSafeInteger(value.seq) || value.seq < 0) {
    throw new GlobalSearchError('invalid-response:seq')
  }
  if (!nonEmptyString(value.type) || !nonEmptyString(value.channel) || !nonEmptyString(value.role)) {
    throw new GlobalSearchError('invalid-response:match-kind')
  }
  if (typeof value.snippet !== 'string' || !Number.isFinite(value.time)) {
    throw new GlobalSearchError('invalid-response:match-content')
  }
  return {
    seq: value.seq,
    type: value.type,
    channel: value.channel,
    role: value.role,
    snippet: value.snippet,
    time: value.time,
  }
}

/**
 * Normalize one grouped Session result.
 * @param value - raw group.
 * @returns clean group metadata.
 */
function normalizeGroup(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new GlobalSearchError('invalid-response:group')
  }
  if (!nonEmptyString(value.sessionId) || !Array.isArray(value.matches)) {
    throw new GlobalSearchError('invalid-response:group')
  }
  if (typeof value.archived !== 'boolean' || typeof value.hasMoreMatches !== 'boolean') {
    throw new GlobalSearchError('invalid-response:group-flags')
  }
  const matches = value.matches.map(normalizeMatch)
  return {
    sessionId: value.sessionId,
    title: nullableString(value.title, 'title'),
    cwd: nullableString(value.cwd, 'cwd'),
    archived: value.archived,
    workspaceId: nullableString(value.workspaceId, 'workspaceId'),
    workspaceTitle: nullableString(value.workspaceTitle, 'workspaceTitle'),
    matches,
    matchCount: matches.length,
    hasMoreMatches: value.hasMoreMatches,
  }
}

/**
 * Normalize a search page response.
 * @param payload - parsed response JSON.
 * @returns clean grouped page.
 */
export function normalizeSearchResponse(payload) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new GlobalSearchError('invalid-response')
  }
  if (!Array.isArray(payload.groups)) {
    throw new GlobalSearchError('invalid-response:groups')
  }
  const nextCursor = payload.nextCursor === undefined || payload.nextCursor === null
    ? null
    : payload.nextCursor
  if (nextCursor !== null && !nonEmptyString(nextCursor)) {
    throw new GlobalSearchError('invalid-response:cursor')
  }
  return {
    groups: payload.groups.map(normalizeGroup),
    nextCursor,
  }
}

/**
 * Normalize target metadata returned by the Host.
 * @param payload - parsed response JSON.
 * @returns clean target metadata.
 */
export function normalizeResolveResponse(payload) {
  const target = payload?.target
  if (target === null || target === undefined || typeof target !== 'object' || Array.isArray(target)) {
    throw new GlobalSearchError('invalid-response:target')
  }
  if (!nonEmptyString(target.sessionId) || !Number.isSafeInteger(target.seq) || target.seq < 0) {
    throw new GlobalSearchError('invalid-response:target')
  }
  if (!nonEmptyString(target.type) || !nonEmptyString(target.channel) || !nonEmptyString(target.role)) {
    throw new GlobalSearchError('invalid-response:target-kind')
  }
  const clean = {
    sessionId: target.sessionId,
    seq: target.seq,
    type: target.type,
    channel: target.channel,
    role: target.role,
  }
  if (Number.isSafeInteger(target.turn)) clean.turn = target.turn
  if (Number.isSafeInteger(target.step)) clean.step = target.step
  if (nonEmptyString(target.callId)) clean.callId = target.callId
  if (nonEmptyString(target.sourceKind)) clean.sourceKind = target.sourceKind
  if (Number.isFinite(target.time)) clean.time = target.time
  return clean
}

/**
 * Map an HTTP status to a stable fallback code.
 * @param status - HTTP status.
 * @returns code used when the response has no structured error.
 */
function fallbackCode(status) {
  if (status === 401) return 'unauthenticated'
  if (status === 403) return 'permission-denied'
  if (status === 404) return 'not-found'
  if (status === 409) return 'conflict'
  if (status === 413) return 'payload-too-large'
  if (status >= 500) return 'search-failed'
  if (status >= 400) return 'bad-request'
  return 'invalid-response'
}

/**
 * Send one authenticated same-origin request to the Host route.
 * @param body - JSON body, including its action.
 * @param signal - optional cancellation.
 * @returns parsed JSON payload.
 */
async function postJson(body, signal) {
  if (typeof fetch !== 'function') {
    throw new GlobalSearchError('unavailable')
  }
  let response
  try {
    response = await fetch(SEARCH_ROUTE_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (signal?.aborted === true || error?.name === 'AbortError') throw error
    throw new GlobalSearchError('network')
  }

  let payload = null
  try {
    payload = await response.json()
  } catch (error) {
    if (signal?.aborted === true || error?.name === 'AbortError') throw error
    if (response.ok) throw new GlobalSearchError('invalid-response', response.status)
    throw new GlobalSearchError(fallbackCode(response.status), response.status)
  }
  if (!response.ok) {
    const code = typeof payload?.error?.code === 'string' && payload.error.code.length > 0
      ? payload.error.code
      : fallbackCode(response.status)
    throw new GlobalSearchError(code, response.status)
  }
  return payload
}

/**
 * Fetch one grouped global-search page.
 * @param request - validated search request without the action field.
 * @param signal - optional cancellation.
 * @returns normalized grouped page.
 */
export async function fetchGlobalSearch(request, signal) {
  const payload = await postJson({ action: 'search', ...request }, signal)
  return normalizeSearchResponse(payload)
}

/**
 * Resolve one matched Host event to Chat navigation metadata.
 * @param request - Session id and event sequence.
 * @param signal - optional cancellation.
 * @returns normalized target metadata.
 */
export async function resolveGlobalTarget(request, signal) {
  const payload = await postJson({ action: 'resolve', ...request }, signal)
  const target = normalizeResolveResponse(payload)
  if (target.sessionId !== request.sessionId || target.seq !== request.seq) {
    throw new GlobalSearchError('invalid-response:target-mismatch')
  }
  return target
}
