import assert from 'node:assert/strict'
import test from 'node:test'
import { extractSearchDocuments } from '../src/core/documents.js'

function snapshot(nodes) {
  return {
    order: [...nodes.keys()],
    nodes: {
      get(key) {
        return nodes.get(key)
      },
    },
  }
}

test('extracts visible user and assistant prose in display order', () => {
  const chat = snapshot(new Map([
    ['u1', {
      key: 'u1', kind: 'user', anchorSeq: 1, visibility: 'visible',
      data: { seq: 1, time: 10, content: [{ type: 'text', text: 'First question' }, { type: 'image', attachment: {} }, { type: 'text', text: 'More' }] },
    }],
    ['tool', { key: 'tool', kind: 'tool-call', anchorSeq: 2, visibility: 'visible', data: {} }],
    ['a1', {
      key: 'a1', kind: 'assistant-step', anchorSeq: 4, visibility: 'visible',
      data: { turn: 1, step: 1, time: 30, blocks: [
        { kind: 'reasoning', text: 'SECRET CHAIN' },
        { kind: 'text', text: 'First paragraph.' },
        { kind: 'tool-call', callId: 'c', name: 'grep', argsRaw: '{"q":"x"}' },
        { kind: 'text', text: 'Second paragraph.' },
      ] },
    }],
    ['hidden', { key: 'hidden', kind: 'assistant-step', visibility: 'hidden', data: { blocks: [{ kind: 'text', text: 'hidden' }] } }],
    ['s1', {
      key: 's1', kind: 'steering', anchorSeq: 5, visibility: 'visible',
      data: { seq: 5, time: 40, content: [{ type: 'text', text: 'Steered' }] },
    }],
    ['empty', {
      key: 'empty', kind: 'assistant-step', anchorSeq: 6, visibility: 'visible',
      data: { turn: 1, blocks: [{ kind: 'reasoning', text: 'only reasoning' }] },
    }],
  ]))

  const documents = extractSearchDocuments(chat)
  assert.deepEqual(documents.map(document => document.key), ['u1', 'a1', 's1'])
  assert.deepEqual(documents.map(document => document.role), ['user', 'assistant', 'user'])
  assert.equal(documents[0].text, 'First question\nMore')
  assert.equal(documents[1].text, 'First paragraph.\n\nSecond paragraph.')
  assert.equal(documents[1].text.includes('SECRET CHAIN'), false)
  assert.equal(documents[1].text.includes('grep'), false)
  assert.equal(documents[1].turn, 1)
  assert.equal(documents[1].seq, 4)
  assert.equal(documents[2].text, 'Steered')
})

test('returns no documents for missing or malformed snapshots', () => {
  assert.deepEqual(extractSearchDocuments(undefined), [])
  assert.deepEqual(extractSearchDocuments({ order: [], nodes: null }), [])
  assert.deepEqual(extractSearchDocuments({ order: ['missing'], nodes: new Map() }), [])
})

test('extraction composes with the query engine', () => {
  const chat = snapshot(new Map([
    ['u1', { key: 'u1', kind: 'user', visibility: 'visible', data: { seq: 1, content: [{ type: 'text', text: 'Hello World' }] } }],
  ]))
  const documents = extractSearchDocuments(chat)
  assert.equal(documents.length, 1)
})
