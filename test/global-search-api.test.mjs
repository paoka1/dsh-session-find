import assert from 'node:assert/strict'
import test from 'node:test'
import {
  GlobalSearchError,
  fetchGlobalSearch,
  normalizeResolveResponse,
  normalizeSearchResponse,
  resolveGlobalTarget,
} from '../src/client/global-search-api.js'

function simpleGroup(overrides = {}) {
  return {
    sessionId: 's-a',
    title: 'Alpha',
    cwd: '/work/alpha',
    archived: false,
    workspaceId: 'w-a',
    workspaceTitle: 'Alpha workspace',
    matches: [
      {
        seq: 10,
        type: 'user/message',
        channel: 'text',
        role: 'user',
        snippet: 'alpha',
        time: 1000,
      },
    ],
    matchCount: 1,
    hasMoreMatches: false,
    ...overrides,
  }
}

function fakeResponse(payload, { ok = true, status = 200, jsonError = null } = {}) {
  return {
    ok,
    status,
    async json() {
      if (jsonError !== null) throw jsonError
      return payload
    },
  }
}

test('search responses normalize to the bounded metadata the view renders', () => {
  const page = normalizeSearchResponse({
    query: 'alpha',
    scopes: ['text'],
    groups: [simpleGroup({ matchCount: 99 })],
    nextCursor: null,
  })
  assert.equal(page.groups.length, 1)
  assert.equal(page.groups[0].matchCount, 1)
  assert.equal(page.groups[0].matches[0].role, 'user')
  assert.equal(page.nextCursor, null)
  assert.equal(normalizeSearchResponse({ groups: [], nextCursor: 'page:8' }).nextCursor, 'page:8')
})

test('malformed search and target responses are rejected as local errors', () => {
  assert.throws(
    () => normalizeSearchResponse({ groups: {}, nextCursor: null }),
    error => error instanceof GlobalSearchError && error.code === 'invalid-response:groups',
  )
  assert.throws(
    () => normalizeSearchResponse({ groups: [simpleGroup({ matches: [{}] })], nextCursor: null }),
    error => error instanceof GlobalSearchError,
  )
  assert.throws(
    () => normalizeSearchResponse({ groups: [simpleGroup({ archived: 'no' })], nextCursor: null }),
    error => error.code === 'invalid-response:group-flags',
  )
  assert.throws(
    () => normalizeSearchResponse({ groups: [], nextCursor: '' }),
    error => error.code === 'invalid-response:cursor',
  )
  assert.throws(
    () => normalizeResolveResponse({ target: { sessionId: 's-a', seq: 1, type: 'user/message' } }),
    error => error instanceof GlobalSearchError,
  )
})

test('target metadata keeps only navigation fields and optional turn, step, call id, and time', () => {
  const target = normalizeResolveResponse({
    target: {
      sessionId: 's-a',
      seq: 17,
      type: 'tool/result',
      channel: 'tool',
      role: 'tool-result',
      time: 1700,
      turn: 2,
      step: 1,
      callId: 'call-17',
      sourceKind: 'tool',
      ignored: 'value',
    },
  })
  assert.deepEqual(target, {
    sessionId: 's-a',
    seq: 17,
    type: 'tool/result',
    channel: 'tool',
    role: 'tool-result',
    time: 1700,
    turn: 2,
    step: 1,
    callId: 'call-17',
    sourceKind: 'tool',
  })
})

test('fetchGlobalSearch posts same-origin JSON with an abort signal and normalizes the page', async () => {
  const controller = new AbortController()
  const captured = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    captured.push({ url, init })
    return fakeResponse({ groups: [simpleGroup()], nextCursor: null })
  }
  try {
    const page = await fetchGlobalSearch({
      query: 'alpha',
      scopes: ['text'],
      includeSessionIds: null,
      excludeSessionIds: [],
      workspaceId: null,
      includeArchived: false,
      cursor: null,
    }, controller.signal)
    assert.equal(page.groups[0].sessionId, 's-a')
    assert.equal(captured.length, 1)
    assert.equal(captured[0].url, '/session-find/search')
    assert.equal(captured[0].init.method, 'POST')
    assert.equal(captured[0].init.credentials, 'same-origin')
    assert.equal(captured[0].init.signal, controller.signal)
    assert.equal(captured[0].init.headers['Content-Type'], 'application/json')
    const body = JSON.parse(captured[0].init.body)
    assert.equal(body.action, 'search')
    assert.equal(body.query, 'alpha')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a target must identify the requested Session and event', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => fakeResponse({
    target: { sessionId: 's-a', seq: 18, type: 'user/message', channel: 'text', role: 'user' },
  })
  try {
    await assert.rejects(resolveGlobalTarget({ sessionId: 's-a', seq: 17 }), error => {
      assert.ok(error instanceof GlobalSearchError)
      assert.equal(error.code, 'invalid-response:target-mismatch')
      return true
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('HTTP, network, aborted, and non-JSON failures keep useful stable codes', async () => {
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async () => fakeResponse(
      { error: { code: 'permission-denied', message: 'no' } },
      { ok: false, status: 403 },
    )
    await assert.rejects(fetchGlobalSearch({ query: 'alpha' }), error => {
      assert.ok(error instanceof GlobalSearchError)
      assert.equal(error.code, 'permission-denied')
      assert.equal(error.status, 403)
      return true
    })

    globalThis.fetch = async () => fakeResponse(null, {
      ok: false,
      status: 503,
      jsonError: new SyntaxError('not JSON'),
    })
    await assert.rejects(fetchGlobalSearch({ query: 'alpha' }), error => {
      assert.equal(error.code, 'search-failed')
      assert.equal(error.status, 503)
      return true
    })

    globalThis.fetch = async () => { throw new TypeError('network down') }
    await assert.rejects(fetchGlobalSearch({ query: 'alpha' }), error => {
      assert.equal(error.code, 'network')
      return true
    })

    globalThis.fetch = async () => { throw new DOMException('aborted', 'AbortError') }
    await assert.rejects(fetchGlobalSearch({ query: 'alpha' }), error => error.name === 'AbortError')
  } finally {
    globalThis.fetch = originalFetch
  }
})
