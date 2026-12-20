/**
 * Pure mapping from a Host search hit to the Chat node that renders it.
 *
 * Host hits carry a durable event seq and type. The Chat snapshot uses
 * different identities: user/context nodes carry the message seq, assistant
 * steps carry turn/step, and Tool calls carry a durable call id. This module
 * bridges those identities without touching the DOM, so the jump can load
 * history first and reveal the exact node once it is rendered.
 */
import { extractSearchDocuments } from '../core/documents.js'
import { findMatches } from '../core/search.js'

/** Matching options used to highlight the same query the Host searched for. */
export const GLOBAL_TARGET_MATCH_OPTIONS = {
  caseSensitive: false,
  wholeWord: false,
  regex: false,
}

/** Node kinds that can represent a durable user/message event. */
const USER_EVENT_NODE_KINDS = new Set(['user', 'steering', 'context', 'turn-trigger'])

/**
 * Build the Chat node list in render order, dropping detached entries.
 * @param chat - Chat snapshot.
 * @returns ordered nodes with an effective key.
 */
function orderedNodes(chat) {
  const nodes = []
  if (!Array.isArray(chat.order) || !chat.nodes || typeof chat.nodes.get !== 'function') return nodes
  for (const orderKey of chat.order) {
    const node = chat.nodes.get(orderKey)
    if (node === null || node === undefined || typeof node !== 'object') continue
    if (node.visibility === 'hidden') continue
    const key = typeof node.key === 'string' ? node.key : orderKey
    if (typeof key === 'string' && node.data !== null && typeof node.data === 'object') {
      nodes.push({ key, node })
    }
  }
  return nodes
}

/**
 * Whether a node has a usable anchor sequence.
 * @param node - Chat node.
 * @returns whether anchorSeq is a number.
 */
function hasAnchor(node) {
  return typeof node.anchorSeq === 'number' && Number.isFinite(node.anchorSeq)
}

/**
 * Pick the candidate nearest at or before the requested sequence.
 * @param candidates - nodes in render order.
 * @param seq - target event seq.
 * @returns chosen node or null.
 */
function chooseBySeq(candidates, seq) {
  if (candidates.length === 0) return null
  const before = candidates.filter(item => hasAnchor(item.node) && item.node.anchorSeq <= seq)
  if (before.length > 0) {
    return before.reduce((best, item) => (
      !hasAnchor(best.node) || item.node.anchorSeq > best.node.anchorSeq ? item : best
    ))
  }
  return candidates.reduce((best, item) => {
    if (!hasAnchor(item.node)) return best
    if (!hasAnchor(best.node)) return item
    return Math.abs(item.node.anchorSeq - seq) < Math.abs(best.node.anchorSeq - seq) ? item : best
  })
}

/**
 * Find an assistant step node for an assistant/message hit.
 * @param nodes - ordered Chat nodes.
 * @param target - Host target metadata.
 * @returns node entry or null.
 */
function findAssistantNode(nodes, target) {
  const candidates = nodes.filter(item => item.node.kind === 'assistant-step')
  if (candidates.length === 0) return null
  if (Number.isSafeInteger(target.turn)) {
    const sameTurn = candidates.filter(item => item.node.data?.turn === target.turn)
    if (Number.isSafeInteger(target.step)) {
      const exact = sameTurn.filter(item => item.node.data?.step === target.step)
      return exact.length > 0 ? chooseBySeq(exact, target.seq) : null
    }
    return sameTurn.length > 0 ? chooseBySeq(sameTurn, target.seq) : null
  }
  return chooseBySeq(candidates, target.seq)
}

/**
 * Find a durable Tool call in a Chat Tool tree.
 * @param root - Tool tree root.
 * @param callId - target call id.
 * @returns root-to-target call ids, or null.
 */
function findCallPath(root, callId) {
  if (root === null || root === undefined || typeof root !== 'object') return null
  const walk = (block, ancestors) => {
    if (block === null || block === undefined || typeof block !== 'object') return null
    const rawCallId = typeof block.callId === 'string' && block.callId.length > 0 ? block.callId : null
    const path = rawCallId === null ? ancestors : [...ancestors, rawCallId]
    if (rawCallId === callId) return path
    if (Array.isArray(block.subCalls)) {
      for (const child of block.subCalls) {
        const found = walk(child, path)
        if (found !== null) return found
      }
    }
    return null
  }
  return walk(root, [])
}

/**
 * Find a Tool call node for a tool/call or tool/result hit.
 * @param nodes - ordered Chat nodes.
 * @param target - Host target metadata.
 * @returns tool node selection, or null.
 */
