import assert from 'node:assert/strict'
import test from 'node:test'
import { GLOBAL_TARGET_MATCH_OPTIONS, resolveGlobalTargetMatch } from '../src/client/global-target.js'

function makeChat(nodes) {
  const byKey = new Map()
  for (const node of nodes) byKey.set(node.key, node)
  return { order: nodes.map(node => node.key), nodes: byKey }
}

function baseChat() {
  return makeChat([
    {
      key: 'user-1',
      kind: 'user',
      anchorSeq: 10,
      data: { seq: 10, time: 1000, content: [{ type: 'text', text: 'Hello Alpha world' }] },
    },
    {
      key: 'context-1',
      kind: 'context',
      anchorSeq: 12,
      data: { seq: 12, time: 1100, content: [{ type: 'text', text: 'Injected context about Alpha' }] },
    },
    {
      key: 'trigger-1',
      kind: 'turn-trigger',
      anchorSeq: 15,
      data: { seq: 15, time: 1200, content: [{ type: 'text', text: 'Wake-up trigger about Alpha' }] },
    },
    {
      key: 'assistant-2-1',
      kind: 'assistant-step',
      anchorSeq: 20,
      data: { turn: 2, step: 1, time: 2000, blocks: [{ kind: 'text', text: 'Answer Alpha is here' }] },
    },
    {
      key: 'assistant-3-1',
      kind: 'assistant-step',
      anchorSeq: 30,
      data: { turn: 3, step: 1, time: 3000, blocks: [{ kind: 'text', text: 'Second turn Alpha' }] },
    },
    {
      key: 'assistant-hidden',
      kind: 'assistant-step',
      anchorSeq: 35,
      visibility: 'hidden',
      data: { turn: 4, step: 1, time: 3500, blocks: [{ kind: 'text', text: 'Hidden Alpha' }] },
    },
    {
      key: 'tool-1',
      kind: 'tool-call',
      anchorSeq: 40,
      data: {
        root: {
          kind: 'tool-call',
          callId: 'call-root',
          name: 'program',
          argsRaw: 'search Alpha root',
          turn: 2,
          time: 2500,
          subCalls: [
            {
              kind: 'tool-result',
              callId: 'call-child',
              name: 'read_file',
              argsRaw: 'Alpha args',
              content: [{ type: 'text', text: 'Alpha result child' }],
              isError: false,
              turn: 2,
              time: 2600,
            },
          ],
        },
      },
    },
  ])
}

test('a user message resolves by its durable seq and keeps a local query highlight', () => {
  const result = resolveGlobalTargetMatch(baseChat(), {
    sessionId: 's-a', seq: 10, type: 'user/message', role: 'user', time: 1000,
  }, 'alpha')
  assert.ok(result !== null)
  assert.equal(result.key, 'user-1')
  assert.equal(result.channel, 'text')
  assert.equal(result.nodeKind, 'user')
  assert.ok(result.highlight !== null)
  assert.equal(result.match.key, 'user-1')
  assert.equal(result.highlight.occurrence, 0)
  assert.deepEqual(GLOBAL_TARGET_MATCH_OPTIONS, { caseSensitive: false, wholeWord: false, regex: false })
})

test('an injected user-role message resolves to its context node', () => {
  const result = resolveGlobalTargetMatch(baseChat(), {
    sessionId: 's-a', seq: 12, type: 'user/message', role: 'user', time: 1100,
  }, 'Injected')
  assert.ok(result !== null)
  assert.equal(result.key, 'context-1')
  assert.equal(result.channel, 'context')
  assert.equal(result.nodeKind, 'context')
  assert.ok(result.highlight !== null)
})

test('a waking user-role trigger resolves to its turn-trigger node', () => {
  const result = resolveGlobalTargetMatch(baseChat(), {
    sessionId: 's-a', seq: 15, type: 'user/message', role: 'user', time: 1200, sourceKind: 'user',
  }, 'Wake-up')
  assert.ok(result !== null)
  assert.equal(result.key, 'trigger-1')
  assert.equal(result.channel, 'context')
  assert.equal(result.nodeKind, 'turn-trigger')
  assert.ok(result.highlight !== null)
})

test('assistant hits resolve by turn and step and synthesize a target when the query is not local prose', () => {
  const chat = baseChat()
  const matched = resolveGlobalTargetMatch(chat, {
    sessionId: 's-a', seq: 20, type: 'assistant/message', role: 'assistant', turn: 2, step: 1, time: 2000,
  }, 'Answer')
  assert.ok(matched !== null)
  assert.equal(matched.key, 'assistant-2-1')
  assert.equal(matched.channel, 'text')
  assert.equal(matched.nodeKind, 'assistant-step')
  assert.ok(matched.highlight !== null)

  const synthetic = resolveGlobalTargetMatch(chat, {
    sessionId: 's-a', seq: 20, type: 'assistant/message', role: 'assistant', turn: 2, step: 1, time: 2000,
  }, 'not present locally')
  assert.ok(synthetic !== null)
  assert.equal(synthetic.key, 'assistant-2-1')
  assert.equal(synthetic.highlight, null)
  assert.equal(synthetic.match.part, 'response')
  assert.equal(synthetic.match.channel, 'text')
})

test('Tool hits resolve by durable call id, including nested call paths', () => {
  const chat = baseChat()
  const matched = resolveGlobalTargetMatch(chat, {
    sessionId: 's-a', seq: 43, type: 'tool/result', role: 'tool-result', callId: 'call-child', turn: 2,
  }, 'result child')
  assert.ok(matched !== null)
  assert.equal(matched.key, 'tool-1')
  assert.equal(matched.channel, 'tool')
  assert.equal(matched.nodeKind, 'tool-call')
  assert.deepEqual(matched.match.callPath, ['call-root', 'call-child'])
  assert.equal(matched.match.callId, 'call-child')
  assert.ok(matched.highlight !== null)

  const synthetic = resolveGlobalTargetMatch(chat, {
    sessionId: 's-a', seq: 43, type: 'tool/call', role: 'tool-call', callId: 'call-child', turn: 2,
  }, 'not present locally')
  assert.ok(synthetic !== null)
  assert.equal(synthetic.highlight, null)
  assert.deepEqual(synthetic.match.callPath, ['call-root', 'call-child'])
  assert.equal(synthetic.match.callId, 'call-child')
})

test('missing, hidden, or unsupported targets do not produce a jump', () => {
  assert.equal(resolveGlobalTargetMatch(null, {
    sessionId: 's-a', seq: 10, type: 'user/message', role: 'user',
  }, 'Alpha'), null)
  assert.equal(resolveGlobalTargetMatch(baseChat(), {
    sessionId: 's-a', seq: 99, type: 'user/message', role: 'user',
  }, 'Alpha'), null)
  assert.equal(resolveGlobalTargetMatch(baseChat(), {
    sessionId: 's-a', seq: 35, type: 'assistant/message', role: 'assistant', turn: 4, step: 1,
  }, 'Alpha'), null)
  assert.equal(resolveGlobalTargetMatch(baseChat(), {
    sessionId: 's-a', seq: 10, type: 'turn/start', role: 'system',
  }, 'Alpha'), null)
  assert.equal(resolveGlobalTargetMatch(baseChat(), {
    sessionId: 's-a', seq: 43, type: 'tool/call', role: 'tool-call', callId: 'call-missing',
  }, 'Alpha'), null)
})
