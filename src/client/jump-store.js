/**
 * One pending "open this Host match" request shared by the global view and
 * the target Session's mounted header helper.
 *
 * The global view queues a target and then asks the workspace to open the
 * Session. The target Session's find-bar mount consumes the request after it
 * has loaded history and revealed the matching Chat node. A newer target
 * replaces an older pending one; the old target's effect is cancelled by the
 * normal React cleanup.
 */

/**
 * Create the pending-jump store.
 * @returns external store with enqueue, completion, and clear methods.
 */
export function createJumpStore() {
  let snapshot = { request: null }
  let nextId = 0
  const listeners = new Set()

  const update = (request) => {
    snapshot = { request }
    for (const listener of [...listeners]) listener()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    /**
     * Replace the pending request with one new search result.
     * @param value - Session id, resolved Host target, query, and content scopes.
     * @returns the request's monotonic id.
     */
    enqueue(value) {
      const id = ++nextId
      const request = {
        id,
        sessionId: value.sessionId,
        target: value.target,
        query: typeof value.query === 'string' ? value.query : '',
        scopes: Array.isArray(value.scopes) ? value.scopes.slice() : [],
      }
      update(request)
      return id
    },
    /**
     * Clear the pending request only if it is still the one identified.
     * @param id - request id being completed.
     * @returns nothing.
     */
    complete(id) {
      if (snapshot.request?.id === id) update(null)
    },
    /** Drop any pending request. */
    clear() {
      if (snapshot.request !== null) update(null)
    },
  }
}
