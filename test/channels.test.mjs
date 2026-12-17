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

function fixture() {
  return snapshot(new Map([
    ['u1', {
      key: 'u1', kind: 'user', anchorSeq: 1, visibility: 'visible',
      data: { seq: 1, time: 10, content: [{ type: 'text', text: 'User needle' }] },
    }],
    ['a1', {
      key: 'a1', kind: 'assistant-step', anchorSeq: 2, visibility: 'visible',
      data: {
        turn: 1, step: 1, time: 20,
        blocks: [
          { kind: 'reasoning', text: 'Reasoning needle' },
          { kind: 'text', text: 'Answer needle' },
          { kind: 'tool-call', callId: 'embedded', name: 'embedded_tool', argsRaw: '{"embedded":"needle"}' },
          { kind: 'text', text: 'More answer' },
          { kind: 'reasoning', text: 'Later reasoning' },
        ],
      },
    }],
    ['t1', {
      key: 't1', kind: 'tool-call', anchorSeq: 3, visibility: 'visible',
      data: {
        root: {
          phase: 'start', callId: 'root', name: 'run_code', argsRaw: '{"query":"needle"}',
          turn: 1, time: 30,
          subCalls: [
            {
              kind: 'tool-result', callId: 'child1', name: 'read_file',
              call: { name: 'read_file', argsRaw: '{"path":"needle.txt"}' },
              content: [{ type: 'text', text: 'file needle content' }],
              isError: false, time: 31, subCalls: [],
            },
            { phase: 'start', callId: 'child2', name: 'grep', argsRaw: '{"needle":2}', subCalls: [] },
          ],
        },
      },
    }],
    ['c1', {
      key: 'c1', kind: 'context', anchorSeq: 4, visibility: 'visible',
      data: {
        seq: 4, time: 40, content: [{ type: 'text', text: 'Context needle' }],
        source: {}, producer: { role: 'user', label: 'Workspace instructions' }, form: null,
      },
    }],
    ['tt', {
      key: 'tt', kind: 'turn-trigger', anchorSeq: 5, visibility: 'visible',
      data: {
        seq: 5, time: 50, content: [{ type: 'text', text: 'Trigger needle' }],
        source: {}, producer: { role: 'user', label: 'Scheduled task' }, form: null,
      },
    }],
    ['sp', {
      key: 'sp', kind: 'system-prompt', anchorSeq: 6, visibility: 'visible',
      data: { text: 'System needle' },
    }],
    ['hidden', {
      key: 'hidden', kind: 'assistant-step', visibility: 'hidden',
      data: { blocks: [{ kind: 'text', text: 'Hidden needle' }] },
    }],
    ['empty', {
      key: 'empty', kind: 'context', visibility: 'visible',
      data: { content: [], producer: { label: 'Empty' } },
    }],
  ]))
}

test('default extraction is message text only and keeps existing ids', () => {
  const documents = extractSearchDocuments(fixture())
  assert.deepEqual(documents.map(document => document.id), ['u1', 'a1'])
  assert.deepEqual(documents.map(document => document.channel), ['text', 'text'])
  assert.equal(documents[1].part, 'response')
  assert.equal(documents[1].text, 'Answer needle\n\nMore answer')
  assert.equal(documents[1].text.includes('embedded_tool'), false)
  assert.equal(documents[1].text.includes('Reasoning needle'), false)
})

test('reasoning documents are selected separately and ordered by first block', () => {
  const documents = extractSearchDocuments(fixture(), ['reasoning', 'text'])
  assert.deepEqual(documents.map(document => document.id), ['u1', 'a1:reasoning', 'a1'])
  assert.deepEqual(documents.map(document => document.channel), ['text', 'reasoning', 'text'])
  assert.equal(documents[1].part, 'reasoning')
  assert.equal(documents[1].text, 'Reasoning needle\n\nLater reasoning')
  assert.equal(documents[2].text, 'Answer needle\n\nMore answer')
})

