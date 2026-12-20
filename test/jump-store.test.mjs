import assert from 'node:assert/strict'
import test from 'node:test'
import { createJumpStore } from '../src/client/jump-store.js'

test('a newer jump replaces an older pending request and completion is idempotent', () => {
  const store = createJumpStore()
  let notifications = 0
  const unsubscribe = store.subscribe(() => { notifications += 1 })
  assert.deepEqual(store.getSnapshot(), { request: null })

  const first = store.enqueue({
    sessionId: 's-a',
    target: { sessionId: 's-a', seq: 1, type: 'user/message' },
    query: 'alpha',
    scopes: ['text'],
  })
  assert.equal(store.getSnapshot().request.id, first)
  assert.equal(store.getSnapshot().request.sessionId, 's-a')
  assert.deepEqual(store.getSnapshot().request.scopes, ['text'])
  assert.equal(notifications, 1)

  const second = store.enqueue({
    sessionId: 's-b',
    target: { sessionId: 's-b', seq: 2, type: 'tool/result', callId: 'call-2' },
    query: 'beta',
    scopes: ['text', 'tool'],
  })
  assert.equal(store.getSnapshot().request.id, second)
  assert.equal(store.getSnapshot().request.sessionId, 's-b')

  store.complete(first)
  assert.equal(store.getSnapshot().request.id, second)
  store.complete(second)
  assert.deepEqual(store.getSnapshot(), { request: null })
  store.complete(second)
  assert.deepEqual(store.getSnapshot(), { request: null })
  store.clear()
  assert.equal(notifications, 3)
  unsubscribe()
  store.enqueue({
    sessionId: 's-c',
    target: { sessionId: 's-c', seq: 3, type: 'assistant/message' },
    query: 'gamma',
    scopes: [],
  })
  assert.equal(notifications, 3)
})
