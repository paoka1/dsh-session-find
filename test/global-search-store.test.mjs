import assert from 'node:assert/strict'
import test from 'node:test'
import { GlobalSearchError } from '../src/client/global-search-api.js'
import { createGlobalSearchStore } from '../src/client/global-search-store.js'

function page(sessionIds, nextCursor = null) {
  return {
    groups: sessionIds.map((sessionId, index) => ({
      sessionId,
      title: sessionId,
      cwd: null,
      archived: false,
      workspaceId: null,
      workspaceTitle: null,
      matches: [{
        seq: index + 1,
        type: 'user/message',
        channel: 'text',
        role: 'user',
        snippet: sessionId,
        time: index,
      }],
      matchCount: 1,
      hasMoreMatches: false,
    })),
    nextCursor,
  }
}

test('the initial view is empty, text-scoped, unfiltered, and focusable on request', async () => {
  const store = createGlobalSearchStore({ debounceMs: 0, search: async () => page([]) })
  const initial = store.getSnapshot()
  assert.equal(initial.query, '')
  assert.deepEqual(initial.scopes, ['text'])
  assert.deepEqual(initial.filters, {
    workspaceId: null,
    includeArchived: false,
    includeSessionIds: [],
    excludeSessionIds: [],
  })
  assert.equal(initial.status, 'idle')
  assert.equal(initial.error, null)
  assert.deepEqual(initial.groups, [])
  assert.equal(initial.focusPending, false)
  store.requestFocus()
  assert.equal(store.getSnapshot().focusPending, true)
  store.consumeFocus()
  assert.equal(store.getSnapshot().focusPending, false)
})

test('a query starts a trimmed, request-ordered search and clearing the query discards it', async () => {
  const calls = []
  const store = createGlobalSearchStore({
    debounceMs: 0,
    async search(request) {
      calls.push(request)
      return page(['s-a'], null)
    },
  })
  const pending = store.setQuery('  alpha  ')
  assert.equal(store.getSnapshot().status, 'loading')
  assert.deepEqual(store.getSnapshot().groups, [])
  await pending
  assert.equal(calls.length, 1)
  assert.equal(calls[0].query, 'alpha')
  assert.deepEqual(calls[0].scopes, ['text'])
  assert.equal(calls[0].includeSessionIds, null)
  assert.deepEqual(calls[0].excludeSessionIds, [])
  assert.equal(calls[0].workspaceId, null)
  assert.equal(calls[0].includeArchived, false)
  assert.equal(store.getSnapshot().status, 'ready')
  assert.deepEqual(store.getSnapshot().groups.map(group => group.sessionId), ['s-a'])
  assert.equal(store.getSnapshot().query, '  alpha  ')
  assert.equal(store.getSnapshot().resultQuery, 'alpha')

  await store.setQuery('')
  assert.equal(store.getSnapshot().status, 'idle')
  assert.deepEqual(store.getSnapshot().groups, [])
  assert.equal(store.getSnapshot().nextCursor, null)
  assert.equal(calls.length, 1)
})

test('scope changes search immediately and removing every scope stops with a clear state', async () => {
  const calls = []
  const store = createGlobalSearchStore({
    debounceMs: 0,
    async search(request) {
      calls.push(request)
      return page([])
    },
  })
  await store.setQuery('alpha')
  assert.deepEqual(calls.at(-1).scopes, ['text'])
  await store.toggleScope('tool')
  assert.deepEqual(store.getSnapshot().scopes, ['text', 'tool'])
  assert.deepEqual(calls.at(-1).scopes, ['text', 'tool'])
  await store.toggleScope('text')
  assert.deepEqual(store.getSnapshot().scopes, ['tool'])
  assert.deepEqual(calls.at(-1).scopes, ['tool'])
  const before = calls.length
  await store.toggleScope('tool')
  assert.deepEqual(store.getSnapshot().scopes, [])
  assert.equal(store.getSnapshot().status, 'idle')
  assert.equal(calls.length, before)
})

