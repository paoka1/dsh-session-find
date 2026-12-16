import assert from 'node:assert/strict'
import test from 'node:test'
import { escapeRegExp, findMatches, findOccurrence, makeSnippet } from '../src/core/search.js'

const documents = [
  { id: 'u1', key: 'u1', role: 'user', text: 'Find the fetch call in this file.', seq: 1, time: 10 },
  { id: 'a1', key: 'a1', role: 'assistant', text: 'The fetch call fetches data, then normalizes it.', seq: 2, time: 20 },
]

test('empty queries return no matches', () => {
  assert.deepEqual(findMatches(documents, ''), [])
  assert.equal(findMatches(documents, 'fetch', { caseSensitive: true }).length, 3)
})

test('literal search is case-insensitive by default and preserves document order', () => {
  const matches = findMatches(documents, 'FETCH')
  assert.equal(matches.length, 3)
  assert.deepEqual(matches.map(match => [match.key, match.offset]), [['u1', 9], ['a1', 4], ['a1', 15]])
  assert.deepEqual(matches.map(match => match.role), ['user', 'assistant', 'assistant'])
})

test('case-sensitive matching respects the option', () => {
  const matches = findMatches(documents, 'FETCH', { caseSensitive: true })
  assert.equal(matches.length, 0)
  assert.equal(findMatches([{ id: 'x', key: 'x', text: 'Fetch fetch' }], 'Fetch', { caseSensitive: true }).length, 1)
})

test('match metadata, occurrence ordinals, and ids are stable', () => {
  const matches = findMatches(documents, 'fetch')
  assert.deepEqual(matches.map(match => match.occurrence), [0, 0, 1])
  assert.deepEqual(matches.map(match => match.id), ['u1:9', 'a1:4', 'a1:15'])
  assert.equal(matches[1].seq, 2)
  assert.equal(matches[1].turn, undefined)
})

test('regular-expression metacharacters in a query are matched literally', () => {
  const text = 'a.*b and axxb'
  const matches = findMatches([{ id: 'r', key: 'r', text }], '.*')
  assert.equal(matches.length, 1)
  assert.equal(matches[0].offset, 1)
  assert.equal(escapeRegExp('a+b(c)[d]{e}^$|\\'), 'a\\+b\\(c\\)\\[d\\]\\{e\\}\\^\\$\\|\\\\')
})

test('unicode case folding keeps offsets in the original text', () => {
  const matches = findMatches([{ id: 'u', key: 'u', text: 'Straße STRASSE' }], 'straße')
  assert.equal(matches.length, 1)
  assert.equal(matches[0].offset, 0)
  assert.equal(matches[0].snippet.match, 'Straße')
})

test('snippets keep bounded context and mark clipping', () => {
  const text = `${'a'.repeat(100)}needle${'b'.repeat(100)}`
  const snippet = makeSnippet(text, 100, 'needle'.length)
  assert.equal(snippet.match, 'needle')
  assert.equal(snippet.before.startsWith('…'), true)
  assert.equal(snippet.after.endsWith('…'), true)
  assert.equal(snippet.before.length, 43)
  assert.equal(snippet.after.length, 65)
})

test('snippets flatten whitespace without changing match casing', () => {
  const snippet = makeSnippet('before\n\n  Needle\tnext', 10, 6)
  assert.equal(snippet.before, 'before ')
  assert.equal(snippet.match, 'Needle')
  assert.equal(snippet.after, ' next')
})

test('malformed documents are ignored', () => {
  const matches = findMatches([null, {}, { id: 'ok', key: 'ok', text: 'ok' }], 'ok')
  assert.equal(matches.length, 1)
  assert.equal(matches[0].key, 'ok')
})

test('single occurrences share the result matcher rules', () => {
  assert.deepEqual(findOccurrence('one two one', 'ONE', 1), { offset: 8, length: 3 })
  assert.equal(findOccurrence('one two one', 'one', 2), undefined)
  assert.equal(findOccurrence('one two one', '', 0), undefined)
  assert.equal(findOccurrence('one two one', 'one', -1), undefined)
  assert.deepEqual(findOccurrence('one one', 'one', 0, { caseSensitive: true }), { offset: 0, length: 3 })
})
