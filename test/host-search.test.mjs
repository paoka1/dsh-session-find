import assert from 'node:assert/strict'
import test from 'node:test'
import {
  GLOBAL_SEARCH_MATCHES_PER_SESSION,
  GLOBAL_SEARCH_SESSIONS_PER_PAGE,
  HostSearchError,
  createHostSearchService,
  normalizeResolveRequest,
  normalizeSearchRequest,
} from '../src/host/search.js'

/**
 * Build one lightweight Session header.
 * @param id - Session id.
 * @param options - optional cwd/origin.
 * @returns header.
 */
function header(id, options = {}) {
  const value = {
    version: 4,
    id,
    createdAt: 10,
    isSeeded: false,
    ...(options.origin === undefined ? {} : { origin: options.origin }),
  }
  if (options.cwd !== null) value.cwd = options.cwd ?? `/work/${id}`
  return value
}

/**
 * Build one Session Query logical record.
 * @param id - Session id.
 * @param options - visibility and source flags.
 * @returns record.
 */
function record(id, options = {}) {
  return {
    header: header(id, options),
    live: options.live ?? true,
    persisted: options.persisted ?? true,
  }
}

/**
 * Build one Session Query event hit.
 * @param sessionId - owning Session id.
 * @param seq - event sequence.
 * @param type - event type.
 * @param snippet - bounded excerpt.
 * @returns hit.
 */
function hit(sessionId, seq, type, snippet = `snippet ${seq}`) {
  return {
    sessionId,
    seq,
    type,
    time: 1000 + seq,
    surface: type === 'tool/call' ? 'log-only' : 'current',
    snippet,
  }
}

/**
 * Decode the test provider's simple offset cursors.
 * @param cursor - optional page token.
 * @returns starting offset.
 */
function cursorOffset(cursor) {
  if (cursor === undefined || cursor === null) return 0
  const match = /^(?:page|events):(\d+)$/u.exec(cursor)
  if (match === null) throw new Error(`unexpected cursor: ${String(cursor)}`)
  return Number(match[1])
}

/**
 * Create a small Session Query / Workspace Registry double.
 * @param options - records, ranking, events, titles, and failure hooks.
 * @returns services plus call records.
 */
