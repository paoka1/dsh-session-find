/**
 * Host search and target-resolution service for global conversation search.
 *
 * The service is deliberately plain ESM with no DSH runtime imports. It reads
 * the corpus through the injected Session Query service and the workspace
 * registry, so the route layer can decide how the caller is authenticated and
 * the unit tests can exercise ranking, filtering, paging, and cancellation
 * with small in-memory doubles.
 */

/** Searchable global scopes, in their canonical order. */
export const GLOBAL_SEARCH_SCOPES = ['text', 'tool']

/** Sessions returned by one Host page. */
export const GLOBAL_SEARCH_SESSIONS_PER_PAGE = 8

/** Matching events retained per Session in one result page. */
export const GLOBAL_SEARCH_MATCHES_PER_SESSION = 8

/** Maximum query length, in UTF-16 code units, matching DSH's own search. */
export const GLOBAL_SEARCH_QUERY_MAX_CHARS = 500

/** Maximum number of explicitly selected Session ids in one filter. */
export const GLOBAL_SEARCH_MAX_SESSION_FILTERS = 500

/** How many provider Session pages one request may consume while filtering. */
const MAX_PROVIDER_PAGES = 3

/** Event types used by each content scope. */
export const GLOBAL_SEARCH_EVENT_TYPES = {
  text: ['user/message', 'assistant/message'],
  tool: ['tool/call', 'tool/result'],
}

/**
 * Current model content plus log-only process events. This admits ordinary
 * messages and tool calls/results while excluding replaced (shadowed) history.
 */
const EVENT_SURFACES = ['current', 'log-only']

/** Public labels for the searchable event types. */
const EVENT_LABELS = {
  'user/message': { channel: 'text', role: 'user' },
  'assistant/message': { channel: 'text', role: 'assistant' },
  'tool/call': { channel: 'tool', role: 'tool-call' },
  'tool/result': { channel: 'tool', role: 'tool-result' },
}

/** Session Query errors that mean one candidate disappeared while paging. */
const SKIPPABLE_SESSION_ERRORS = new Set([
  'SESSION_QUERY_SESSION_NOT_FOUND',
  'SESSION_QUERY_CORRUPT_SESSION',
  'SESSION_QUERY_SOURCE_CONFLICT',
])

/** Stable failures the HTTP layer can turn into public responses. */
export class HostSearchError extends Error {
  /**
   * @param code - stable machine-routable code.
   * @param status - HTTP status to return.
   * @param message - caller-safe explanation with no query or message text.
   */
  constructor(code, status, message) {
    super(message)
    this.name = 'HostSearchError'
    this.code = code
    this.status = status
  }
}

/**
 * Throw the platform abort error when a signal is already cancelled.
 * @param signal - optional cancellation signal.
 * @returns nothing.
 */
export function throwIfAborted(signal) {
  if (signal?.aborted !== true) return
  if (typeof DOMException === 'function') {
    throw new DOMException('The operation was aborted', 'AbortError')
  }
  const error = new Error('The operation was aborted')
  error.name = 'AbortError'
  throw error
}

/**
 * Exec context accepted by Session Query search methods.
 * @param signal - optional cancellation signal.
 * @returns a fresh exec context, or an empty object.
 */
function execContext(signal) {
  return signal === undefined ? {} : { signal }
}

/**
 * Validate one list of Session ids.
 * @param value - raw field value.
 * @param field - public field name used only in the error message.
 * @param allowNull - whether absent means "not supplied" (null) rather than empty.
 * @returns normalized ids, or null when absent and allowed.
 */
function normalizeSessionIds(value, field, allowNull) {
  if (value === undefined || value === null) {
    return allowNull ? null : []
  }
  if (!Array.isArray(value)) {
    throw new HostSearchError('invalid-filter', 400, `${field} must be an array of Session ids.`)
  }
  if (value.length > GLOBAL_SEARCH_MAX_SESSION_FILTERS) {
    throw new HostSearchError(
      'invalid-filter',
      400,
      `${field} may contain at most ${GLOBAL_SEARCH_MAX_SESSION_FILTERS} Session ids.`,
    )
  }
  const ids = []
  const seen = new Set()
  for (const item of value) {
    if (typeof item !== 'string' || item.length === 0 || item.length > 256) {
      throw new HostSearchError('invalid-filter', 400, `${field} contains an invalid Session id.`)
    }
    if (!seen.has(item)) {
      seen.add(item)
      ids.push(item)
    }
  }
  return ids
}