test('workspace changes prune stale Session filters, sort ids, and search when a query exists', async () => {
  const calls = []
  const store = createGlobalSearchStore({
    debounceMs: 0,
    async search(request) {
      calls.push(request)
      return page([])
    },
  })
  await store.toggleIncludeSession('s-b')
  await store.toggleIncludeSession('s-a')
  await store.toggleExcludeSession('s-c')
  assert.equal(calls.length, 0)
  assert.deepEqual(store.getSnapshot().filters.includeSessionIds, ['s-b', 's-a'])

  await store.setQuery('alpha')
  assert.deepEqual(calls.at(-1).includeSessionIds, ['s-a', 's-b'])
  assert.deepEqual(calls.at(-1).excludeSessionIds, ['s-c'])

  await store.setWorkspace('w-beta', ['s-a', 's-c'])
  assert.deepEqual(store.getSnapshot().filters.includeSessionIds, ['s-a'])
  assert.deepEqual(store.getSnapshot().filters.excludeSessionIds, ['s-c'])
  assert.equal(calls.at(-1).workspaceId, 'w-beta')

  await store.toggleExcludeSession('s-a')
  assert.deepEqual(calls.at(-1).includeSessionIds, null)
  assert.deepEqual(calls.at(-1).excludeSessionIds, ['s-a', 's-c'])

  await store.setIncludeArchived(true)
  assert.equal(calls.at(-1).includeArchived, true)
  await store.clearFilters()
  assert.equal(calls.at(-1).workspaceId, null)
  assert.equal(calls.at(-1).includeArchived, false)
  assert.equal(calls.at(-1).includeSessionIds, null)
  assert.deepEqual(calls.at(-1).excludeSessionIds, [])
})

test('load more appends new Sessions, skips duplicate groups, and uses the returned cursor', async () => {
  const calls = []
  const store = createGlobalSearchStore({
    debounceMs: 0,
    async search(request) {
      calls.push(request)
      if (request.cursor === null) return page(['s-a'], 'page:8')
      return page(['s-b', 's-a'], null)
    },
  })
  await store.setQuery('alpha')
  const pending = store.loadMore()
  assert.equal(store.getSnapshot().status, 'loadingMore')
  await pending
  const ready = store.getSnapshot()
  assert.equal(ready.status, 'ready')
  assert.deepEqual(ready.groups.map(group => group.sessionId), ['s-a', 's-b'])
  assert.equal(ready.nextCursor, null)
  assert.equal(calls.at(-1).cursor, 'page:8')
  const before = calls.length
  await store.loadMore()
  assert.equal(calls.length, before)
})

test('a continuation failure keeps loaded results, can be dismissed, and can be retried', async () => {
  let fail = true
  const store = createGlobalSearchStore({
    debounceMs: 0,
    async search(request) {
      if (request.cursor === null) return page(['s-a'], 'page:8')
      if (fail) throw new GlobalSearchError('network')
      return page(['s-b'], null)
    },
  })
  await store.setQuery('alpha')
  await store.loadMore()
  let snapshot = store.getSnapshot()
  assert.equal(snapshot.status, 'ready')
  assert.deepEqual(snapshot.groups.map(group => group.sessionId), ['s-a'])
  assert.equal(snapshot.errorPhase, 'loadMore')
  assert.equal(snapshot.error.code, 'network')
  store.dismissError()
  snapshot = store.getSnapshot()
  assert.equal(snapshot.error, null)
  assert.equal(snapshot.errorPhase, null)
  fail = false
  await store.retryLoadMore()
  snapshot = store.getSnapshot()
  assert.equal(snapshot.status, 'ready')
  assert.equal(snapshot.error, null)
  assert.deepEqual(snapshot.groups.map(group => group.sessionId), ['s-a', 's-b'])
})