function createFixture(options = {}) {
  const records = options.records ?? []
  const groups = options.groups ?? []
  const eventsBySession = options.eventsBySession ?? new Map()
  const titleBySession = options.titleBySession ?? new Map()
  const workspaces = options.workspaces ?? []
  const archived = options.archived ?? []
  const calls = {
    listSessions: [],
    searchSessions: [],
    searchEvents: [],
    readTitles: [],
    readEvent: [],
  }
  const windows = options.windows ?? new Map()

  const sessionQuery = {
    calls,
    async listSessions(signal) {
      calls.listSessions.push(signal)
      return records
    },
    async searchSessions(request, exec) {
      calls.searchSessions.push({ request, exec })
      if (options.staleCursor !== undefined && request.cursor === options.staleCursor) {
        const error = new Error('cursor is stale')
        error.code = 'SESSION_QUERY_STALE_CURSOR'
        throw error
      }
      let items = groups.map(group => group.hit)
      const idFilter = request.sessionFilters?.find(filter => filter.kind === 'id')
      if (idFilter !== undefined) {
        const requested = new Set(idFilter.values)
        items = items.filter(item => requested.has(String(item.header.id)))
      }
      const start = cursorOffset(request.cursor)
      const limit = request.limit
      const page = items.slice(start, start + limit)
      const next = start + limit < items.length ? `page:${start + limit}` : undefined
      return { items: page, ...(next === undefined ? {} : { nextCursor: next }) }
    },
    async searchEvents(request, exec) {
      calls.searchEvents.push({ request, exec })
      if (options.failSearchEvents?.(request) === true) {
        const error = new Error('session disappeared')
        error.code = 'SESSION_QUERY_SESSION_NOT_FOUND'
        throw error
      }
      let items = eventsBySession.get(String(request.sessionId)) ?? []
      const typeFilter = request.filters?.find(filter => filter.kind === 'type')
      if (typeFilter !== undefined) {
        const requested = new Set(typeFilter.values)
        items = items.filter(item => requested.has(item.type))
      }
      const start = cursorOffset(request.cursor)
      const limit = request.limit
      const page = items.slice(start, start + limit)
      const next = start + limit < items.length ? `events:${start + limit}` : undefined
      return {
        session: records.find(item => item.header.id === request.sessionId)?.header
          ?? header(String(request.sessionId)),
        items: page,
        ...(next === undefined ? {} : { nextCursor: next }),
      }
    },
    async readTitleSnapshots(sessionIds, signal) {
      calls.readTitles.push({ sessionIds, signal })
      if (options.titleError !== undefined) throw options.titleError
      return sessionIds.map((sessionId) => {
        const title = titleBySession.get(sessionId)
        return title === undefined
          ? { sessionId, status: 'rejected', reason: new Error('title unavailable') }
          : {
              sessionId,
              status: 'fulfilled',
              value: {
                session: header(sessionId),
                title: {
                  title,
                  eventSeq: 1,
                  updatedAt: 1,
                  messageSeqs: [],
                  source: { kind: 'fallback' },
                },
              },
            }
      })
    },
    async readEvent(request, signal) {
      calls.readEvent.push({ request, signal })
      const key = `${request.sessionId}:${request.seq}`
      if (windows.has(key)) return windows.get(key)
      const error = new Error('event not found')
      error.code = 'SESSION_QUERY_EVENT_NOT_FOUND'
      throw error
    },
  }

  const workspaceRegistry = {
    archivedSessionIds: archived,
    list() {
      return workspaces
    },
  }
  const service = createHostSearchService({
    getSessionQuery: () => sessionQuery,
    getWorkspaceRegistry: () => workspaceRegistry,
  })

  /**
   * Build a ranked search group for a Session id.
   * @param sessionId - Session id.
   * @param events - matching event hits.
   * @returns provider group.
   */
  const group = (sessionId, events) => {
    const source = records.find(item => item.header.id === sessionId) ?? record(sessionId)
    return {
      hit: {
        header: source.header,
        live: source.live,
        persisted: source.persisted,
        bestMatch: events[0] ?? hit(sessionId, 1, 'user/message'),
      },
    }
  }

  return {
    service,
    sessionQuery,
    workspaceRegistry,
    calls,
    windows,
    group,
  }
}

/**
 * Build a standard ranked fixture.
 * @returns services and expected records.
 */
function standardFixture() {
  const records = [
    record('s-a', { cwd: '/work/alpha' }),
    record('s-b', { cwd: '/work/beta' }),
    record('s-ws2', { cwd: '/work/gamma' }),
    record('s-sub', { cwd: '/work/alpha', origin: 'subagent' }),
    record('s-side', { cwd: '/work/alpha', origin: 'side' }),
    record('s-nocwd', { cwd: null }),
    record('s-gone', { live: false, persisted: false }),
  ]
  const eventsBySession = new Map([
    ['s-a', [
      hit('s-a', 10, 'user/message', 'first alpha'),
      hit('s-a', 11, 'assistant/message', 'second alpha'),
      hit('s-a', 12, 'tool/result', 'tool alpha'),
    ]],
    ['s-b', [hit('s-b', 20, 'user/message', 'beta only archived')]],
    ['s-ws2', [hit('s-ws2', 30, 'assistant/message', 'gamma answer')]],
    ['s-sub', [hit('s-sub', 40, 'user/message', 'subagent alpha')]],
    ['s-side', [hit('s-side', 50, 'user/message', 'side alpha')]],
    ['s-nocwd', [hit('s-nocwd', 60, 'user/message', 'no cwd alpha')]],
    ['s-gone', [hit('s-gone', 70, 'user/message', 'gone alpha')]],
  ])
  const groups = [
    { hit: { header: records[0].header, live: true, persisted: true, bestMatch: hit('s-a', 10, 'user/message') } },
    { hit: { header: records[1].header, live: true, persisted: true, bestMatch: hit('s-b', 20, 'user/message') } },
    { hit: { header: records[2].header, live: true, persisted: true, bestMatch: hit('s-ws2', 30, 'assistant/message') } },
    { hit: { header: records[3].header, live: true, persisted: true, bestMatch: hit('s-sub', 40, 'user/message') } },
    { hit: { header: records[4].header, live: true, persisted: true, bestMatch: hit('s-side', 50, 'user/message') } },
    { hit: { header: records[5].header, live: true, persisted: true, bestMatch: hit('s-nocwd', 60, 'user/message') } },
    { hit: { header: records[6].header, live: false, persisted: false, bestMatch: hit('s-gone', 70, 'user/message') } },
  ]
  const workspaces = [
    { id: 'w-alpha', title: 'Alpha workspace', path: '/work/alpha', sessionIds: ['s-a', 's-sub'] },
    { id: 'w-beta', title: 'Beta workspace', path: '/work/beta', sessionIds: ['s-b', 's-ws2'] },
  ]
  const fixture = createFixture({
    records,
    groups,
    eventsBySession,
    workspaces,
    archived: ['s-b'],
    titleBySession: new Map([
      ['s-a', 'Alpha'],
      ['s-b', 'Beta'],
      ['s-ws2', 'Gamma'],
    ]),
  })
  return { ...fixture, records, groups, eventsBySession }
}