test('tool documents cover every call in render order with paths and labels', () => {
  const documents = extractSearchDocuments(fixture(), ['tool'])
  assert.deepEqual(documents.map(document => document.id), [
    't1:tool:root',
    't1:tool:root>child1',
    't1:tool:root>child2',
  ])
  assert.deepEqual(documents.map(document => document.label), ['run_code', 'read_file', 'grep'])
  assert.deepEqual(documents.map(document => document.callPath), [
    ['root'],
    ['root', 'child1'],
    ['root', 'child2'],
  ])
  assert.deepEqual(documents.map(document => document.channel), ['tool', 'tool', 'tool'])
  assert.deepEqual(documents.map(document => document.role), ['tool', 'tool', 'tool'])
  assert.equal(documents[0].text, 'run_code\n\n{"query":"needle"}')
  assert.equal(documents[1].text, 'read_file\n\n{"path":"needle.txt"}\n\nfile needle content')
  assert.equal(documents[2].text, 'grep\n\n{"needle":2}')
})

test('context documents include context, trigger, and system prompt nodes', () => {
  const documents = extractSearchDocuments(fixture(), ['context'])
  assert.deepEqual(documents.map(document => document.id), ['c1', 'tt', 'sp'])
  assert.deepEqual(documents.map(document => document.nodeKind), ['context', 'turn-trigger', 'system-prompt'])
  assert.deepEqual(documents.map(document => document.channel), ['context', 'context', 'context'])
  assert.deepEqual(documents.map(document => document.role), ['context', 'context', 'context'])
  assert.equal(documents[0].label, 'Workspace instructions')
  assert.equal(documents[1].label, 'Scheduled task')
  assert.equal(documents[2].label, undefined)
  assert.deepEqual(documents.map(document => document.text), [
    'Context needle',
    'Trigger needle',
    'System needle',
  ])
})

test('empty or unknown channel selection yields no documents', () => {
  assert.deepEqual(extractSearchDocuments(fixture(), []), [])
  assert.deepEqual(extractSearchDocuments(fixture(), ['unknown']), [])
})

test('system prompt section readings use the text and notices shown in the row', () => {
  const chat = snapshot(new Map([
    ['sp', {
      key: 'sp', kind: 'system-prompt', anchorSeq: 9, visibility: 'visible',
      data: {
        text: 'Full prompt text not shown in this row', update: true,
        message: {
          changes: [{ name: 'workspace', change: 'updated', text: 'Section needle', notices: ['Change notice'] }],
          notices: ['Notice needle'],
          reset: false,
        },
      },
    }],
  ]))
  const documents = extractSearchDocuments(chat, ['context'])
  assert.equal(documents.length, 1)
  assert.equal(documents[0].text, 'Notice needle\n\nChange notice\n\nSection needle')
})

test('tool results include error details when the call failed', () => {
  const chat = snapshot(new Map([
    ['t1', {
      key: 't1', kind: 'tool-call', anchorSeq: 3, visibility: 'visible',
      data: {
        root: {
          kind: 'tool-result', callId: 'failed', name: 'read_file',
          call: { name: 'read_file', argsRaw: '{"path":"missing.txt"}' },
          content: [], isError: true,
          error: { name: 'ToolError', code: 'ENOENT', reason: 'missing needle' },
          time: 31, subCalls: [],
        },
      },
    }],
  ]))
  const documents = extractSearchDocuments(chat, ['tool'])
  assert.equal(documents.length, 1)
  assert.equal(documents[0].text, 'read_file\n\n{"path":"missing.txt"}\n\nToolError: ENOENT: missing needle')
})

test('tool-change context rows index the names they show', () => {
  const chat = snapshot(new Map([
    ['c1', {
      key: 'c1', kind: 'context', anchorSeq: 4, visibility: 'visible',
      data: {
        content: [
          { type: 'tool-addition', toolName: 'read_file' },
          { type: 'tool-removal', toolName: 'run_code' },
        ],
        producer: { label: 'Tools' },
      },
    }],
  ]))
  const documents = extractSearchDocuments(chat, ['context'])
  assert.equal(documents.length, 1)
  assert.equal(documents[0].text, 'read_file\nrun_code')
})

test('malformed tool payloads are ignored instead of breaking extraction', () => {
  const chat = snapshot(new Map([
    ['t1', {
      key: 't1', kind: 'tool-call', anchorSeq: 3, visibility: 'visible',
      data: {
        root: {
          phase: 'start', callId: 'bad', name: 42, argsRaw: { not: 'text' }, subCalls: null,
        },
      },
    }],
  ]))
  assert.deepEqual(extractSearchDocuments(chat, ['tool']), [])
})
