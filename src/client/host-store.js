/**
 * Per-Session external store for one find-bar instance.
 *
 * The header entry owns the React UI, while the shortcut command needs to open
 * and refocus that UI from outside React. Keeping the tiny open/focus state in
 * this store lets both owners coordinate without putting React state on a
 * Context or reaching into the DOM.
 */

/**
 * Create the find-bar store for one mounted Session header entry.
 * @param sessionId - Session whose conversation the entry searches.
 * @param takeOrder - allocator for a monotonic mount order.
 * @returns an external store plus open, focus, and lifecycle methods.
 */
export function createHostStore(sessionId, takeOrder) {
  /** @type {{ open: boolean, focusRequest: number }} */
  let snapshot = { open: false, focusRequest: 0 }
  const listeners = new Set()
  let mounted = false
  let mountOrder = -1
  let trigger = null

  const emit = () => {
    for (const listener of [...listeners]) listener()
  }
  const update = (patch) => {
    snapshot = { ...snapshot, ...patch }
    emit()
  }

  return {
    sessionId,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    get mounted() {
      return mounted
    },
    get mountOrder() {
      return mountOrder
    },
    mount(element = null) {
      mounted = true
      mountOrder = takeOrder()
      trigger = element ?? null
    },
    unmount() {
      mounted = false
      mountOrder = -1
      trigger = null
      if (snapshot.open) update({ open: false })
    },
    isTriggerVisible() {
      return mounted
        && trigger !== null
        && trigger.isConnected === true
        && trigger.getClientRects().length > 0
    },
    open() {
      update({ open: true, focusRequest: snapshot.focusRequest + 1 })
    },
    focus() {
      update({ focusRequest: snapshot.focusRequest + 1 })
    },
    close() {
      if (snapshot.open) update({ open: false })
    },
  }
}
