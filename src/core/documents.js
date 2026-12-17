/**
 * Turn a Chat target snapshot into the plain documents the search core accepts.
 *
 * Each document belongs to one searchable channel. Message prose stays the
 * default; callers opt into reasoning, tool, and context documents explicitly.
 */
import { DEFAULT_SEARCH_CHANNELS, SEARCH_CHANNELS } from './channels.js'

/**
 * Join textual content blocks with a display separator.
 * @param blocks - raw ContentBlock list from a user message.
 * @returns joined text, skipping images, files, and malformed blocks.
 */
function userText(blocks) {
  if (!Array.isArray(blocks)) return ''
  const parts = []
  for (const block of blocks) {
    if (block !== null && block !== undefined && block.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text)
    }
  }
  return parts.join('\n')
}

/**
 * Join assistant prose blocks while leaving reasoning and tool calls out.
 * @param blocks - ordered Chat AssistantBlock list.
 * @returns joined prose, or the empty string when the message has no prose.
 */
function assistantText(blocks) {
  if (!Array.isArray(blocks)) return ''
  const parts = []
  for (const block of blocks) {
    if (block !== null && block !== undefined && block.kind === 'text' && typeof block.text === 'string') {
      parts.push(block.text)
    }
  }
  return parts.join('\n\n')
}

/**
 * Join assistant reasoning blocks while leaving reply text and tool calls out.
 * @param blocks - ordered Chat AssistantBlock list.
 * @returns joined reasoning, or the empty string when there is none.
 */
function assistantReasoning(blocks) {
  if (!Array.isArray(blocks)) return ''
  const parts = []
  for (const block of blocks) {
    if (block !== null && block !== undefined && block.kind === 'reasoning' && typeof block.text === 'string') {
      parts.push(block.text)
    }
  }
  return parts.join('\n\n')
}

/**
 * Visible text carried by a context message. Ordinary context uses its text
 * blocks; a tool-change context shows the added or removed tool names.
 * @param data - Chat context or turn-trigger node data.
 * @returns visible context text, or the empty string.
 */
function contextText(data) {
  const content = data.content
  const text = userText(content)
  if (text.trim().length > 0) return text
  if (!Array.isArray(content) || content.length === 0) return ''
  const toolChange = content.every(block => block !== null && block !== undefined
    && (block.type === 'tool-addition' || block.type === 'tool-removal'))
  if (!toolChange) return ''
  const names = []
  for (const block of content) {
    if (typeof block.toolName === 'string' && block.toolName.length > 0) names.push(block.toolName)
  }
  return names.join('\n')
}

/**
 * Resolve a selected channel list to the known search channels.
 * @param channels - caller selection, omitted to search message prose only.
 * @returns a set of recognized channels.
 */
function selectedChannels(channels) {
  if (!Array.isArray(channels)) return new Set(DEFAULT_SEARCH_CHANNELS)
  return new Set(SEARCH_CHANNELS.filter(channel => channels.includes(channel)))
}

/**
 * Name carried by a root or nested Tool call.
 * @param block - Tool call lifecycle value.
 * @returns the tool name, or an empty string.
 */
function toolName(block) {
  const name = block.kind === 'tool-result' ? block.call?.name ?? block.name : block.name
  return typeof name === 'string' ? name : ''
}

/**
 * Raw arguments carried by a Tool call when they are available.
 * @param block - Tool call lifecycle value.
 * @returns argument text, or an empty string.
 */
function toolArguments(block) {
  const args = block.kind === 'tool-result' ? block.call?.argsRaw : block.argsRaw
  return typeof args === 'string' ? args : ''
}

/**
 * Searchable text of a settled Tool result, including its error when present.
 * @param block - Tool call lifecycle value.
 * @returns result text, or an empty string for an unsettled call.
 */
function toolResult(block) {
  if (block.kind !== 'tool-result') return ''
  const parts = []
  const content = userText(block.content)
  if (content.trim().length > 0) parts.push(content)
  if (block.isError) {
    const error = block.error
    const fields = []
    if (typeof error?.name === 'string' && error.name.length > 0) fields.push(error.name)
    if (typeof error?.code === 'string' && error.code.length > 0) fields.push(error.code)
    if (typeof error?.reason === 'string' && error.reason.length > 0) fields.push(error.reason)
    if (fields.length > 0) parts.push(fields.join(': '))
  }
  return parts.join('\n\n')
}

/**
 * Visible text of a system-prompt row. An opaque prompt uses its rendered
 * text; a section reading uses the notices and section text actually shown in
 * that row.
 * @param data - Chat system-prompt node data.
 * @returns visible prompt text, or an empty string.
 */
function systemPromptText(data) {
  const message = data.message
  if (message !== null && message !== undefined && typeof message === 'object') {
    const parts = []
    if (Array.isArray(message.notices)) {
      for (const notice of message.notices) {
        if (typeof notice === 'string' && notice.trim().length > 0) parts.push(notice)
      }
    }
    if (Array.isArray(message.changes)) {
      for (const change of message.changes) {
        if (change === null || change === undefined || typeof change !== 'object') continue
        if (Array.isArray(change.notices)) {
          for (const notice of change.notices) {
            if (typeof notice === 'string' && notice.trim().length > 0) parts.push(notice)
          }
        }
        if (typeof change.text === 'string' && change.text.trim().length > 0) parts.push(change.text)
      }
    }
    return parts.join('\n\n')
  }
  return typeof data.text === 'string' ? data.text : ''
}

