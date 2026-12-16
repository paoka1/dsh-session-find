/**
 * Turn a Chat target snapshot into the plain documents the search core accepts.
 *
 * Version 0.1 searches only visible user and assistant prose. Reasoning blocks
 * and tool calls stay out of the extracted text by design; the channel filters
 * planned in docs/ROADMAP.md extend this module, not the UI or the query engine.
 */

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
 * Extract the searchable, visible conversation documents from a Chat snapshot.
 * @param chat - Chat target snapshot with `order` and a keyed `nodes.get`.
 * @returns documents in display order; empty when no usable snapshot exists.
 */
export function extractSearchDocuments(chat) {
  if (chat === null || chat === undefined || !Array.isArray(chat.order)) return []
  if (chat.nodes === null || chat.nodes === undefined || typeof chat.nodes.get !== 'function') return []
  const documents = []

  for (const orderKey of chat.order) {
    const node = chat.nodes.get(orderKey)
    if (node === null || node === undefined || typeof node !== 'object' || node.visibility === 'hidden') continue
    const key = typeof node.key === 'string' ? node.key : orderKey
    const data = node.data
    if (typeof key !== 'string' || data === null || data === undefined || typeof data !== 'object') continue

    if (node.kind === 'user' || node.kind === 'steering') {
      const text = userText(data.content)
      if (text.trim().length === 0) continue
      documents.push({
        id: key,
        key,
        role: 'user',
        text,
        seq: data.seq,
        turn: undefined,
        time: data.time,
      })
      continue
    }

    if (node.kind === 'assistant-step') {
      const text = assistantText(data.blocks)
      if (text.trim().length === 0) continue
      documents.push({
        id: key,
        key,
        role: 'assistant',
        text,
        seq: node.anchorSeq,
        turn: data.turn,
        time: data.time,
      })
    }
  }

  return documents
}
