/**
 * DOM helpers that reveal folded Chat content before a match is positioned.
 *
 * The find bar only uses Chat's rendered row markers and native disclosure
 * controls. It never injects markup or changes Chat's presentation settings.
 */

/** Wait one animation frame, falling back to a task in a background page. */
function nextFrame() {
  if (typeof requestAnimationFrame === 'function') {
    return new Promise(resolve => requestAnimationFrame(() => { resolve() }))
  }
  return new Promise(resolve => { setTimeout(resolve, 0) })
}

/** Wait for React to commit the state changes caused by a disclosure click. */
async function settle() {
  await nextFrame()
  await nextFrame()
}

/**
 * Whether a row is currently withheld by a Chat fold, a closing fold, a
 * CSS-hidden ancestor, or a zero-layout state.
 * @param element - rendered Chat row or target element.
 * @returns true when the element has no usable rendered geometry.
 */
function isHidden(element) {
  if (element === null || element === undefined) return true
  if (element.closest('[hidden]') !== null) return true
  if (element.closest('[data-chat-motion="collapse"]') !== null) return true
  if (element.closest('[data-turn-process-hidden]') !== null) return true
  return element.getClientRects().length === 0
}

/**
 * Activate a disclosure without keeping focus on Chat's control.
 * @param control - clickable disclosure element or button.
 * @returns whether a control was clicked.
 */
function clickWithoutFocusTheft(control) {
  if (control === null || control === undefined) return false
  const previous = document.activeElement
  control.click()
  const active = document.activeElement
  if (active !== previous && control.contains(active)) {
    if (previous instanceof HTMLElement && previous.isConnected && previous !== document.body) {
      previous.focus({ preventScroll: true })
    } else {
      control.blur()
    }
  }
  return true
}

/**
 * All Chat rows for a match's node key, including rows still hidden by folds.
 * @param root - conversation root.
 * @param match - search match carrying key and node kind.
 * @returns matching row elements in document order.
 */
function rowsForMatch(root, match) {
  if (root === null || root === undefined || match === null || match === undefined) return []
  if (typeof match.key !== 'string') return []
  const rows = []
  for (const row of root.querySelectorAll('[data-chat-node-key]')) {
    if (row.getAttribute('data-chat-node-key') !== match.key) continue
    const kind = row.getAttribute('data-chat-flow-kind')
    if (typeof match.nodeKind === 'string' && kind !== null && kind !== match.nodeKind) continue
    rows.push(row)
  }
  const owned = rows.filter(row => row.closest('[data-conversation-session]') === root)
  return owned.length > 0 ? owned : rows
}

/**
 * Pick the Chat row for a match, preferring the channel's group part.
 * @param root - conversation root.
 * @param match - search match with key, part, and node kind.
 * @returns the preferred row, including hidden rows, or null.
 */
export function findMatchRow(root, match) {
  const rows = rowsForMatch(root, match)
  if (rows.length === 0) return null
  if (match.part === 'reasoning' || match.part === 'response') {
    const exact = rows.filter(row => row.getAttribute('data-chat-group-part') === match.part)
    if (exact.length > 0) return exact.find(row => !isHidden(row)) ?? exact[0]
    const unsplit = rows.filter(row => row.getAttribute('data-chat-group-part') === null)
    if (unsplit.length > 0) return unsplit.find(row => !isHidden(row)) ?? unsplit[0]
  }
  return rows.find(row => !isHidden(row)) ?? rows[0]
}

/**
 * Resolve the Turn number belonging to a Chat row.
 * @param row - Chat row.
 * @param match - search match fallback metadata.
 * @returns the Turn number as a string, or null.
 */
function turnFor(row, match) {
  const own = row.getAttribute('data-chat-turn')
  if (own !== null && own.length > 0) return own
  const ancestor = row.closest('[data-chat-turn]')
  if (ancestor !== null) return ancestor.getAttribute('data-chat-turn')
  return match.turn === null || match.turn === undefined ? null : String(match.turn)
}

/**
 * Open the whole-Turn process disclosure when it is closed.
 * @param root - conversation root.
 * @param row - target Chat row.
 * @param match - search match metadata.
 * @returns whether a control was clicked.
 */
function openWholeTurn(root, row, match) {
  const turn = turnFor(row, match)
  if (turn === null) return false
  const flow = row.closest('[data-slot="conversation.chat.flow"]')
  const scope = flow ?? root
  for (const button of scope.querySelectorAll('button[data-turn-process]')) {
    if (flow !== null && button.closest('[data-slot="conversation.chat.flow"]') !== flow) continue
    if (button.getAttribute('data-turn-process') !== turn) continue
    if (button.disabled === true || button.getAttribute('aria-expanded') !== 'false') return false
    return clickWithoutFocusTheft(button)
  }
  return false
}