test('normalization trims the query, canonicalizes scopes, and validates limits', () => {
  const normalized = normalizeSearchRequest({
    query: '  alpha beta  ',
    scopes: ['tool', 'text', 'tool'],
    includeSessionIds: ['s-a', 's-a'],
    excludeSessionIds: ['s-b'],
    workspaceId: 'w-alpha',
    includeArchived: true,
    cursor: 'page:8',
  })
  assert.deepEqual(normalized, {
    query: 'alpha beta',
    scopes: ['text', 'tool'],
    includeSessionIds: ['s-a'],
    excludeSessionIds: ['s-b'],
    workspaceId: 'w-alpha',
    includeArchived: true,
    cursor: 'page:8',
  })
  assert.equal(normalizeSearchRequest({ query: 'x' }).includeSessionIds, null)
  assert.equal(normalizeSearchRequest({ query: 'x', includeSessionIds: [] }).includeSessionIds.length, 0)
  assert.equal(normalizeSearchRequest({ query: 'x', includeArchived: false }).includeArchived, false)
  assert.throws(() => normalizeSearchRequest({ query: '   ' }), error => error.code === 'query-required')
  assert.throws(
    () => normalizeSearchRequest({ query: 'x'.repeat(501) }),
    error => error.code === 'query-too-long',
  )
  assert.throws(
    () => normalizeSearchRequest({ query: 'x', scopes: [] }),
    error => error.code === 'scope-required',
  )
  assert.throws(
    () => normalizeSearchRequest({ query: 'x', scopes: ['reasoning'] }),
    error => error.code === 'invalid-scope',
  )
  assert.throws(
    () => normalizeSearchRequest({ query: 'x', includeArchived: 'yes' }),
    error => error.code === 'invalid-filter',
  )
  assert.throws(
    () => normalizeSearchRequest({ query: 'x', cursor: 'x'.repeat(8193) }),
    error => error.code === 'invalid-cursor',
  )
  assert.deepEqual(normalizeResolveRequest({ sessionId: 's-a', seq: 0 }), { sessionId: 's-a', seq: 0 })
  assert.throws(() => normalizeResolveRequest({ sessionId: 's-a', seq: -1 }), error => error.code === 'bad-request')
})

