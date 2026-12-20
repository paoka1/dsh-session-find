/**
 * Authenticated HTTP route for global conversation search.
 *
 * The route is registered by the Host plugin in DSH's WebServer. DSH's
 * Connection layer authenticates the request and supplies the admitted Peer;
 * this module then enforces the owner-only policy, reads one bounded JSON
 * body, and delegates to the plain search service. It never serves HTML and
 * never writes cookies or credentials.
 */

import { SEARCH_ROUTE_PATH } from '../core/route.js'
import { HostSearchError, createHostSearchService } from './search.js'

/** Maximum JSON request body accepted by the route. */
export const SEARCH_ROUTE_BODY_LIMIT = 128 * 1024

export { SEARCH_ROUTE_PATH }

/**
 * Build one public JSON error response body.
 * @param code - stable code the Client can localize.
 * @param message - caller-safe message without conversation content.
 * @returns JSON-safe error envelope.
 */
function errorBody(code, message) {
  return { error: { code, message } }
}

/**
 * Write one JSON response unless the client has already gone away.
 * @param res - Node response.
 * @param status - HTTP status code.
 * @param payload - JSON-serializable payload.
 * @param headers - extra response headers.
 * @returns nothing.
 */
function sendJson(res, status, payload, headers = {}) {
  if (res === null || res === undefined) return
  if (res.writableEnded === true || res.destroyed === true) return
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  try {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Content-Length', String(body.length))
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
    res.end(body)
  } catch {
    // A client that disconnected mid-write is already gone; the request has no
    // remaining observable outcome.
  }
}

/**
 * Read and parse one bounded JSON request body.
 * @param req - Node request stream.
 * @param limit - maximum byte count.
 * @returns parsed JSON value.
 */
async function readJsonBody(req, limit) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    if (size > limit) {
      throw new HostSearchError('payload-too-large', 413, 'The search request is too large.')
    }
    chunks.push(buffer)
  }
  if (size === 0) {
    throw new HostSearchError('invalid-json', 400, 'The search request must contain JSON.')
  }
  let parsed
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HostSearchError('invalid-json', 400, 'The search request is not valid JSON.')
  }
  return parsed
}

/**
 * Convert a route or provider failure into a caller-safe public response.
 * @param error - thrown failure.
 * @returns status, code, and message.
 */
function publicFailure(error) {
  if (error instanceof HostSearchError) {
    return { status: error.status, code: error.code, message: error.message }
  }
  const code = error !== null && typeof error === 'object' && typeof error.code === 'string'
    ? error.code
    : null
  switch (code) {
    case 'SESSION_QUERY_STALE_CURSOR':
      return {
        status: 409,
        code: 'cursor-expired',
        message: 'Search results changed while loading. Start the search again.',
      }
    case 'SESSION_QUERY_INVALID_CURSOR':
      return { status: 400, code: 'invalid-cursor', message: 'Search page is not valid.' }
    case 'SESSION_QUERY_INVALID_QUERY':
      return { status: 400, code: 'invalid-query', message: 'Search query is not valid.' }
    case 'SESSION_QUERY_INVALID_FILTER':
      return { status: 400, code: 'invalid-filter', message: 'Search filter is not valid.' }
    case 'SESSION_QUERY_INVALID_LIMIT':
      return { status: 400, code: 'bad-request', message: 'Search request is not valid.' }
    case 'SESSION_QUERY_SEARCH_DISABLED':
    case 'SESSION_QUERY_INDEX_FAILED':
    case 'SESSION_QUERY_PERSISTENCE_FAILED':
    case 'SESSION_QUERY_INVALID_CONFIG':
      return {
        status: 503,
        code: 'search-unavailable',
        message: 'Session search is not available in this DeepSeek Harness deployment.',
      }
    case 'SESSION_QUERY_SESSION_NOT_FOUND':
    case 'SESSION_QUERY_EVENT_NOT_FOUND':
    case 'SESSION_QUERY_CORRUPT_SESSION':
      return { status: 404, code: 'match-unavailable', message: 'This message is no longer available.' }
    case 'SESSION_QUERY_ABORTED':
      return { status: 503, code: 'search-cancelled', message: 'Search was cancelled.' }
    default:
      return { status: 500, code: 'search-failed', message: 'Search failed.' }
  }
}

/**
 * Create the request handler registered on DSH's WebServer.
 * @param dependencies - getters for the live Session Query and Workspace Registry services.
 * @returns an authenticated route handler.
 */
export function createSearchRoute(dependencies) {
  const service = createHostSearchService(dependencies)

  return async function handleSessionFindRoute(req, res, peer) {
    const controller = new AbortController()
    const onClose = () => {
      if (res?.writableEnded !== true) controller.abort()
    }
    res?.on?.('close', onClose)

    try {
      if (peer === null || peer === undefined) {
        sendJson(res, 401, errorBody('unauthenticated', 'Authentication is required.'))
        return
      }
      if (peer.principal?.kind !== 'owner') {
        sendJson(res, 403, errorBody('permission-denied', 'Global search is available only to the owner.'))
        return
      }
      if (req?.method !== 'POST') {
        sendJson(res, 405, errorBody('method-not-allowed', 'Use POST for global search.'), { Allow: 'POST' })
        return
      }
      const contentType = typeof req.headers?.['content-type'] === 'string'
        ? req.headers['content-type'].split(';')[0].trim().toLowerCase()
        : ''
      if (contentType !== 'application/json') {
        sendJson(
          res,
          415,
          errorBody('unsupported-media-type', 'Global search requests must use application/json.'),
        )
        return
      }

      const body = await readJsonBody(req, SEARCH_ROUTE_BODY_LIMIT)
      if (controller.signal.aborted) return
      const action = body !== null && typeof body === 'object' && body.action !== undefined
        ? body.action
        : 'search'
      if (action === 'search') {
        const value = await service.search(body, controller.signal)
        if (!controller.signal.aborted) sendJson(res, 200, value)
        return
      }
      if (action === 'resolve') {
        const target = await service.resolve(body, controller.signal)
        if (!controller.signal.aborted) sendJson(res, 200, { target })
        return
      }
      sendJson(res, 400, errorBody('bad-request', 'Unsupported search action.'))
    } catch (error) {
      if (controller.signal.aborted || res?.writableEnded === true || res?.destroyed === true) return
      const failure = publicFailure(error)
      sendJson(res, failure.status, errorBody(failure.code, failure.message))
    } finally {
      res?.off?.('close', onClose)
    }
  }
}