/**
 * Normalize a global-search request body.
 * @param raw - parsed JSON body.
 * @returns validated request with canonical scope and filter ordering.
 */
export function normalizeSearchRequest(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new HostSearchError('bad-request', 400, 'The search request must be a JSON object.')
  }

  if (typeof raw.query !== 'string') {
    throw new HostSearchError('query-required', 400, 'Enter a search query.')
  }
  const query = raw.query.trim()
  if (query.length === 0) {
    throw new HostSearchError('query-required', 400, 'Enter a search query.')
  }
  if (query.length > GLOBAL_SEARCH_QUERY_MAX_CHARS) {
    throw new HostSearchError(
      'query-too-long',
      400,
      `Search queries may contain at most ${GLOBAL_SEARCH_QUERY_MAX_CHARS} characters.`,
    )
  }
  if (query.includes('\0')) {
    throw new HostSearchError('invalid-query', 400, 'Search query is not valid.')
  }

  const requestedScopes = raw.scopes === undefined ? ['text'] : raw.scopes
  if (!Array.isArray(requestedScopes)) {
    throw new HostSearchError('invalid-scope', 400, 'Search scopes must be an array.')
  }
  for (const scope of requestedScopes) {
    if (typeof scope !== 'string' || !GLOBAL_SEARCH_SCOPES.includes(scope)) {
      throw new HostSearchError('invalid-scope', 400, 'Search scope is not recognized.')
    }
  }
  const scopes = GLOBAL_SEARCH_SCOPES.filter(scope => requestedScopes.includes(scope))
  if (scopes.length === 0) {
    throw new HostSearchError('scope-required', 400, 'Select at least one search scope.')
  }

  const includeSessionIds = normalizeSessionIds(raw.includeSessionIds, 'includeSessionIds', true)
  const excludeSessionIds = normalizeSessionIds(raw.excludeSessionIds, 'excludeSessionIds', false) ?? []

  let workspaceId = null
  if (raw.workspaceId !== undefined && raw.workspaceId !== null) {
    if (typeof raw.workspaceId !== 'string' || raw.workspaceId.length === 0 || raw.workspaceId.length > 256) {
      throw new HostSearchError('invalid-filter', 400, 'Workspace filter is not valid.')
    }
    workspaceId = raw.workspaceId
  }

  if (raw.includeArchived !== undefined && typeof raw.includeArchived !== 'boolean') {
    throw new HostSearchError('invalid-filter', 400, 'includeArchived must be a boolean.')
  }
  const includeArchived = raw.includeArchived === true

  let cursor = null
  if (raw.cursor !== undefined && raw.cursor !== null && raw.cursor !== '') {
    if (typeof raw.cursor !== 'string' || raw.cursor.length > 8192 || raw.cursor.includes('\0')) {
      throw new HostSearchError('invalid-cursor', 400, 'Search page is not valid.')
    }
    cursor = raw.cursor
  }

  return {
    query,
    scopes,
    includeSessionIds,
    excludeSessionIds,
    workspaceId,
    includeArchived,
    cursor,
  }
}

/**
 * Normalize a target-resolution request.
 * @param raw - parsed JSON body.
 * @returns validated Session/sequence pair.
 */
export function normalizeResolveRequest(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new HostSearchError('bad-request', 400, 'The request must be a JSON object.')
  }
  if (typeof raw.sessionId !== 'string' || raw.sessionId.length === 0 || raw.sessionId.length > 256) {
    throw new HostSearchError('bad-request', 400, 'A Session id is required.')
  }
  if (!Number.isSafeInteger(raw.seq) || raw.seq < 0) {
    throw new HostSearchError('bad-request', 400, 'A message sequence is required.')
  }
  return { sessionId: raw.sessionId, seq: raw.seq }
}

/**
 * Whether a logical record is one of the ordinary visible conversations that
 * global search may return. Subagent children and side conversations are not
 * sidebar rows, matching DSH's own session search surface.
 * @param record - Session Query record.
 * @returns whether the record is visible to global search.
 */
