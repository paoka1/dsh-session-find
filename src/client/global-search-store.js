/**
 * External store for the global-search view.
 *
 * The dedicated view is an ordinary main-panel occupant, so it unmounts when
 * the reader opens a Session. Query text, filters, and results live here
 * instead of in component state so returning to the view restores the search
 * without writing query text to disk. Search requests are cancelled when the
 * query or filters change, and an explicit Cancel leaves a visible state
 * rather than silently dropping progress.
 */
import { fetchGlobalSearch, GlobalSearchError } from './global-search-api.js'

/** Canonical content scopes. */
export const GLOBAL_SEARCH_SCOPE_ORDER = ['text', 'tool']

/** Scopes selected in a fresh view. */
export const DEFAULT_GLOBAL_SEARCH_SCOPES = ['text']

/** Delay between the last keystroke and a live search request. */
export const GLOBAL_SEARCH_DEBOUNCE_MS = 300

/**
 * Keep only known scopes in canonical order.
 * @param scopes - requested scopes.
 * @returns canonical scopes.
 */
function canonicalScopes(scopes) {
  if (!Array.isArray(scopes)) return []
  return GLOBAL_SEARCH_SCOPE_ORDER.filter(scope => scopes.includes(scope))
}

/**
 * Build a fresh filter state.
 * @returns filter object.
 */
function emptyFilters() {
  return {
    workspaceId: null,
    includeArchived: false,
    includeSessionIds: [],
    excludeSessionIds: [],
  }
}

/**
 * Compare two string arrays in order.
 * @param left - first array.
 * @param right - second array.
 * @returns whether they are equal.
 */