test('search filters visibility, archive state, and Session scope before descending into events', async () => {
  const { service, calls } = standardFixture()
  const result = await service.search({
    query: 'alpha',
    scopes: ['text', 'tool'],
    includeArchived: false,
  })

  assert.deepEqual(result.groups.map(group => group.sessionId), ['s-a', 's-ws2'])
  assert.equal(result.groups[0].title, 'Alpha')
  assert.equal(result.groups[0].workspaceId, 'w-alpha')
  assert.equal(result.groups[0].workspaceTitle, 'Alpha workspace')
  assert.equal(result.groups[0].archived, false)
  assert.equal(result.groups[0].matches.length, 3)
  assert.equal(result.groups[0].matchCount, 3)
  assert.equal(result.groups[1].title, 'Gamma')
  assert.equal(result.groups[1].matchCount, 1)
  assert.equal(result.nextCursor, null)

  const firstRequest = calls.searchSessions[0].request
  assert.deepEqual(firstRequest.eventFilters, [
    { kind: 'type', values: ['user/message', 'assistant/message', 'tool/call', 'tool/result'] },
    { kind: 'surface', values: ['current', 'log-only'] },
  ])
  assert.equal(firstRequest.sessionFilters, undefined)
  assert.equal(firstRequest.limit, GLOBAL_SEARCH_SESSIONS_PER_PAGE)
  assert.deepEqual(calls.searchEvents.map(call => call.request.sessionId), ['s-a', 's-ws2'])
  for (const call of calls.searchEvents) {
    assert.equal(call.request.limit, GLOBAL_SEARCH_MATCHES_PER_SESSION)
    assert.deepEqual(call.request.filters, firstRequest.eventFilters)
  }
  assert.deepEqual(calls.readTitles[0].sessionIds, ['s-a', 's-ws2'])
})

test('workspace and include filters narrow the provider request and exclusion is applied to hits', async () => {
  const { service, calls } = standardFixture()
  const byWorkspace = await service.search({
    query: 'alpha',
    workspaceId: 'w-beta',
    excludeSessionIds: ['s-b'],
  })
  assert.deepEqual(byWorkspace.groups.map(group => group.sessionId), ['s-ws2'])
  assert.equal(calls.searchSessions[0].request.sessionFilters[0].kind, 'id')
  assert.deepEqual(calls.searchSessions[0].request.sessionFilters[0].values, ['s-ws2'])

  const byInclude = await service.search({
    query: 'alpha',
    includeSessionIds: ['s-a', 's-b'],
  })
  assert.deepEqual(byInclude.groups.map(group => group.sessionId), ['s-a'])
  assert.deepEqual(calls.searchSessions[1].request.sessionFilters[0].values, ['s-a'])

  const archived = await service.search({
    query: 'alpha',
    workspaceId: 'w-beta',
    includeArchived: true,
  })
  assert.deepEqual(archived.groups.map(group => group.sessionId), ['s-b', 's-ws2'])
  assert.equal(archived.groups[0].archived, true)
})

test('an empty include filter or unknown workspace returns an empty page without calling the index', async () => {
  const { service, calls } = standardFixture()
  const empty = await service.search({ query: 'alpha', includeSessionIds: [] })
  assert.deepEqual(empty, { query: 'alpha', scopes: ['text'], groups: [], nextCursor: null })
  assert.equal(calls.searchSessions.length, 0)

  const unknown = await service.search({ query: 'alpha', workspaceId: 'w-missing' })
  assert.deepEqual(unknown.groups, [])
  assert.equal(unknown.nextCursor, null)
  assert.equal(calls.searchSessions.length, 0)
})

test('results preserve Session ranking and event order, and page through via the provider cursor', async () => {
  const records = Array.from({ length: 10 }, (_, index) => record(`s-${index}`))
  const eventsBySession = new Map(records.map((item, index) => [
    item.header.id,
    [hit(item.header.id, 1, 'user/message', `first ${index}`), hit(item.header.id, 2, 'assistant/message', `second ${index}`)],
  ]))
  const groups = records.map(item => ({
    hit: { header: item.header, live: true, persisted: true, bestMatch: hit(item.header.id, 1, 'user/message') },
  }))
  const { service } = createFixture({ records, groups, eventsBySession, workspaces: [] })

  const first = await service.search({ query: 'ranking' })
  assert.deepEqual(first.groups.map(group => group.sessionId), records.slice(0, 8).map(item => item.header.id))
  assert.equal(first.groups[0].matches[0].seq, 1)
  assert.equal(first.groups[0].matches[1].seq, 2)
  assert.equal(first.nextCursor, 'page:8')

  const second = await service.search({ query: 'ranking', cursor: first.nextCursor })
  assert.deepEqual(second.groups.map(group => group.sessionId), ['s-8', 's-9'])
  assert.equal(second.nextCursor, null)
})