/**
 * Open the nearest closed process group above a row, walking outward through
 * nested groups.
 * @param row - target Chat row.
 * @returns whether a group header was clicked.
 */
function openGroupAncestor(row) {
  let group = row.closest('[data-chat-group-key]')
  while (group !== null) {
    const header = group.querySelector(':scope > div:first-child')
    const button = header === null ? null : header.querySelector('button[aria-controls]')
    if (button !== null && button.getAttribute('aria-expanded') === 'false') {
      return clickWithoutFocusTheft(button)
    }
    group = group.parentElement?.closest('[data-chat-group-key]') ?? null
  }
  return false
}

/**
 * Open the disclosure that belongs to the supplied element, ignoring any
 * nested disclosures inside its content.
 * @param container - Chat row, reasoning row, Tool row, or Program row.
 * @returns whether its own closed disclosure was clicked.
 */
function openOwnDisclosure(container) {
  if (container === null || container === undefined) return false
  const header = container.querySelector('[data-disclosure-header]')
  if (header === null) return false
  const row = header.querySelector('[data-disclosure-row][aria-expanded="false"]')
  if (row !== null) return clickWithoutFocusTheft(row)
  const button = header.querySelector('button[aria-expanded="false"]')
  return button === null ? false : clickWithoutFocusTheft(button)
}

/**
 * Find a call element by its durable call id.
 * @param container - subtree to search.
 * @param callId - Tool call identity.
 * @returns the call row or null.
 */
function findCallElement(container, callId) {
  if (typeof callId !== 'string' || callId.length === 0) return null
  for (const element of container.querySelectorAll('[data-chat-call-id]')) {
    if (element.getAttribute('data-chat-call-id') === callId) return element
  }
  return null
}

/**
 * Find an element inside a call whose nearest owning call is the supplied call.
 * @param callElement - one Tool call row.
 * @param selector - marker belonging to the call itself.
 * @returns the owned element, or null.
 */
function findOwnedInCall(callElement, selector) {
  if (callElement.matches(selector)) return callElement
  for (const element of callElement.querySelectorAll(selector)) {
    if (element.closest('[data-chat-call-id]') === callElement) return element
  }
  return null
}

/**
 * Find the ProgramCallRow owned by one call (code tools only).
 * @param callElement - one Tool call row.
 * @returns the owned ProgramCallRow, or null.
 */
function findOwnProgram(callElement) {
  return findOwnedInCall(callElement, '[data-program-call]')
}

/**
 * Find the ToolRow rendered for one call, excluding nested child calls.
 * @param callElement - one Tool call row.
 * @returns the owned ToolRow, or null.
 */
function findOwnTool(callElement) {
  return findOwnedInCall(callElement, '[data-tool]')
}

/**
 * Find the omission control for one call's direct sub-call list.
 * @param callElement - one Tool call row.
 * @returns the owned omission control, or null.
 */
function findOwnOmission(callElement) {
  for (const element of callElement.querySelectorAll('[data-subcalls-omitted]')) {
    if (element.closest('[data-chat-call-id]') === callElement) return element
  }
  return null
}

/**
 * Complete call path for a Tool match.
 * @param match - search match carrying call metadata.
 * @returns root-to-target call ids.
 */
function toolPath(match) {
  if (Array.isArray(match.callPath)) {
    const path = match.callPath.filter(id => typeof id === 'string' && id.length > 0)
    if (path.length > 0) return path
  }
  return typeof match.callId === 'string' && match.callId.length > 0 ? [match.callId] : []
}

/**
 * Open the Program rows and omitted sub-call lists needed to reach a Tool call.
 * @param row - the Chat row that owns the Tool tree.
 * @param match - Tool search match.
 * @param isCancelled - cancellation probe.
 * @returns the target element and whether any fold was opened.
 */
async function openToolMatch(row, match, isCancelled) {
  const path = toolPath(match)
  if (path.length === 0) return { target: row, revealed: false }
  let revealed = false
  let current = null

  for (let index = 0; index < path.length; index += 1) {
    if (isCancelled()) return { target: null, revealed }
    const callId = path[index]
    let call = findCallElement(row, callId)
    if (call === null && index > 0) {
      const parent = findCallElement(row, path[index - 1])
      if (parent !== null) {
        const program = findOwnProgram(parent)
        if (program !== null && openOwnDisclosure(program)) {
          revealed = true
          await settle()
          if (isCancelled()) return { target: null, revealed }
        }
        for (let omitted = 0; omitted < 24 && call === null; omitted += 1) {
          call = findCallElement(row, callId)
          if (call !== null) break
          const omission = findOwnOmission(parent)
          if (omission === null) break
          clickWithoutFocusTheft(omission)
          revealed = true
          await settle()
          if (isCancelled()) return { target: null, revealed }
        }
      }
    }
    if (call === null) return { target: null, revealed }
    current = call
    if (index < path.length - 1) {
      const program = findOwnProgram(call)
      if (program !== null && openOwnDisclosure(program)) {
        revealed = true
        await settle()
      }
    }
  }

  if (current === null) return { target: null, revealed }
  const program = findOwnProgram(current)
  if (program !== null && openOwnDisclosure(program)) {
    revealed = true
    await settle()
  }
  if (isCancelled()) return { target: null, revealed }
  const tool = findOwnTool(current)
  if (tool !== null && openOwnDisclosure(tool)) {
    revealed = true
    await settle()
  }
  return { target: tool ?? current, revealed }
}