/**
 * Append one document for every call in a Tool tree, in render order.
 * @param node - Chat tool-call node.
 * @param key - stable Chat node key.
 * @param documents - output document list.
 * @param parentPath - ancestor call identities.
 * @returns nothing; call documents are appended.
 */
function collectToolDocuments(node, key, documents, parentPath) {
  const root = node.data?.root
  if (root === null || root === undefined || typeof root !== 'object') return
  const walk = (block, ancestors, index) => {
    if (block === null || block === undefined || typeof block !== 'object') return
    const rawCallId = typeof block.callId === 'string' && block.callId.length > 0 ? block.callId : `#${index}`
    const callPath = [...ancestors, rawCallId]
    const name = toolName(block)
    const text = [name, toolArguments(block), toolResult(block)]
      .filter(part => part.trim().length > 0)
      .join('\n\n')
    if (text.length > 0) {
      documents.push({
        id: `${key}:tool:${callPath.join('>')}`,
        key,
        role: 'tool',
        channel: 'tool',
        nodeKind: 'tool-call',
        callId: rawCallId,
        callPath,
        label: name.trim().length > 0 ? name : undefined,
        text,
        seq: node.anchorSeq,
        turn: typeof block.turn === 'number' ? block.turn : undefined,
        time: typeof block.time === 'number' ? block.time : undefined,
      })
    }
    if (Array.isArray(block.subCalls)) {
      for (let child = 0; child < block.subCalls.length; child += 1) {
        walk(block.subCalls[child], callPath, child)
      }
    }
  }
  walk(root, parentPath, 0)
}

/**
 * Extract the searchable, visible conversation documents from a Chat snapshot.
 * @param chat - Chat target snapshot with `order` and a keyed `nodes.get`.
 * @param channels - selected channel ids; omitted to search message prose only.
 * @returns documents in display order; empty when no usable snapshot exists.
 */
export function extractSearchDocuments(chat, channels) {
  if (chat === null || chat === undefined || !Array.isArray(chat.order)) return []
  if (chat.nodes === null || chat.nodes === undefined || typeof chat.nodes.get !== 'function') return []
  const selected = selectedChannels(channels)
  const documents = []

  for (const orderKey of chat.order) {
    const node = chat.nodes.get(orderKey)
    if (node === null || node === undefined || typeof node !== 'object' || node.visibility === 'hidden') continue
    const key = typeof node.key === 'string' ? node.key : orderKey
    const data = node.data
    if (typeof key !== 'string' || data === null || data === undefined || typeof data !== 'object') continue

    if (node.kind === 'user' || node.kind === 'steering') {
      if (!selected.has('text')) continue
      const text = userText(data.content)
      if (text.trim().length === 0) continue
      documents.push({
        id: key,
        key,
        role: 'user',
        channel: 'text',
        nodeKind: node.kind,
        text,
        seq: data.seq,
        turn: undefined,
        time: data.time,
      })
      continue
    }

    if (node.kind === 'assistant-step') {
      const candidates = []
      if (selected.has('text')) {
        const text = assistantText(data.blocks)
        if (text.trim().length > 0) {
          const first = data.blocks.findIndex(block =>
            block !== null && block !== undefined && block.kind === 'text'
            && typeof block.text === 'string' && block.text.trim().length > 0)
          candidates.push({
            index: first === -1 ? Number.POSITIVE_INFINITY : first,
            document: {
              id: key,
              key,
              role: 'assistant',
              channel: 'text',
              nodeKind: 'assistant-step',
              part: 'response',
              text,
              seq: node.anchorSeq,
              turn: data.turn,
              time: data.time,
            },
          })
        }
      }
      if (selected.has('reasoning')) {
        const reasoning = assistantReasoning(data.blocks)
        if (reasoning.trim().length > 0) {
          const first = data.blocks.findIndex(block =>
            block !== null && block !== undefined && block.kind === 'reasoning'
            && typeof block.text === 'string' && block.text.trim().length > 0)
          candidates.push({
            index: first === -1 ? Number.POSITIVE_INFINITY : first,
            document: {
              id: `${key}:reasoning`,
              key,
              role: 'assistant',
              channel: 'reasoning',
              nodeKind: 'assistant-step',
              part: 'reasoning',
              text: reasoning,
              seq: node.anchorSeq,
              turn: data.turn,
              time: data.time,
            },
          })
        }
      }
      candidates.sort((left, right) => left.index - right.index)
      for (const candidate of candidates) documents.push(candidate.document)
      continue
    }

    if (node.kind === 'tool-call') {
      if (selected.has('tool')) collectToolDocuments(node, key, documents, [])
      continue
    }

    if (node.kind === 'context' || node.kind === 'turn-trigger' || node.kind === 'system-prompt') {
      if (!selected.has('context')) continue
      const text = node.kind === 'system-prompt' ? systemPromptText(data) : contextText(data)
      if (text.trim().length === 0) continue
      const producerLabel = data.producer?.label
      documents.push({
        id: key,
        key,
        role: 'context',
        channel: 'context',
        nodeKind: node.kind,
        label: typeof producerLabel === 'string' && producerLabel.length > 0 ? producerLabel : undefined,
        text,
        seq: node.anchorSeq,
        turn: undefined,
        time: data.time,
      })
    }
  }

  return documents
}