test('a repeated provider cursor fails instead of looping', async () => {
  const fixture = createFixture({
    records: [record('s-a')],
    groups: [],
    workspaces: [],
  })
  let calls = 0
  fixture.sessionQuery.searchSessions = async () => {
    calls += 1
    return { items: [], nextCursor: 'page:8' }
  }
  await assert.rejects(
    fixture.service.search({ query: 'alpha' }),
    /repeated a continuation cursor/u,
  )
  assert.equal(calls, 2)
})

test('a fully filtered provider page is skipped while the cursor advances', async () => {
  const records = [
    ...Array.from({ length: 8 }, (_, index) => record(`s-archived-${index}`)),
    record('s-visible'),
  ]
  const eventsBySession = new Map([
    ['s-visible', [hit('s-visible', 1, 'user/message', 'visible hit')]],
    ...records.slice(0, 8).map(item => [
      item.header.id,
      [hit(item.header.id, 1, 'user/message', 'archived hit')],
    ]),
  ])
  const groups = [
    ...records.slice(0, 8).map(item => ({
      hit: { header: item.header, live: true, persisted: true, bestMatch: hit(item.header.id, 1, 'user/message') },
    })),
    { hit: { header: records[8].header, live: true, persisted: true, bestMatch: hit('s-visible', 1, 'user/message') } },
  ]
  const { service } = createFixture({
    records,
    groups,
    eventsBySession,
    archived: records.slice(0, 8).map(item => item.header.id),
  })
  const result = await service.search({ query: 'hit' })
  assert.deepEqual(result.groups.map(group => group.sessionId), ['s-visible'])
  assert.equal(result.nextCursor, null)
})

test('per-session matches are bounded, counts are reported, and title failures keep results usable', async () => {
  const records = [record('s-a'), record('s-b')]
  const eventsBySession = new Map([
    ['s-a', Array.from({ length: 10 }, (_, index) => hit('s-a', index + 1, 'user/message', `a ${index}`))],
    ['s-b', [hit('s-b', 1, 'assistant/message', 'b')]],
  ])
  const groups = records.map(item => ({
    hit: { header: item.header, live: true, persisted: true, bestMatch: hit(item.header.id, 1, 'user/message') },
  }))
  const { service } = createFixture({
    records,
    groups,
    eventsBySession,
    titleError: new Error('title batch failed'),
  })

  const result = await service.search({ query: 'a' })
  assert.deepEqual(result.groups[0].matches.map(match => match.seq), [1, 2, 3, 4, 5, 6, 7, 8])
  assert.equal(result.groups[0].matchCount, 8)
  assert.equal(result.groups[0].hasMoreMatches, true)
  assert.equal(result.groups[0].title, null)
  assert.equal(result.groups[1].matchCount, 1)
  assert.equal(result.groups[1].hasMoreMatches, false)
})

test('a Session that disappears during event loading is skipped', async () => {
  const records = [record('s-a'), record('s-b')]
  const groups = records.map(item => ({
    hit: { header: item.header, live: true, persisted: true, bestMatch: hit(item.header.id, 1, 'user/message') },
  }))
  const eventsBySession = new Map([
    ['s-a', [hit('s-a', 1, 'user/message')]],
    ['s-b', [hit('s-b', 1, 'user/message')]],
  ])
  const { service } = createFixture({
    records,
    groups,
    eventsBySession,
    failSearchEvents(request) {
      return request.sessionId === 's-b'
    },
  })
  const result = await service.search({ query: 'a' })
  assert.deepEqual(result.groups.map(group => group.sessionId), ['s-a'])
})

test('the provider receives the canonical event filters for each selected scope', async () => {
  const { service, calls } = standardFixture()
  await service.search({ query: 'alpha', scopes: ['tool'] })
  assert.deepEqual(calls.searchSessions[0].request.eventFilters, [
    { kind: 'type', values: ['tool/call', 'tool/result'] },
    { kind: 'surface', values: ['current', 'log-only'] },
  ])
  await service.search({ query: 'alpha', scopes: ['text'] })
  assert.deepEqual(calls.searchSessions[1].request.eventFilters, [
    { kind: 'type', values: ['user/message', 'assistant/message'] },
    { kind: 'surface', values: ['current', 'log-only'] },
  ])
})