test('an expired continuation cursor becomes a fresh-search error', async () => {
  const store = createGlobalSearchStore({
    debounceMs: 0,
    async search(request) {
      if (request.cursor === null) return page(['s-a'], 'page:8')
      throw new GlobalSearchError('cursor-expired')
    },
  })
  await store.setQuery('alpha')
  await store.loadMore()
  const snapshot = store.getSnapshot()
  assert.equal(snapshot.status, 'error')
  assert.deepEqual(snapshot.groups, [])
  assert.equal(snapshot.nextCursor, null)
  assert.equal(snapshot.error.code, 'cursor-expired')
  assert.equal(snapshot.errorPhase, 'search')
})

test('a repeated continuation cursor becomes a fresh-search error', async () => {
  const store = createGlobalSearchStore({
    debounceMs: 0,
    async search() {
      return page(['s-a'], 'page:8')
    },
  })
  await store.setQuery('alpha')
  await store.loadMore()
  const snapshot = store.getSnapshot()
  assert.equal(snapshot.status, 'error')
  assert.equal(snapshot.error.code, 'cursor-expired')
  assert.equal(snapshot.errorPhase, 'search')
  assert.deepEqual(snapshot.groups, [])
  assert.equal(snapshot.nextCursor, null)
})

test('initial search errors and retries keep their machine-readable code', async () => {
  let fail = true
  const store = createGlobalSearchStore({
    debounceMs: 0,
    async search() {
      if (fail) throw new GlobalSearchError('permission-denied', 403)
      return page(['s-a'])
    },
  })
  await store.setQuery('alpha')
  let snapshot = store.getSnapshot()
  assert.equal(snapshot.status, 'error')
  assert.equal(snapshot.error.code, 'permission-denied')
  assert.equal(snapshot.errorPhase, 'search')
  assert.deepEqual(snapshot.groups, [])
  fail = false
  await store.retrySearch()
  snapshot = store.getSnapshot()
  assert.equal(snapshot.status, 'ready')
  assert.deepEqual(snapshot.groups.map(group => group.sessionId), ['s-a'])
})

test('cancel aborts an in-flight search and leaves an explicit cancelled state', async () => {
  let started
  const ready = new Promise(resolve => { started = resolve })
  const store = createGlobalSearchStore({
    debounceMs: 0,
    search(_request, signal) {
      started()
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'))
        }, { once: true })
      })
    },
  })
  const pending = store.setQuery('alpha')
  await ready
  store.cancel()
  assert.equal(store.getSnapshot().status, 'cancelled')
  assert.deepEqual(store.getSnapshot().groups, [])
  await pending
})

test('cancelling during the debounce window prevents the request from starting', async () => {
  let calls = 0
  const store = createGlobalSearchStore({
    debounceMs: 25,
    async search() {
      calls += 1
      return page([])
    },
  })
  const pending = store.setQuery('alpha')
  assert.equal(store.getSnapshot().status, 'loading')
  store.cancel()
  assert.equal(store.getSnapshot().status, 'cancelled')
  await pending
  await new Promise(resolve => { setTimeout(resolve, 60) })
  assert.equal(calls, 0)
})

test('scroll and last-result focus memory survive view state changes until disposal', () => {
  const store = createGlobalSearchStore({ debounceMs: 0, search: async () => page([]) })
  assert.equal(store.getScrollMemory(), 0)
  assert.equal(store.getFocusMemory(), null)
  store.setScrollMemory(420)
  store.setFocusMemory('s-a:3:user/message')
  assert.equal(store.getScrollMemory(), 420)
  assert.equal(store.getFocusMemory(), 's-a:3:user/message')
  store.setScrollMemory(-1)
  store.setFocusMemory('')
  assert.equal(store.getScrollMemory(), 0)
  assert.equal(store.getFocusMemory(), null)
  store.setScrollMemory(120)
  store.setFocusMemory('s-b:4:assistant/message')
  store.dispose()
  assert.equal(store.getScrollMemory(), 0)
  assert.equal(store.getFocusMemory(), null)
})
