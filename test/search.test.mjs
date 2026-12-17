import assert from 'node:assert/strict'
import test from 'node:test'
import { compileSearch, escapeRegExp, findMatches, findOccurrence, makeSnippet } from '../src/core/search.js'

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

test('documents sharing a Chat key keep unique match ids and channel metadata', () => {
  const channelDocuments = [
    {
      id: 'a1', key: 'a1', role: 'assistant', channel: 'text', nodeKind: 'assistant-step',
      part: 'response', text: 'needle',
    },
    {
      id: 'a1:reasoning', key: 'a1', role: 'assistant', channel: 'reasoning',
      nodeKind: 'assistant-step', part: 'reasoning', text: 'needle',
    },
    {
      id: 't1:tool:root>child', key: 't1', role: 'tool', channel: 'tool', nodeKind: 'tool-call',
      callId: 'child', callPath: ['root', 'child'], label: 'read_file', text: 'needle',
    },
    {
      id: 'c1', key: 'c1', role: 'context', channel: 'context', nodeKind: 'context',
      label: 'Workspace instructions', text: 'needle',
    },
  ]
  const matches = findMatches(channelDocuments, 'needle')
  assert.deepEqual(matches.map(match => match.id), [
    'a1:0',
    'a1:reasoning:0',
    't1:tool:root>child:0',
    'c1:0',
  ])
  assert.deepEqual(matches.map(match => match.channel), ['text', 'reasoning', 'tool', 'context'])
  assert.equal(matches[0].part, 'response')
  assert.equal(matches[1].part, 'reasoning')
  assert.equal(matches[2].callId, 'child')
  assert.deepEqual(matches[2].callPath, ['root', 'child'])
  assert.equal(matches[2].label, 'read_file')
  assert.equal(matches[3].nodeKind, 'context')
  assert.equal(matches[3].label, 'Workspace instructions')
})

test('single occurrences share the result matcher rules', () => {
  assert.deepEqual(findOccurrence('one two one', 'ONE', 1), { offset: 8, length: 3 })
  assert.equal(findOccurrence('one two one', 'one', 2), undefined)
  assert.equal(findOccurrence('one two one', '', 0), undefined)
  assert.equal(findOccurrence('one two one', 'one', -1), undefined)
  assert.deepEqual(findOccurrence('one one', 'one', 0, { caseSensitive: true }), { offset: 0, length: 3 })
})

test('compileSearch returns a null pattern for empty queries and reports invalid regexes', () => {
  assert.deepEqual(compileSearch(''), { ok: true, pattern: null })
  const invalid = compileSearch('[', { regex: true })
  assert.equal(invalid.ok, false)
  assert.equal(typeof invalid.error, 'string')
  assert.equal(invalid.error.length > 0, true)
  assert.throws(() => findMatches(documents, '[', { regex: true }), SyntaxError)
  assert.equal(findMatches([{ id: 'lit', key: 'lit', text: 'a[b' }], '[', { regex: false }).length, 1)
})

test('regex mode finds non-overlapping matches and respects case sensitivity', () => {
  const caseInsensitive = findMatches(documents, 'FETCH(?:ES)?', { regex: true })
  assert.deepEqual(caseInsensitive.map(match => [match.key, match.offset]), [['u1', 9], ['a1', 4], ['a1', 15]])
  assert.equal(findMatches(documents, 'FETCH(?:ES)?', { regex: true, caseSensitive: true }).length, 0)
  const text = 'fetch fetch fetch'
  assert.equal(findMatches([{ id: 'r', key: 'r', text }], 'fetch', { regex: true }).length, 3)
})

test('whole-word matching rejects larger words and handles Unicode letters', () => {
  const text = 'fetch fetches prefetch fetch.'
  const matches = findMatches([{ id: 'w', key: 'w', text }], 'fetch', { wholeWord: true })
  assert.deepEqual(matches.map(match => match.offset), [0, 23])
  assert.equal(matches.every(match => match.snippet.match === 'fetch'), true)

  const unicode = findMatches([{ id: 'u', key: 'u', text: 'café cafés café.' }], 'café', { wholeWord: true })
  assert.deepEqual(unicode.map(match => match.offset), [0, 11])
})

test('whole-word matching composes with regex groups', () => {
  const text = 'fetch fetches prefetch fetch.'
  const matches = findMatches([{ id: 'wr', key: 'wr', text }], 'fetch(?:es)?', { regex: true, wholeWord: true })
  assert.deepEqual(matches.map(match => match.offset), [0, 6, 23])
  assert.deepEqual(matches.map(match => match.snippet.match), ['fetch', 'fetches', 'fetch'])
})

test('regular expressions that only produce empty matches add no results', () => {
  assert.deepEqual(findMatches([{ id: 'z', key: 'z', text: 'bbb' }], 'a*', { regex: true }), [])
  assert.equal(findMatches([{ id: 'a', key: 'a', text: 'aaa' }], 'a*', { regex: true }).length, 1)
  assert.equal(findMatches([{ id: 'a', key: 'a', text: 'aaa' }], 'a*', { regex: true })[0].length, 3)
})

test('occurrence lookup applies regex and whole-word options', () => {
  assert.deepEqual(findOccurrence('fetch fetches fetch', 'fetch', 1, { wholeWord: true }), { offset: 14, length: 5 })
  assert.deepEqual(findOccurrence('a1 b22', '\\d+', 1, { regex: true }), { offset: 4, length: 2 })
  assert.equal(findOccurrence('anything', '[', 0, { regex: true }), undefined)
})