function sameArray(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

/**
 * Compare two normalized filter objects.
 * @param left - first filter.
 * @param right - second filter.
 * @returns whether every field is equal.
 */
function sameFilters(left, right) {
  return left.workspaceId === right.workspaceId
    && left.includeArchived === right.includeArchived
    && sameArray(left.includeSessionIds, right.includeSessionIds)
    && sameArray(left.excludeSessionIds, right.excludeSessionIds)
}

/**
 * Remove selected Session ids that are no longer eligible under a new filter.
 * @param ids - current selected ids.
 * @param eligibleIds - eligible ids, or null to skip pruning.
 * @returns pruned ids.
 */
function pruneIds(ids, eligibleIds) {
  if (!Array.isArray(eligibleIds)) return ids
  const eligible = new Set(eligibleIds)
  return ids.filter(id => eligible.has(id))
}

/**
 * Turn a thrown request failure into the store's bounded error record.
 * @param error - thrown failure.
 * @returns error code and optional status.
 */
function errorRecord(error) {
  const code = typeof error?.code === 'string' && error.code.length > 0
    ? error.code
    : error instanceof GlobalSearchError
      ? error.code
      : 'search-failed'
  const status = Number.isInteger(error?.status) ? error.status : 0
  return status > 0 ? { code, status } : { code }
}

/**
 * Validate one injected/normalized page.
 * @param page - search result.
 * @returns whether the page is usable.
 */
function isPage(page) {
  return page !== null
    && typeof page === 'object'
    && Array.isArray(page.groups)
    && (page.nextCursor === null
      || (typeof page.nextCursor === 'string' && page.nextCursor.length > 0))
}

/**
 * Create the global-search store.
 * @param options - optional search function and debounce delay for tests.
 * @returns external store.
 */
export function createGlobalSearchStore(options = {}) {
  const search = typeof options.search === 'function' ? options.search : fetchGlobalSearch
  const debounceMs = Number.isFinite(options.debounceMs)
    ? Math.max(0, options.debounceMs)
    : GLOBAL_SEARCH_DEBOUNCE_MS

  let snapshot = {
    query: '',
    scopes: [...DEFAULT_GLOBAL_SEARCH_SCOPES],
    filters: emptyFilters(),
    status: 'idle',
    error: null,
    errorPhase: null,
    groups: [],
    nextCursor: null,
    resultQuery: '',
    resultScopes: [...DEFAULT_GLOBAL_SEARCH_SCOPES],
    focusPending: false,
  }
  const listeners = new Set()
  let timer
    let pendingDebounceResolve = null
    let active = null
    let generation = 0
    let scrollMemory = 0
    let focusMemory = null

  const emit = () => {
    for (const listener of [...listeners]) listener()
  }
  const update = (patch) => {
    snapshot = { ...snapshot, ...patch }
    emit()
  }
  const clearTimer = () => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }
  const resolveDebounce = () => {
    const resolve = pendingDebounceResolve
    pendingDebounceResolve = null
    resolve?.()
  }
  const stopActive = () => {
    const current = active
    active = null
    current?.controller?.abort()
  }
  const invalidate = () => {
    clearTimer()
    resolveDebounce()
    stopActive()
    generation += 1
    return generation
  }

  /**
   * Build the request for the current query, scopes, filters, and cursor.
   * @param state - store state.
   * @param cursor - optional page cursor.
   * @returns request body without the action field.
   */
  const buildRequest = (state, cursor) => {
    const filters = state.filters
    return {
      query: state.query.trim(),
      scopes: canonicalScopes(state.scopes),
      includeSessionIds: filters.includeSessionIds.length === 0
        ? null
        : [...filters.includeSessionIds].sort(),
      excludeSessionIds: [...filters.excludeSessionIds].sort(),
      workspaceId: filters.workspaceId,
      includeArchived: filters.includeArchived,
      cursor: cursor ?? null,
    }
  }

  /**
   * Perform one fresh search after the caller has updated the query or filters.
   * @param debounce - whether to wait for typing to settle.
   * @returns completion of the request or its cancellation.
   */
  const startNewSearch = ({ debounce }) => {
    const token = invalidate()
    const current = snapshot
    const query = current.query.trim()
    const scopes = canonicalScopes(current.scopes)
    if (query.length === 0 || scopes.length === 0) {
      update({
        status: 'idle',
        error: null,
        errorPhase: null,
        groups: [],
        nextCursor: null,
        resultQuery: query,
        resultScopes: scopes,
      })
      return Promise.resolve()
    }
    const request = buildRequest(current, null)
    update({
      status: 'loading',
      error: null,
      errorPhase: null,
      groups: [],
      nextCursor: null,
      resultQuery: query,
      resultScopes: scopes,
    })
    if (debounce && debounceMs > 0) {
      return new Promise(resolve => {
        pendingDebounceResolve = resolve
        timer = setTimeout(() => {
          timer = undefined
          pendingDebounceResolve = null
          void executeSearch(token, request).then(resolve, resolve)
        }, debounceMs)
      })
    }
    return executeSearch(token, request)
  }

  /**
   * Execute and install one fresh search.
   * @param token - generation token.
   * @param request - request body.
   * @returns completion.
   */
  const executeSearch = async (token, request) => {
    const controller = new AbortController()
    active = { kind: 'search', token, controller }
    try {
      const page = await search(request, controller.signal)
      if (token !== generation) return
      if (!isPage(page)) {
        update({
          status: 'error',
          error: { code: 'invalid-response' },
          errorPhase: 'search',
          groups: [],
          nextCursor: null,
        })
        return
      }
      update({
        status: 'ready',
        error: null,
        errorPhase: null,
        groups: page.groups,
        nextCursor: page.nextCursor,
      })
    } catch (error) {
      if (token !== generation || controller.signal.aborted || error?.name === 'AbortError') return
      update({
        status: 'error',
        error: errorRecord(error),
        errorPhase: 'search',
        groups: [],
        nextCursor: null,
      })
    } finally {
      if (active?.controller === controller) active = null
    }
  }

  /**
   * Execute and append one continuation page.
   * @param token - generation token.
   * @param request - request body.
   * @param usedCursor - cursor that produced this page.
   * @returns completion.
   */
  const executeLoadMore = async (token, request, usedCursor) => {
    const controller = new AbortController()
    active = { kind: 'loadMore', token, controller }
    try {
      const page = await search(request, controller.signal)
      if (token !== generation) return
      if (!isPage(page)) {
        update({ status: 'ready', error: { code: 'invalid-response' }, errorPhase: 'loadMore' })
        return
      }
      if (page.nextCursor === usedCursor) {
        update({
          status: 'error',
          error: { code: 'cursor-expired' },
          errorPhase: 'search',
          groups: [],
          nextCursor: null,
        })
        return
      }
      const seen = new Set(snapshot.groups.map(group => group.sessionId))
      const appended = page.groups.filter(group => !seen.has(group.sessionId))
      update({
        status: 'ready',
        error: null,
        errorPhase: null,
        groups: [...snapshot.groups, ...appended],
        nextCursor: page.nextCursor,
      })
    } catch (error) {
      if (token !== generation || controller.signal.aborted || error?.name === 'AbortError') return
      const record = errorRecord(error)
      if (record.code === 'cursor-expired') {
        update({
          status: 'error',
          error: record,
          errorPhase: 'search',
          groups: [],
          nextCursor: null,
        })
      } else {
        update({ status: 'ready', error: record, errorPhase: 'loadMore' })
      }
    } finally {
      if (active?.controller === controller) active = null
    }
  }

  /**
   * Set the query and schedule a debounced search.
   * @param value - new query.
   * @returns completion of the resulting search, if any.
   */
  const setQuery = (value) => {
    const next = typeof value === 'string' ? value : ''
    if (next === snapshot.query) return Promise.resolve()
    update({ query: next })
    return startNewSearch({ debounce: true })
  }

  /**
   * Replace the selected scopes and search immediately.
   * @param scopes - requested scopes.
   * @returns completion.
   */
  const setScopes = (scopes) => {
    const next = canonicalScopes(scopes)
    if (sameArray(next, snapshot.scopes)) return Promise.resolve()
    update({ scopes: next })
    return startNewSearch({ debounce: false })
  }

  /**
   * Toggle one content scope.
   * @param scope - scope id.
   * @returns completion.
   */
  const toggleScope = (scope) => {
    if (!GLOBAL_SEARCH_SCOPE_ORDER.includes(scope)) return Promise.resolve()
    const next = snapshot.scopes.includes(scope)
      ? snapshot.scopes.filter(value => value !== scope)
      : canonicalScopes([...snapshot.scopes, scope])
    return setScopes(next)
  }

  /**
   * Search immediately with the current query and filters.
   * @returns completion.
   */
  const runNow = () => startNewSearch({ debounce: false })

  /**
   * Retry a failed fresh search.
   * @returns completion.
   */
  const retrySearch = () => startNewSearch({ debounce: false })

  /**
   * Load the next page without clearing current results.
   * @returns completion.
   */
  const loadMore = () => {
    const current = snapshot
    if (current.status !== 'ready' || current.nextCursor === null) return Promise.resolve()
    const token = invalidate()
    const request = buildRequest(current, current.nextCursor)
    update({ status: 'loadingMore', error: null, errorPhase: null })
    return executeLoadMore(token, request, current.nextCursor)
  }

  /**
   * Retry a failed continuation without clearing current results.
   * @returns completion.
   */
  const retryLoadMore = () => loadMore()

  /**
   * Dismiss an inline continuation failure without discarding loaded results.
   * @returns nothing.
   */
  const dismissError = () => {
    if (snapshot.errorPhase !== 'loadMore') return
    update({ error: null, errorPhase: null })
  }

  /**
   * Cancel a pending debounce or in-flight request.
   * @returns nothing.
   */
  const cancel = () => {
    if (snapshot.status === 'loading') {
      invalidate()
      update({
        status: 'cancelled',
        error: null,
        errorPhase: null,
        groups: [],
        nextCursor: null,
      })
      return
    }
    if (snapshot.status === 'loadingMore') {
      invalidate()
      update({ status: 'ready', error: null, errorPhase: null })
    }
  }

  /**
   * Update one filter while preserving selected sessions that remain eligible.
   * @param patch - new workspace/archive fields.
   * @param eligibleIds - selected Session ids to keep, or null to skip pruning.
   * @returns completion.
   */
  const applyFilters = (patch, eligibleIds) => {
    const current = snapshot.filters
    const next = {
      ...current,
      ...patch,
      includeSessionIds: pruneIds(current.includeSessionIds, eligibleIds),
      excludeSessionIds: pruneIds(current.excludeSessionIds, eligibleIds),
    }
    if (sameFilters(current, next)) return Promise.resolve()
    update({ filters: next })
    return startNewSearch({ debounce: false })
  }

  /**
   * Select one workspace, or null for all workspaces.
   * @param workspaceId - workspace id or null.
   * @param eligibleIds - selected sessions to keep.
   * @returns completion.
   */
  const setWorkspace = (workspaceId, eligibleIds) => {
    const next = typeof workspaceId === 'string' && workspaceId.length > 0 ? workspaceId : null
    return applyFilters({ workspaceId: next }, eligibleIds)
  }

  /**
   * Toggle archived-session visibility.
   * @param value - whether archived sessions are searchable.
   * @param eligibleIds - selected sessions to keep.
   * @returns completion.
   */
  const setIncludeArchived = (value, eligibleIds) => {
    return applyFilters({ includeArchived: value === true }, eligibleIds)
  }

  /**
   * Toggle one Session in the include list.
   * @param sessionId - Session id.
   * @returns completion.
   */
  const toggleIncludeSession = (sessionId) => {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return Promise.resolve()
    const filters = snapshot.filters
    const included = filters.includeSessionIds.includes(sessionId)
    const includeSessionIds = included
      ? filters.includeSessionIds.filter(id => id !== sessionId)
      : [...filters.includeSessionIds, sessionId]
    const excludeSessionIds = included
      ? filters.excludeSessionIds
      : filters.excludeSessionIds.filter(id => id !== sessionId)
    if (sameFilters(filters, { ...filters, includeSessionIds, excludeSessionIds })) return Promise.resolve()
    update({ filters: { ...filters, includeSessionIds, excludeSessionIds } })
    return startNewSearch({ debounce: false })
  }

  /**
   * Toggle one Session in the exclude list.
   * @param sessionId - Session id.
   * @returns completion.
   */
  const toggleExcludeSession = (sessionId) => {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return Promise.resolve()
    const filters = snapshot.filters
    const excluded = filters.excludeSessionIds.includes(sessionId)
    const excludeSessionIds = excluded
      ? filters.excludeSessionIds.filter(id => id !== sessionId)
      : [...filters.excludeSessionIds, sessionId]
    const includeSessionIds = excluded
      ? filters.includeSessionIds
      : filters.includeSessionIds.filter(id => id !== sessionId)
    if (sameFilters(filters, { ...filters, includeSessionIds, excludeSessionIds })) return Promise.resolve()
    update({ filters: { ...filters, includeSessionIds, excludeSessionIds } })
    return startNewSearch({ debounce: false })
  }

  /**
   * Remove one Session from both selected-session lists.
   * @param sessionId - Session id.
   * @returns completion.
   */
  const removeSessionFilter = (sessionId) => {
    const filters = snapshot.filters
    const includeSessionIds = filters.includeSessionIds.filter(id => id !== sessionId)
    const excludeSessionIds = filters.excludeSessionIds.filter(id => id !== sessionId)
    if (sameArray(filters.includeSessionIds, includeSessionIds)
      && sameArray(filters.excludeSessionIds, excludeSessionIds)) return Promise.resolve()
    update({ filters: { ...filters, includeSessionIds, excludeSessionIds } })
    return startNewSearch({ debounce: false })
  }

  /**
   * Clear only selected-session filters.
   * @returns completion.
   */
  const clearSessionFilters = () => {
    const filters = snapshot.filters
    if (filters.includeSessionIds.length === 0 && filters.excludeSessionIds.length === 0) return Promise.resolve()
    update({ filters: { ...filters, includeSessionIds: [], excludeSessionIds: [] } })
    return startNewSearch({ debounce: false })
  }

  /**
   * Clear workspace and archived-visibility filters as well as selected Sessions.
   * @returns completion.
   */
  const clearFilters = () => {
    if (sameFilters(snapshot.filters, emptyFilters())) return Promise.resolve()
    update({ filters: emptyFilters() })
    return startNewSearch({ debounce: false })
  }

  /**
   * Ask the mounted view to focus its query field on its next render.
   * @returns nothing.
   */
  const requestFocus = () => {
    if (!snapshot.focusPending) update({ focusPending: true })
  }

  /**
   * Mark the focus request handled.
   * @returns nothing.
   */
  const consumeFocus = () => {
    if (snapshot.focusPending) update({ focusPending: false })
  }

  /**
   * Stop all work and drop subscribers when the plugin unloads.
   * @returns nothing.
   */
    const dispose = () => {
      invalidate()
      listeners.clear()
      scrollMemory = 0
      focusMemory = null
    }

    const getScrollMemory = () => scrollMemory
    const setScrollMemory = (value) => {
      scrollMemory = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
    }
    const getFocusMemory = () => focusMemory
    const setFocusMemory = (value) => {
      focusMemory = typeof value === 'string' && value.length > 0 ? value : null
    }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    setQuery,
    setScopes,
    toggleScope,
    runNow,
    retrySearch,
    loadMore,
    retryLoadMore,
    dismissError,
    cancel,
    setWorkspace,
    setIncludeArchived,
    toggleIncludeSession,
    toggleExcludeSession,
    removeSessionFilter,
    clearSessionFilters,
    clearFilters,
      requestFocus,
      consumeFocus,
      getScrollMemory,
      setScrollMemory,
      getFocusMemory,
      setFocusMemory,
      dispose,
  }
}