function findToolNode(nodes, target) {
  const toolNodes = nodes.filter(item => item.node.kind === 'tool-call')
  if (toolNodes.length === 0) return null
  if (typeof target.callId === 'string' && target.callId.length > 0) {
    const exact = toolNodes.find(item => findCallPath(item.node.data?.root, target.callId) !== null)
    if (exact === undefined) return null
    return {
      ...exact,
      callId: target.callId,
      callPath: findCallPath(exact.node.data?.root, target.callId),
    }
  }
  const selected = chooseBySeq(toolNodes, target.seq)
  return selected === null ? null : { ...selected, callId: null, callPath: null }
}

/**
 * Find a Chat node for a user/message hit.
 * @param nodes - ordered Chat nodes.
 * @param target - Host target metadata.
 * @returns node entry or null.
 */
function findUserNode(nodes, target) {
  return nodes.find(item => USER_EVENT_NODE_KINDS.has(item.node.kind)
    && item.node.data?.seq === target.seq) ?? null
}

/**
 * Resolve the channel that owns a target Chat node.
 * @param node - Chat node.
 * @returns find channel id.
 */
function channelForNode(node) {
  if (node.kind === 'context' || node.kind === 'turn-trigger' || node.kind === 'system-prompt') return 'context'
  if (node.kind === 'tool-call') return 'tool'
  return 'text'
}

/**
 * Find the first local occurrence of the query inside one selected document.
 * @param document - searchable document.
 * @param query - Host query.
 * @returns find match or null.
 */
function matchInDocument(document, query) {
  if (document === undefined || document === null || typeof query !== 'string' || query.length === 0) return null
  const matches = findMatches([document], query, GLOBAL_TARGET_MATCH_OPTIONS)
  return matches[0] ?? null
}

/**
 * Find a local document for a target node and its channel.
 * @param chat - Chat snapshot.
 * @param channel - selected channel.
 * @param selection - target node selection.
 * @returns matching document or null.
 */
function documentForTarget(chat, channel, selection) {
  const documents = extractSearchDocuments(chat, [channel])
  if (channel === 'tool' && typeof selection.callId === 'string') {
    return documents.find(document => document.key === selection.key && document.callId === selection.callId) ?? null
  }
  return documents.find(document => document.key === selection.key) ?? null
}

/**
 * Resolve one Host target to a Chat match and optional highlight.
 * @param chat - Chat target snapshot.
 * @param target - Host target metadata.
 * @param query - query that produced the Host hit.
 * @returns match/highlight pair, or null when the target is not rendered.
 */
export function resolveGlobalTargetMatch(chat, target, query) {
  if (chat === null || chat === undefined || typeof chat !== 'object') return null
  if (target === null || target === undefined || typeof target !== 'object') return null
  if (typeof target.sessionId !== 'string' || !Number.isSafeInteger(target.seq)) return null

  const nodes = orderedNodes(chat)
  if (nodes.length === 0) return null

  let selection = null
  if (target.type === 'user/message') {
    selection = findUserNode(nodes, target)
  } else if (target.type === 'assistant/message') {
    selection = findAssistantNode(nodes, target)
  } else if (target.type === 'tool/call' || target.type === 'tool/result') {
    selection = findToolNode(nodes, target)
  }
  if (selection === null) return null

  const channel = channelForNode(selection.node)
  const document = documentForTarget(chat, channel, selection)
  const localMatch = matchInDocument(document, query)
  if (localMatch !== null) {
    return {
      match: localMatch,
      highlight: localMatch,
      key: selection.key,
      channel,
      nodeKind: selection.node.kind,
    }
  }

  const synthetic = {
    id: `global-target:${target.sessionId}:${target.seq}`,
    key: selection.key,
    nodeKind: selection.node.kind,
    channel,
    role: typeof target.role === 'string' ? target.role : undefined,
    seq: target.seq,
    turn: Number.isSafeInteger(target.turn) ? target.turn : undefined,
    time: Number.isFinite(target.time) ? target.time : undefined,
    ...(selection.node.kind === 'assistant-step' ? { part: 'response' } : {}),
    ...(selection.callId !== null && selection.callId !== undefined ? { callId: selection.callId } : {}),
    ...(selection.callPath !== null && selection.callPath !== undefined ? { callPath: selection.callPath } : {}),
  }
  return {
    match: synthetic,
    highlight: null,
    key: selection.key,
    channel,
    nodeKind: selection.node.kind,
  }
}