function isVisibleRecord(record) {
  if (record === null || record === undefined) return false
  const header = record.header
  if (header === null || header === undefined) return false
  if (!(record.live === true || record.persisted === true)) return false
  if (header.cwd === undefined) return false
  if (header.origin === 'subagent' || header.origin === 'side') return false
  return true
}

/**
 * Read the services required by one operation.
 * @param dependencies - getters supplied by the Host plugin.
 * @returns resolved services.
 */
function requireServices(dependencies) {
  const sessionQuery = dependencies.getSessionQuery()
  if (sessionQuery === undefined || sessionQuery === null) {
    throw new HostSearchError(
      'search-unavailable',
      503,
      'Session search is not available in this DeepSeek Harness deployment.',
    )
  }
  const workspaceRegistry = dependencies.getWorkspaceRegistry()
  if (workspaceRegistry === undefined || workspaceRegistry === null) {
    throw new HostSearchError(
      'search-unavailable',
      503,
      'Workspace and archive state are not available in this DeepSeek Harness deployment.',
    )
  }
  return { sessionQuery, workspaceRegistry }
}

/**
 * Build the event metadata filters for the selected scopes.
 * @param scopes - canonical selected scopes.
 * @returns provider event filters.
 */
function eventFiltersFor(scopes) {
  const types = []
  for (const scope of scopes) {
    for (const type of GLOBAL_SEARCH_EVENT_TYPES[scope]) {
      if (!types.includes(type)) types.push(type)
    }
  }
  return [
    { kind: 'type', values: types },
    { kind: 'surface', values: EVENT_SURFACES },
  ]
}

/**
 * Map one Session Query event hit to the bounded result metadata sent to the
 * browser. Unknown merged event types are ignored.
 * @param hit - provider event hit.
 * @returns public match metadata, or null.
 */
function mapEventHit(hit) {
  const label = hit !== null && hit !== undefined ? EVENT_LABELS[hit.type] : undefined
  if (label === undefined) return null
  return {
    seq: hit.seq,
    type: hit.type,
    channel: label.channel,
    role: label.role,
    snippet: typeof hit.snippet === 'string' ? hit.snippet : '',
    time: hit.time,
  }
}

/**
 * Whether a per-Session failure means that candidate is gone rather than that
 * the whole search failed.
 * @param error - thrown provider error.
 * @returns whether the candidate should be skipped.
 */
function isGoneSessionError(error) {
  return error !== null
    && typeof error === 'object'
    && typeof error.code === 'string'
    && SKIPPABLE_SESSION_ERRORS.has(error.code)
}

/**
 * Read batch titles without making an otherwise useful search fail.
 * @param sessionQuery - Session Query service.
 * @param groups - result groups being returned.
 * @param signal - cancellation signal.
 * @returns map of Session id to display title.
 */
async function readTitles(sessionQuery, groups, signal) {
  const titles = new Map()
  if (groups.length === 0 || typeof sessionQuery.readTitleSnapshots !== 'function') return titles
  const ids = []
  for (const group of groups) {
    if (!ids.includes(group.sessionId)) ids.push(group.sessionId)
  }
  try {
    const results = await sessionQuery.readTitleSnapshots(ids, signal)
    if (!Array.isArray(results)) return titles
    for (const result of results) {
      if (result?.status !== 'fulfilled') continue
      const title = result.value?.title?.title
      if (typeof title === 'string' && title.trim().length > 0) {
        titles.set(String(result.sessionId), title)
      }
    }
  } catch (error) {
    throwIfAborted(signal)
    if (error?.name === 'AbortError' || isGoneSessionError(error)) return titles
    // A title is metadata, not the search result itself. Keep the matches.
  }
  return titles
}

/**
 * Resolve target metadata for opening one search hit.
 * @param event - durable target event.
 * @param sessionId - public Session id.
 * @returns metadata the Client needs to find the corresponding Chat node.
 */
