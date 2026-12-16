import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveActiveIndex } from '../src/client/selection.js'

const match = id => ({ id })

test('empty result lists resolve to the first position', () => {
  assert.equal(resolveActiveIndex([], 'b', 4), 0)
  assert.equal(resolveActiveIndex([], null, 4), 0)
})

test('the selected match follows its id when older matches are prepended', () => {
  const before = [match('c'), match('d')]
  const after = [match('a'), match('b'), match('c'), match('d')]
  const active = resolveActiveIndex(before, 'c', 0)
  assert.equal(active, 0)
  assert.equal(resolveActiveIndex(after, 'c', active), 2)
})

test('a missing active id clamps the previous numeric position', () => {
  const matches = [match('a'), match('b')]
  assert.equal(resolveActiveIndex(matches, 'gone', 5), 1)
})

test('a null active id adopts the clamped numeric position', () => {
  const matches = [match('a'), match('b'), match('c')]
  assert.equal(resolveActiveIndex(matches, null, 1), 1)
  assert.equal(resolveActiveIndex(matches, null, 8), 2)
})
