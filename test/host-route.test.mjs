import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import test from 'node:test'
import { apply as applyHost } from '../index.js'
import { SEARCH_ROUTE_BODY_LIMIT, SEARCH_ROUTE_PATH, createSearchRoute } from '../src/host/route.js'

/**
 * Build one request stream with Node-like method and headers.
 * @param body - JSON value, or raw string when `raw` is true.
 * @param options - method, content type, and raw-body switch.
 * @returns request double.
 */
function request(body, options = {}) {
  const payload = options.raw === true ? body : JSON.stringify(body)
  const req = Readable.from([Buffer.from(payload)])
  req.method = options.method ?? 'POST'
  req.headers = options.contentType === null
    ? {}
    : { 'content-type': options.contentType ?? 'application/json; charset=utf-8' }
  return req
}

/**
 * Build a response double that captures one JSON reply.
 * @returns response double.
 */
function response() {
  const res = new EventEmitter()
  res.statusCode = 200
  res.headers = new Map()
  res.body = null
  res.writableEnded = false
  res.destroyed = false
  res.setHeader = (name, value) => { res.headers.set(name.toLowerCase(), String(value)) }
  res.end = (chunk) => {
    if (chunk !== undefined) res.body = Buffer.from(chunk).toString('utf8')
    res.writableEnded = true
    res.emit('close')
  }
  res.json = () => JSON.parse(res.body)
  return res
}

/**
 * Create a minimal owner-authenticated route fixture.
 * @param options - failure flags and custom target.
 * @returns handler, services, and captured calls.
 */
function fixture(options = {}) {
  const calls = { listSessions: 0, searchSessions: 0, searchEvents: 0, readEvent: 0 }
  const header = { version: 4, id: 's-a', createdAt: 1, isSeeded: false, cwd: '/work/alpha' }
  const record = { header, live: true, persisted: true }
  const event = {
    sessionId: 's-a',
    seq: 4,
    type: 'assistant/message',
    time: 44,
    surface: 'current',
    snippet: 'alpha answer',
  }
  const sessionQuery = {
    async listSessions() {
      calls.listSessions += 1
      return [record]
    },
    async searchSessions(request) {
      calls.searchSessions += 1
      if (options.staleCursor === true) {
        const error = new Error('stale')
        error.code = 'SESSION_QUERY_STALE_CURSOR'
        throw error
      }
      if (options.searchDisabled === true) {
        const error = new Error('disabled')
        error.code = 'SESSION_QUERY_SEARCH_DISABLED'
        throw error
      }
      return {
        items: [{
          header,
          live: true,
          persisted: true,
          bestMatch: event,
        }],
      }
    },
    async searchEvents() {
      calls.searchEvents += 1
      return { session: header, items: [event] }
    },
    async readTitleSnapshots(sessionIds) {
      return sessionIds.map(sessionId => ({
        sessionId,
        status: 'fulfilled',
        value: { session: header, title: { title: 'Alpha', eventSeq: 1, updatedAt: 1, messageSeqs: [], source: { kind: 'fallback' } } },
      }))
    },
    async readEvent() {
      calls.readEvent += 1
      return {
        target: {
          type: 'assistant/message',
          seq: 4,
          time: 44,
          data: { turn: 2, step: 1 },
        },
      }
    },
  }
  const workspaceRegistry = { archivedSessionIds: [], list: () => [] }
  const handler = createSearchRoute({
    getSessionQuery: () => options.noQuery === true ? undefined : sessionQuery,
    getWorkspaceRegistry: () => options.noWorkspace === true ? undefined : workspaceRegistry,
  })
  return { handler, calls }
}

const owner = { principal: { kind: 'owner' } }

async function send(handler, body, options = {}) {
  const res = response()
  await handler(
    request(body, { ...options.request, method: options.method }),
    res,
    options.peer === 'none' ? undefined : options.peer ?? owner,
  )
  return res
}

test('the Host entry registers the exact authenticated route through the WebServer service', () => {
  const registrations = []
  const ctx = {
    get: () => undefined,
    inject(names, callback) {
      assert.deepEqual(names, ['webServer'])
      callback({
        effect(fn) {
          const dispose = fn()
          assert.equal(typeof dispose, 'function')
          dispose()
        },
        webServer: {
          register(route) {
            registrations.push(route)
            return () => {}
          },
        },
      })
    },
  }
  applyHost(ctx)
  assert.equal(registrations.length, 1)
  assert.equal(registrations[0].kind, 'exact')
  assert.equal(registrations[0].path, SEARCH_ROUTE_PATH)
  assert.equal(registrations[0].auth, 'required')
  assert.equal(typeof registrations[0].handler, 'function')
})