/**
 * Wait for the target's layout to stop changing after folds open.
 * @param element - target row or Tool row.
 * @param isCancelled - cancellation probe.
 * @returns nothing; gives up after 600 ms.
 */
async function waitForStableTarget(element, isCancelled) {
  if (element === null || element === undefined) return
  const started = performance.now()
  let previous = null
  let stable = 0
  while (!isCancelled()) {
    const rect = element.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      if (previous !== null
        && Math.abs(previous.top - rect.top) <= 0.5
        && Math.abs(previous.height - rect.height) <= 0.5) {
        stable += 1
      } else {
        stable = 0
      }
      previous = rect
      if (stable >= 2) return
    }
    if (performance.now() - started > 600) return
    await nextFrame()
  }
}

/**
 * Wait for Chat's shared fold motion to clear above the target.
 * @param element - target row or Tool row.
 * @param isCancelled - cancellation probe.
 * @returns nothing; gives up after 800 ms.
 */
async function waitForFoldMotion(element, isCancelled) {
  if (element.closest('[data-chat-motion]') === null) return
  const started = performance.now()
  while (!isCancelled()) {
    if (element.closest('[data-chat-motion]') === null) return
    if (performance.now() - started > 800) return
    await nextFrame()
  }
}

/**
 * Resolve the already-revealed target used by repeated scroll positioning.
 * @param root - conversation root.
 * @param match - search match.
 * @returns the current target element, or null.
 */
export function resolveRevealedTarget(root, match) {
  const row = findMatchRow(root, match)
  if (row === null) return null
  if (match.channel !== 'tool') return row
  const path = toolPath(match)
  if (path.length === 0) return row
  const call = findCallElement(row, path[path.length - 1])
  if (call === null) return row
  return findOwnTool(call) ?? call
}

/**
 * Reveal a match's Chat row and channel-specific inner disclosures.
 * @param root - conversation root.
 * @param match - search match.
 * @param options - cancellation probe supplied by the find bar.
 * @returns the visible target element, or null when it cannot be revealed.
 */
export async function revealMatchTarget(root, match, { isCancelled = () => false } = {}) {
  if (root === null || root === undefined) return null
  let revealed = false
  let forceTurn = match.channel === 'reasoning'

  for (let pass = 0; pass < 6; pass += 1) {
    if (isCancelled()) return null
    const row = findMatchRow(root, match)
    if (row === null) return null
    let acted = false
    if (forceTurn) {
      forceTurn = false
      if (openWholeTurn(root, row, match)) {
        revealed = true
        acted = true
        await settle()
      }
    }
    if (!acted && isHidden(row)) {
      if (openWholeTurn(root, row, match) || openGroupAncestor(row)) {
        revealed = true
        acted = true
        await settle()
      }
    }
    if (!acted) break
  }

  let row = findMatchRow(root, match)
  if (row === null || isHidden(row)) return null
  let target = row

  if (match.channel === 'context') {
    if (match.nodeKind === 'turn-trigger') {
      const button = row.querySelector('[data-turn-trigger] button[aria-expanded="false"]')
      if (button !== null) {
        if (clickWithoutFocusTheft(button)) {
          revealed = true
          await settle()
        }
      }
    } else if (openOwnDisclosure(row)) {
      revealed = true
      await settle()
    }
  } else if (match.channel === 'reasoning') {
    for (const think of row.querySelectorAll('[data-variant="think"]')) {
      if (isCancelled()) return null
      if (openOwnDisclosure(think)) {
        revealed = true
        await settle()
      }
    }
  } else if (match.channel === 'tool') {
    const opened = await openToolMatch(row, match, isCancelled)
    if (opened.target === null) return null
    target = opened.target
    revealed = revealed || opened.revealed
  }

  if (isCancelled()) return null
  const hasMotion = target.closest('[data-chat-motion]') !== null
  if (revealed || hasMotion) {
    await waitForFoldMotion(target, isCancelled)
    await waitForStableTarget(target, isCancelled)
  }
  if (isCancelled()) return null
  const current = resolveRevealedTarget(root, match) ?? target
  if (isHidden(current)) return null
  return current
}
