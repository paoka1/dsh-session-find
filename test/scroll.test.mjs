import assert from 'node:assert/strict'
import test from 'node:test'
import { computeSafeBand, scrollTopForCenter } from '../src/client/scroll.js'

const scrollRect = { top: 76, bottom: 876 }

test('safe band is the padded scrollport without obstacles', () => {
  assert.deepEqual(computeSafeBand(scrollRect), { top: 88, bottom: 864 })
  assert.deepEqual(computeSafeBand(scrollRect, [], [], 8), { top: 84, bottom: 868 })
})

test('top obstacles outside the scrollport are ignored and overlapping ones reduce the top', () => {
  assert.deepEqual(computeSafeBand(scrollRect, [{ top: 0, bottom: 50 }]), { top: 88, bottom: 864 })
  assert.deepEqual(computeSafeBand(scrollRect, [{ top: 0, bottom: 100 }]), { top: 112, bottom: 864 })
})

test('bottom obstacles reduce the usable bottom and both sides compose', () => {
  assert.deepEqual(computeSafeBand(scrollRect, [], [{ top: 700, bottom: 900 }]), { top: 88, bottom: 688 })
  assert.deepEqual(
    computeSafeBand(scrollRect, [{ top: 0, bottom: 100 }], [{ top: 700, bottom: 900 }], 8),
    { top: 108, bottom: 692 },
  )
})

test('centering clamps at the scroll range limits', () => {
  assert.equal(scrollTopForCenter({ scrollTop: 0, maxScrollTop: 1000, focusCenter: 600, bandCenter: 400 }), 200)
  assert.equal(scrollTopForCenter({ scrollTop: 300, maxScrollTop: 1000, focusCenter: 100, bandCenter: 400 }), 0)
  assert.equal(scrollTopForCenter({ scrollTop: 900, maxScrollTop: 1000, focusCenter: 2000, bandCenter: 400 }), 1000)
})