test('a search request returns grouped metadata and titles to the owner', async () => {
  const { handler, calls } = fixture()
  const res = await send(handler, {
    action: 'search',
    query: 'alpha',
    scopes: ['text'],
  })
  assert.equal(res.statusCode, 200)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.match(res.headers.get('content-type'), /^application\/json/u)
  const body = res.json()
  assert.equal(body.query, 'alpha')
  assert.deepEqual(body.scopes, ['text'])
  assert.equal(body.groups.length, 1)
  assert.equal(body.groups[0].sessionId, 's-a')
  assert.equal(body.groups[0].title, 'Alpha')
  assert.equal(body.groups[0].matchCount, 1)
  assert.equal(body.groups[0].matches[0].role, 'assistant')
  assert.equal(body.nextCursor, null)
  assert.equal(calls.searchSessions, 1)
  assert.equal(calls.searchEvents, 1)
})

test('the route rejects unauthenticated and non-owner callers before reading a body', async () => {
  const unauthenticated = await send(fixture().handler, { query: 'alpha' }, { peer: 'none' })
  assert.equal(unauthenticated.statusCode, 401)
  assert.equal(unauthenticated.json().error.code, 'unauthenticated')

  const nonOwner = await send(
    fixture().handler,
    { query: 'alpha' },
    { peer: { principal: { kind: 'guest' } } },
  )
  assert.equal(nonOwner.statusCode, 403)
  assert.equal(nonOwner.json().error.code, 'permission-denied')
})

test('the route requires POST, JSON, and a bounded parseable body', async () => {
  const missingMethod = await send(fixture().handler, { query: 'alpha' }, { method: 'GET' })
  assert.equal(missingMethod.statusCode, 405)
  assert.equal(missingMethod.headers.get('allow'), 'POST')

  const wrongType = await send(fixture().handler, { query: 'alpha' }, {
    request: { contentType: 'text/plain' },
  })
  assert.equal(wrongType.statusCode, 415)
  assert.equal(wrongType.json().error.code, 'unsupported-media-type')

  const malformed = await send(fixture().handler, '{', { request: { raw: true } })
  assert.equal(malformed.statusCode, 400)
  assert.equal(malformed.json().error.code, 'invalid-json')

  const tooLarge = await send(
    fixture().handler,
    'x'.repeat(SEARCH_ROUTE_BODY_LIMIT + 1),
    { request: { raw: true } },
  )
  assert.equal(tooLarge.statusCode, 413)
  assert.equal(tooLarge.json().error.code, 'payload-too-large')

  const unsupported = await send(fixture().handler, { action: 'remove', query: 'alpha' })
  assert.equal(unsupported.statusCode, 400)
  assert.equal(unsupported.json().error.code, 'bad-request')
})

test('provider and service failures map to stable public codes', async () => {
  const missing = await send(fixture({ noQuery: true }).handler, { query: 'alpha' })
  assert.equal(missing.statusCode, 503)
  assert.equal(missing.json().error.code, 'search-unavailable')

  const missingWorkspace = await send(fixture({ noWorkspace: true }).handler, { query: 'alpha' })
  assert.equal(missingWorkspace.statusCode, 503)
  assert.equal(missingWorkspace.json().error.code, 'search-unavailable')

  const stale = await send(fixture({ staleCursor: true }).handler, { query: 'alpha', cursor: 'page:8' })
  assert.equal(stale.statusCode, 409)
  assert.equal(stale.json().error.code, 'cursor-expired')

  const disabled = await send(fixture({ searchDisabled: true }).handler, { query: 'alpha' })
  assert.equal(disabled.statusCode, 503)
  assert.equal(disabled.json().error.code, 'search-unavailable')
})

test('resolve returns only the metadata needed to reveal a Chat node', async () => {
  const { handler, calls } = fixture()
  const res = await send(handler, { action: 'resolve', sessionId: 's-a', seq: 4 })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json().target, {
    sessionId: 's-a',
    seq: 4,
    type: 'assistant/message',
    channel: 'text',
    role: 'assistant',
    time: 44,
    turn: 2,
    step: 1,
  })
  assert.equal(calls.readEvent, 1)
})