function targetMetadata(event, sessionId) {
  const label = EVENT_LABELS[event.type]
  if (label === undefined) return null
  const target = {
    sessionId,
    seq: event.seq,
    type: event.type,
    channel: label.channel,
    role: label.role,
    time: event.time,
  }
  if (event.type === 'assistant/message') {
    target.turn = event.data.turn
    target.step = event.data.step
  } else if (event.type === 'tool/call') {
    target.turn = event.data.turn
    target.step = event.data.step
    target.callId = String(event.data.callId)
  } else if (event.type === 'tool/result') {
    target.turn = event.data.turn
    target.step = event.data.step
    const callId = event.data.message?.toolCallId ?? event.data.message?.source?.callId
    if (callId !== undefined && callId !== null) target.callId = String(callId)
  } else if (event.type === 'user/message') {
    if (typeof event.data?.source?.kind === 'string') target.sourceKind = event.data.source.kind
  }
  return target
}

/**
 * Create the Host global-search service.
 * @param dependencies - getters for the live Session Query and Workspace Registry services.
 * @returns search and target-resolution methods.
 */
export function createHostSearchService(dependencies) {
  /**
   * Search visible Sessions and return one bounded, grouped page.
   * @param rawRequest - untrusted parsed request body.
   * @param signal - request cancellation.
   * @returns grouped page metadata.
   */
  async function search(rawRequest, signal) {
    const input = normalizeSearchRequest(rawRequest)
    const { sessionQuery, workspaceRegistry } = requireServices(dependencies)
    throwIfAborted(signal)

    const records = await sessionQuery.listSessions(signal)
    throwIfAborted(signal)
    const visible = new Map()
    for (const record of Array.isArray(records) ? records : []) {
      if (isVisibleRecord(record)) visible.set(String(record.header.id), record)
    }

    const archived = new Set(
      Array.from(workspaceRegistry.archivedSessionIds ?? [], sessionId => String(sessionId)),
    )
    const listedWorkspaces = workspaceRegistry.list()
    const workspaces = Array.isArray(listedWorkspaces) ? listedWorkspaces : []
    const workspaceBySession = new Map()
    for (const workspace of workspaces) {
      for (const sessionId of workspace.sessionIds ?? []) {
        const id = String(sessionId)
        if (visible.has(id) && !workspaceBySession.has(id)) workspaceBySession.set(id, workspace)
      }
    }

    let allowed = new Set(visible.keys())
    if (input.workspaceId !== null) {
      const workspace = workspaces.find(candidate => String(candidate.id) === input.workspaceId)
      if (workspace === undefined) {
        return { query: input.query, scopes: input.scopes, groups: [], nextCursor: null }
      }
      allowed = new Set(
        Array.from(workspace.sessionIds ?? [], sessionId => String(sessionId))
          .filter(sessionId => visible.has(sessionId)),
      )
    }
    if (input.includeSessionIds !== null) {
      const include = new Set(input.includeSessionIds)
      allowed = new Set(Array.from(allowed).filter(sessionId => include.has(sessionId)))
    }
    for (const sessionId of input.excludeSessionIds) allowed.delete(sessionId)
    if (!input.includeArchived) {
      for (const sessionId of archived) allowed.delete(sessionId)
    }

    if (allowed.size === 0) {
      return { query: input.query, scopes: input.scopes, groups: [], nextCursor: null }
    }

    const eventFilters = eventFiltersFor(input.scopes)
    // Inclusion filters are narrow and worth sending to the index; visibility,
    // archive, and exclusion filters are applied against its ranked pages.
    const sessionFilters = input.workspaceId !== null || input.includeSessionIds !== null
      ? [{ kind: 'id', values: Array.from(allowed).sort() }]
      : undefined
    let cursor = input.cursor
    let nextCursor = null
    let selectedGroups = []
    const seenCursors = new Set(cursor === null ? [] : [cursor])

    for (let pageIndex = 0; pageIndex < MAX_PROVIDER_PAGES; pageIndex += 1) {
      const page = await sessionQuery.searchSessions({
        query: input.query,
        ...(sessionFilters === undefined ? {} : { sessionFilters }),
        eventFilters,
        limit: GLOBAL_SEARCH_SESSIONS_PER_PAGE,
        ...(cursor === null ? {} : { cursor }),
      }, execContext(signal))
      throwIfAborted(signal)
      const providerCursor = page?.nextCursor
      if (providerCursor !== undefined && providerCursor !== null) {
        if (seenCursors.has(providerCursor)) {
          throw new Error('session search provider repeated a continuation cursor')
        }
        seenCursors.add(providerCursor)
      }
      nextCursor = providerCursor === undefined || providerCursor === null ? null : providerCursor

      const pageGroups = []
      for (const hit of Array.isArray(page?.items) ? page.items : []) {
        const sessionId = String(hit?.header?.id ?? '')
        if (sessionId.length === 0 || !allowed.has(sessionId)) continue
        if (!(hit.live === true || hit.persisted === true)) continue

        let eventPage
        try {
          eventPage = await sessionQuery.searchEvents({
            sessionId: hit.header.id,
            query: input.query,
            filters: eventFilters,
            limit: GLOBAL_SEARCH_MATCHES_PER_SESSION,
          }, execContext(signal))
        } catch (error) {
          throwIfAborted(signal)
          if (isGoneSessionError(error)) continue
          throw error
        }
        throwIfAborted(signal)

        const matches = []
        for (const eventHit of Array.isArray(eventPage?.items) ? eventPage.items : []) {
          const mapped = mapEventHit(eventHit)
          if (mapped !== null) matches.push(mapped)
        }
        if (matches.length === 0 && hit.bestMatch !== undefined) {
          const mapped = mapEventHit(hit.bestMatch)
          if (mapped !== null) matches.push(mapped)
        }
        if (matches.length === 0) continue

        const workspace = workspaceBySession.get(sessionId)
        pageGroups.push({
          sessionId,
          header: hit.header,
          workspace,
          archived: archived.has(sessionId),
          matches,
          hasMoreMatches: eventPage?.nextCursor !== undefined,
        })
      }

      if (pageGroups.length > 0) {
        selectedGroups = pageGroups
        break
      }
      if (nextCursor === null) break
      cursor = nextCursor
    }

    const titles = await readTitles(sessionQuery, selectedGroups, signal)
    throwIfAborted(signal)
    return {
      query: input.query,
      scopes: input.scopes,
      groups: selectedGroups.map(group => ({
        sessionId: group.sessionId,
        title: titles.get(group.sessionId) ?? null,
        cwd: group.header.cwd ?? null,
        archived: group.archived,
        workspaceId: group.workspace === undefined ? null : String(group.workspace.id),
        workspaceTitle: group.workspace === undefined ? null : group.workspace.title,
        matches: group.matches,
        matchCount: group.matches.length,
        hasMoreMatches: group.hasMoreMatches,
      })),
      nextCursor,
    }
  }

  /**
   * Resolve one search hit to the metadata needed to reveal its Chat node.
   * @param rawRequest - untrusted target request.
   * @param signal - request cancellation.
   * @returns target metadata.
   */
  async function resolve(rawRequest, signal) {
    const input = normalizeResolveRequest(rawRequest)
    const { sessionQuery, workspaceRegistry } = requireServices(dependencies)
    throwIfAborted(signal)

    const records = await sessionQuery.listSessions(signal)
    throwIfAborted(signal)
    const record = (Array.isArray(records) ? records : [])
      .find(candidate => String(candidate?.header?.id) === input.sessionId)
    if (record === undefined || !isVisibleRecord(record)) {
      throw new HostSearchError('session-unavailable', 404, 'This conversation is no longer available.')
    }
    const archived = new Set(
      Array.from(workspaceRegistry.archivedSessionIds ?? [], sessionId => String(sessionId)),
    )
    if (archived.has(input.sessionId)) {
      throw new HostSearchError('session-archived', 409, 'Archived conversations cannot be opened.')
    }

    let window
    try {
      window = await sessionQuery.readEvent({
        sessionId: input.sessionId,
        seq: input.seq,
        before: 0,
        after: 0,
      }, signal)
    } catch (error) {
      throwIfAborted(signal)
      if (error?.code === 'SESSION_QUERY_EVENT_NOT_FOUND'
        || error?.code === 'SESSION_QUERY_SESSION_NOT_FOUND'
        || error?.code === 'SESSION_QUERY_CORRUPT_SESSION') {
        throw new HostSearchError('match-unavailable', 404, 'This message is no longer available.')
      }
      throw error
    }
    throwIfAborted(signal)
    const target = targetMetadata(window?.target, input.sessionId)
    if (target === null) {
      throw new HostSearchError('match-unavailable', 404, 'This message is not a searchable message.')
    }
    return target
  }

  return { search, resolve }
}