test('cancellation is checked before work and propagates from an in-flight provider failure', async () => {
  const { service, sessionQuery, calls } = standardFixture()
  const preAborted = new AbortController()
  preAborted.abort()
  await assert.rejects(service.search({ query: 'alpha' }, preAborted.signal), error => {
    assert.equal(error.name, 'AbortError')
    return true
  })
  assert.equal(calls.listSessions.length, 0)

  const controller = new AbortController()
  let release
  const ready = new Promise(resolve => { release = resolve })
  const originalSearchEvents = sessionQuery.searchEvents
  sessionQuery.searchEvents = async (request, exec) => {
    calls.searchEvents.push({ request, exec })
    release()
    return new Promise((_, reject) => {
      exec.signal.addEventListener('abort', () => {
        reject(new DOMException('aborted', 'AbortError'))
      }, { once: true })
    })
  }
  const pending = service.search({ query: 'alpha' }, controller.signal)
  await ready
  controller.abort()
  await assert.rejects(pending, error => error.name === 'AbortError')
  sessionQuery.searchEvents = originalSearchEvents
})

test('stale provider cursors and unavailable services keep their machine-readable codes', async () => {
  const staleFixture = createFixture({ records: [record('s-a')], groups: [], staleCursor: 'page:8' })
  await assert.rejects(
    staleFixture.service.search({ query: 'alpha', cursor: 'page:8' }),
    error => error.code === 'SESSION_QUERY_STALE_CURSOR',
  )

  const unavailable = createHostSearchService({
    getSessionQuery: () => undefined,
    getWorkspaceRegistry: () => undefined,
  })
  await assert.rejects(unavailable.search({ query: 'alpha' }), error => {
    assert.ok(error instanceof HostSearchError)
    assert.equal(error.code, 'search-unavailable')
    assert.equal(error.status, 503)
    return true
  })
})

test('resolve returns only navigation metadata and rejects archived or missing targets', async () => {
  const records = [
    record('s-a'),
    record('s-b'),
    record('s-sub', { origin: 'subagent' }),
  ]
  const windows = new Map([
    ['s-a:1', { target: { type: 'assistant/message', seq: 1, time: 1001, data: { turn: 3, step: 2 } } }],
    ['s-a:2', { target: { type: 'tool/call', seq: 2, time: 1002, data: { turn: 3, step: 2, callId: 'call-1' } } }],
    ['s-a:3', {
      target: {
        type: 'tool/result',
        seq: 3,
        time: 1003,
        data: { turn: 3, step: 2, message: { toolCallId: 'call-1', source: { kind: 'tool', callId: 'call-1' } } },
      },
    }],
    ['s-a:4', { target: { type: 'user/message', seq: 4, time: 1004, data: { source: { kind: 'user' } } } }],
    ['s-a:5', { target: { type: 'turn/start', seq: 5, time: 1005, data: { turn: 4, step: 1 } } }],
  ])
  const { service } = createFixture({
    records,
    workspaces: [{ id: 'w', title: 'W', path: '/work', sessionIds: ['s-a'] }],
    archived: ['s-b'],
    windows,
  })

  const assistant = await service.resolve({ sessionId: 's-a', seq: 1 })
  assert.deepEqual(assistant, {
    sessionId: 's-a', seq: 1, type: 'assistant/message', channel: 'text', role: 'assistant',
    time: 1001, turn: 3, step: 2,
  })
  const call = await service.resolve({ sessionId: 's-a', seq: 2 })
  assert.equal(call.callId, 'call-1')
  assert.equal(call.role, 'tool-call')
  const result = await service.resolve({ sessionId: 's-a', seq: 3 })
  assert.equal(result.callId, 'call-1')
  assert.equal(result.role, 'tool-result')
  const user = await service.resolve({ sessionId: 's-a', seq: 4 })
  assert.equal(user.sourceKind, 'user')

  await assert.rejects(service.resolve({ sessionId: 's-a', seq: 5 }), error => error.code === 'match-unavailable')
  await assert.rejects(service.resolve({ sessionId: 's-b', seq: 1 }), error => error.code === 'session-archived')
  await assert.rejects(service.resolve({ sessionId: 's-sub', seq: 1 }), error => error.code === 'session-unavailable')
  await assert.rejects(service.resolve({ sessionId: 's-a', seq: 99 }), error => error.code === 'match-unavailable')
})
