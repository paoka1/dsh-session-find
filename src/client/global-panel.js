/**
 * Dedicated global-search view.
 *
 * The view owns no query state of its own: it subscribes to the plugin-level
 * search store so switching away to a Session and back preserves the query,
 * filters, and loaded page. It renders only through the main slot, never
 * wraps Chat renderers, and delegates opening a result to the Host target
 * resolver and the Session-scoped jump handler.
 */
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { GlobalSearchIcon, CloseGlyph, ChevronGlyph, NoticeGlyph } from './global-icons.js'
import { collectSearchableSessions, filterSessionRows } from './global-sessions.js'
import { GLOBAL_STYLES } from './global-styles.js'

const h = React.createElement
const SCOPES = ['text', 'tool']
const GLOBAL_OPEN_RESOLVE_TIMEOUT_MS = 15000

/**
 * Resolve the visible badge for one search hit.
 * @param match - search match metadata.
 * @param t - localized translate seat.
 * @returns badge label.
 */
function matchRoleLabel(match, t) {
  if (match.role === 'user') return t('role.user')
  if (match.role === 'assistant') return t('role.assistant')
  if (match.role === 'tool-call') return t('global.role.toolCall')
  if (match.role === 'tool-result') return t('global.role.toolResult')
  return match.channel === 'tool' ? t('channel.tool') : t('global.role.other')
}

/**
 * Flatten a snippet into a single readable preview line.
 * @param value - Host snippet.
 * @returns display text, or an empty string.
 */
function displaySnippet(value) {
  return typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : ''
}

/**
 * Resolve a displayed Session title with useful local fallbacks.
 * @param summary - optional Client Session summary.
 * @param cwd - optional Host working directory.
 * @param t - localized translate seat.
 * @returns visible title.
 */
function sessionTitle(summary, cwd, t) {
  const fromSummary = typeof summary?.title === 'string' ? summary.title.trim() : ''
  if (fromSummary.length > 0) return fromSummary
  const fromDisplayTitle = typeof summary?.displayTitle === 'string' ? summary.displayTitle.trim() : ''
  if (fromDisplayTitle.length > 0) return fromDisplayTitle
  if (typeof cwd === 'string' && cwd.trim().length > 0) return cwd
  if (typeof summary?.cwd === 'string' && summary.cwd.trim().length > 0) return summary.cwd
  return t('global.untitled')
}

/**
 * Resolve localized copy for one search-page error.
 * @param code - machine-readable error code.
 * @param t - localized translate seat.
 * @returns title, body, and whether retry is useful.
 */
function errorCopy(code, t) {
  if (code === 'permission-denied' || code === 'unauthenticated') {
    return {
      title: t('global.error.permission.title'),
      body: t('global.error.permission.body'),
      retry: false,
    }
  }
  if (code === 'search-unavailable' || code === 'unavailable') {
    return {
      title: t('global.error.unavailable.title'),
      body: t('global.error.unavailable.body'),
      retry: false,
    }
  }
  if (code === 'network') {
    return {
      title: t('global.error.network.title'),
      body: t('global.error.network.body'),
      retry: true,
    }
  }
  if (code === 'cursor-expired') {
    return {
      title: t('global.error.cursor.title'),
      body: t('global.error.cursor.body'),
      retry: true,
    }
  }
  if (code === 'invalid-response' || (typeof code === 'string' && code.startsWith('invalid-response:'))) {
    return {
      title: t('global.error.response.title'),
      body: t('global.error.response.body'),
      retry: true,
    }
  }
  if (code === 'invalid-query'
    || code === 'query-required'
    || code === 'query-too-long'
    || code === 'invalid-filter'
    || code === 'invalid-cursor'
    || code === 'bad-request'
    || code === 'invalid-scope'
    || code === 'scope-required') {
    return {
      title: t('global.error.invalid.title'),
      body: t('global.error.invalid.body'),
      retry: true,
    }
  }
  return {
    title: t('global.error.generic.title'),
    body: t('global.error.generic.body'),
    retry: true,
  }
}

/**
 * Resolve localized copy for a failed result opening.
 * @param code - machine-readable error code.
 * @param t - localized translate seat.
 * @returns visible error sentence.
 */
function openingErrorCopy(code, t) {
  if (code === 'session-archived') return t('global.openError.archived')
  if (code === 'session-unavailable' || code === 'match-unavailable' || code === 'not-found') {
    return t('global.openError.unavailable')
  }
  if (code === 'open-timeout') return t('global.openError.timeout')
  if (code === 'permission-denied' || code === 'unauthenticated') return t('global.openError.permission')
  return t('global.openError.generic')
}

/**
 * Render one selectable Session in the picker.
 * @param props - row, filter state, and callbacks.
 * @returns list item.
 */
function SessionPickerRow({ row, included, excluded, t, onInclude, onExclude }) {
  const title = sessionTitle(row.summary, row.summary.cwd, t)
  const subtitle = row.workspace?.title?.trim() || row.summary.cwd || row.id
  return h(
    'li',
    { className: 'dsf-global-session-row' },
    h(
      'div',
      { className: 'dsf-global-session-copy' },
      h(
        'span',
        { className: 'dsf-global-session-title-line' },
        h('span', { className: 'dsf-global-session-title', title }, title),
        row.archived
          ? h('span', { className: 'dsf-global-badge dsf-global-badge-archived' }, t('global.archived'))
          : null,
      ),
      h(
        'span',
        { className: 'dsf-global-session-sub', title: row.summary.cwd ?? undefined },
        subtitle,
      ),
    ),
    h(
      'div',
      { className: 'dsf-global-session-actions' },
      h(
        'button',
        {
          type: 'button',
          className: 'dsf-global-session-action',
          'data-action': 'include',
          'aria-pressed': included,
          'aria-label': t('global.sessions.includeFor', { title }),
          onClick: onInclude,
        },
        t('global.sessions.include'),
      ),
      h(
        'button',
        {
          type: 'button',
          className: 'dsf-global-session-action',
          'data-action': 'exclude',
          'aria-pressed': excluded,
          'aria-label': t('global.sessions.excludeFor', { title }),
          onClick: onExclude,
        },
        t('global.sessions.exclude'),
      ),
    ),
  )
}

/**
 * Render one active Session-filter chip.
 * @param props - Session id, title, mode, and removal callback.
 * @returns chip.
 */
function SessionFilterChip({ id, title, mode, t, onRemove }) {
  const modeLabel = t(mode === 'include' ? 'global.sessions.include' : 'global.sessions.exclude')
  const removeLabel = t('global.sessions.remove', { title })
  return h(
    'span',
    { className: 'dsf-global-chip', 'data-mode': mode, title },
    h('span', { className: 'dsf-global-chip-mode' }, modeLabel),
    h('span', { className: 'dsf-global-chip-title' }, title),
    h(
      'button',
      {
        type: 'button',
        className: 'dsf-global-chip-remove',
        'aria-label': removeLabel,
        title: removeLabel,
        onClick: () => { onRemove(id) },
      },
      h(CloseGlyph, { size: 12 }),
    ),
  )
}

/**
 * Global conversation-search view.
 * @param props - locale translate, search store, opener, and Session/Workspace hooks.
 * @returns the dedicated main-panel view.
 */
export function GlobalSearchPanel(props) {
  const { t, store, openResult, useSessions, useWorkspaces } = props
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const sessionState = useSessions(selector => selector)
  const workspaceState = useWorkspaces(selector => selector)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [sessionSearch, setSessionSearch] = useState('')
  const [openingKey, setOpeningKey] = useState(null)
  const [openingError, setOpeningError] = useState(null)
  const viewRef = useRef(null)
  const inputRef = useRef(null)
  const sessionsButtonRef = useRef(null)
  const sessionPickerSearchRef = useRef(null)
  const focusAfterChangeRef = useRef(false)
  const focusedOnceRef = useRef(false)
  const mountedRef = useRef(true)
  const openControllerRef = useRef(null)
  const openTimeoutRef = useRef(null)
  const openingKeyRef = useRef(null)
  const titleId = useId()
  const searchId = useId()
  const filtersId = useId()
  const sessionSearchId = useId()
  const baseId = useId()

  const filters = snapshot.filters
  const filtersReady = sessionState.phase === 'ready' && workspaceState.phase === 'ready'
  const sessionProjection = useMemo(
    () => collectSearchableSessions(sessionState, workspaceState, filters),
    [sessionState, workspaceState, filters],
  )
  const pickerRows = useMemo(
    () => filterSessionRows(sessionProjection.rows, sessionSearch),
    [sessionProjection.rows, sessionSearch],
  )
  const includeSet = useMemo(() => new Set(filters.includeSessionIds), [filters.includeSessionIds])
  const excludeSet = useMemo(() => new Set(filters.excludeSessionIds), [filters.excludeSessionIds])
  const chipTitle = (id) => {
    const summary = sessionState.byId[id]
    return summary === undefined ? t('global.sessions.unknown') : sessionTitle(summary, undefined, t)
  }
  const includeChips = filters.includeSessionIds.map(id => ({ id, title: chipTitle(id) }))
  const excludeChips = filters.excludeSessionIds.map(id => ({ id, title: chipTitle(id) }))
  const hasActiveFilters = filters.workspaceId !== null
    || filters.includeArchived
    || filters.includeSessionIds.length > 0
    || filters.excludeSessionIds.length > 0
  const sessionFilterCount = filters.includeSessionIds.length + filters.excludeSessionIds.length
  const queryEmpty = snapshot.query.trim().length === 0
  const scopesEmpty = snapshot.scopes.length === 0
  const busy = snapshot.status === 'loading' || snapshot.status === 'loadingMore'
  const totalMatches = snapshot.groups.reduce((sum, group) => sum + group.matches.length, 0)

  useLayoutEffect(() => {
    const view = viewRef.current
    if (view === null) return
    if (snapshot.focusPending) {
      view.scrollTop = 0
      store.setScrollMemory(0)
      return
    }
    const savedScroll = store.getScrollMemory()
    if (savedScroll > 0) view.scrollTop = savedScroll
    const savedKey = store.getFocusMemory()
    if (savedKey === null) return
    const target = Array.from(view.querySelectorAll('[data-dsf-global-match]'))
      .find(element => element.getAttribute('data-dsf-global-match') === savedKey)
    if (target === undefined) {
      store.setFocusMemory(null)
      return
    }
    target.focus({ preventScroll: true })
  }, [store])

  useLayoutEffect(() => {
    if (!snapshot.focusPending) return
    const view = viewRef.current
    if (view !== null) view.scrollTop = 0
    store.setScrollMemory(0)
  }, [snapshot.focusPending, store])

  useLayoutEffect(() => {
    if (snapshot.status !== 'loading'
      && snapshot.status !== 'idle'
      && snapshot.status !== 'cancelled'
      && snapshot.status !== 'error') return
    const view = viewRef.current
    if (view !== null) view.scrollTop = 0
    store.setScrollMemory(0)
    store.setFocusMemory(null)
  }, [snapshot.status, store])

  useEffect(() => {
    if (focusedOnceRef.current) {
      if (!snapshot.focusPending) return
      const input = inputRef.current
      if (input !== null) {
        input.focus({ preventScroll: true })
        input.select()
      }
      store.consumeFocus()
      return
    }
    focusedOnceRef.current = true
    const shouldFocus = snapshot.focusPending
      || (snapshot.query.trim().length === 0 && snapshot.status === 'idle')
    if (!shouldFocus) return
    const input = inputRef.current
    if (input !== null) {
      input.focus({ preventScroll: true })
      if (snapshot.focusPending) input.select()
    }
    if (snapshot.focusPending) store.consumeFocus()
  }, [snapshot.focusPending, store])

  useEffect(() => {
    if (snapshot.status === 'loading'
      || snapshot.status === 'idle'
      || snapshot.status === 'cancelled'
      || snapshot.status === 'error') {
      openControllerRef.current?.abort()
      setOpeningError(null)
    }
  }, [snapshot.status])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      openControllerRef.current?.abort()
      if (openTimeoutRef.current !== null) {
        window.clearTimeout(openTimeoutRef.current)
        openTimeoutRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (!filtersOpen) return
    const input = sessionPickerSearchRef.current
    if (input !== null) input.focus({ preventScroll: true })
  }, [filtersOpen])

  // A control that disappears after an action can drop focus to the document.
  // Move focus to the persistent query input only when it was actually lost.
  useEffect(() => {
    if (!focusAfterChangeRef.current) return
    focusAfterChangeRef.current = false
    const active = document.activeElement
    if (active === null || active === document.body) {
      inputRef.current?.focus({ preventScroll: true })
    }
  })

  const focusInput = () => {
    inputRef.current?.focus({ preventScroll: true })
  }
  const clearSearch = () => {
    setOpeningError(null)
    store.setQuery('')
    focusInput()
  }
  const submitSearch = (event) => {
    event.preventDefault()
    focusAfterChangeRef.current = true
    setOpeningError(null)
    void store.runNow()
  }
  const toggleScope = (scope) => {
    setOpeningError(null)
    void store.toggleScope(scope)
  }
  const handleWorkspaceChange = (event) => {
    const workspaceId = event.target.value === '' ? null : event.target.value
    const nextFilters = { ...filters, workspaceId }
    const eligibleIds = filtersReady
      ? collectSearchableSessions(sessionState, workspaceState, nextFilters).ids
      : null
    setOpeningError(null)
    void store.setWorkspace(workspaceId, eligibleIds)
  }
  const handleArchivedChange = (event) => {
    const includeArchived = event.target.checked
    const nextFilters = { ...filters, includeArchived }
    const eligibleIds = filtersReady
      ? collectSearchableSessions(sessionState, workspaceState, nextFilters).ids
      : null
    setOpeningError(null)
    void store.setIncludeArchived(includeArchived, eligibleIds)
  }
  const handleSessionSearchChange = (event) => {
    setSessionSearch(event.target.value)
  }
  const clearFilters = () => {
    focusAfterChangeRef.current = true
    setOpeningError(null)
    void store.clearFilters()
  }
  const clearSessionFilters = () => {
    focusAfterChangeRef.current = true
    setOpeningError(null)
    void store.clearSessionFilters()
  }

  const openMatch = async (group, match) => {
    if (group.archived || openingKeyRef.current !== null) return
    if (typeof openResult !== 'function') {
      setOpeningError('open-failed')
      return
    }
    const resultSnapshot = store.getSnapshot()
    if (resultSnapshot.status === 'loadingMore') store.cancel()
    const key = `${group.sessionId}:${match.seq}:${match.type}`
    store.setFocusMemory(key)
    const controller = new AbortController()
    let timedOut = false
    const timer = window.setTimeout(() => {
      timedOut = true
      controller.abort()
    }, GLOBAL_OPEN_RESOLVE_TIMEOUT_MS)
    openControllerRef.current = controller
    openTimeoutRef.current = timer
    openingKeyRef.current = key
    setOpeningKey(key)
    setOpeningError(null)
    try {
      await openResult({
        sessionId: group.sessionId,
        seq: match.seq,
        query: resultSnapshot.resultQuery,
        scopes: resultSnapshot.resultScopes,
        signal: controller.signal,
      })
    } catch (error) {
      if (!mountedRef.current || openControllerRef.current !== controller) return
      if (controller.signal.aborted) {
        if (timedOut) setOpeningError('open-timeout')
        return
      }
      setOpeningError(typeof error?.code === 'string' ? error.code : 'open-failed')
    } finally {
      if (openTimeoutRef.current === timer) {
        window.clearTimeout(timer)
        openTimeoutRef.current = null
      }
      if (openControllerRef.current === controller) openControllerRef.current = null
      if (openingKeyRef.current === key) openingKeyRef.current = null
      if (mountedRef.current) {
        setOpeningKey(current => current === key ? null : current)
      }
    }
  }

  const stateBlock = ({ icon, tone, title, copy, role = 'status', actions = null }) => h(
    'div',
    { className: 'dsf-global-state', 'data-tone': tone },
    h('span', { className: 'dsf-global-state-icon' }, icon),
    h(
      'div',
      {
        className: 'dsf-global-state-body',
        role,
        'aria-live': role === 'status' ? 'polite' : undefined,
        'aria-atomic': role === 'status' ? 'true' : undefined,
      },
      h('h2', { className: 'dsf-global-state-title' }, title),
      copy === null || copy === undefined ? null : h('p', { className: 'dsf-global-state-copy' }, copy),
    ),
    actions === null
      ? null
      : h('div', { className: 'dsf-global-state-actions' }, actions),
  )

  const cancelButton = () => h(
    'button',
    {
      type: 'button',
      className: 'dsf-global-button',
      onClick: () => {
        focusAfterChangeRef.current = true
        store.cancel()
      },
    },
    t('global.cancel'),
  )

  const renderFooter = () => {
    if (snapshot.status === 'loadingMore') {
      return h(
        'div',
        { className: 'dsf-global-more' },
        h(
          'span',
          { className: 'dsf-global-more-status', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
          h('span', { className: 'dsf-global-spinner', 'aria-hidden': true }),
          h('span', null, t('global.loadingMore')),
        ),
        cancelButton(),
      )
    }
    if (snapshot.errorPhase === 'loadMore' && snapshot.error !== null) {
      const copy = errorCopy(snapshot.error.code, t)
      return h(
        'div',
        { className: 'dsf-global-alert' },
        h('span', { className: 'dsf-global-alert-icon', 'aria-hidden': true }, h(NoticeGlyph, { size: 16 })),
        h('span', { className: 'dsf-global-alert-copy', role: 'alert' }, `${copy.title}: ${copy.body}`),
        copy.retry && snapshot.nextCursor !== null
          ? h(
            'button',
            {
              type: 'button',
              className: 'dsf-global-button',
              onClick: () => {
                focusAfterChangeRef.current = true
                void store.retryLoadMore()
              },
            },
            t('global.retry'),
          )
          : null,
        h(
          'button',
          {
            type: 'button',
            className: 'dsf-global-icon-button',
            'aria-label': t('global.dismiss'),
            title: t('global.dismiss'),
            onClick: () => {
              focusAfterChangeRef.current = true
              store.dismissError()
            },
          },
          h(CloseGlyph, { size: 14 }),
        ),
      )
    }
    if (snapshot.nextCursor !== null) {
      return h(
        'div',
        { className: 'dsf-global-more' },
        h(
          'button',
          {
            type: 'button',
            className: 'dsf-global-button',
            onClick: () => {
              focusAfterChangeRef.current = true
              void store.loadMore()
            },
          },
          t('global.loadMore'),
        ),
      )
    }
    return null
  }

  const renderGroups = () => {
    if (snapshot.groups.length === 0) return null
    return h(
      React.Fragment,
      null,
      h(
        'div',
        { className: 'dsf-global-summary', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
        h(
          'span',
          null,
          t('global.summary', {
            sessions: String(snapshot.groups.length),
            matches: String(totalMatches),
          }),
        ),
        snapshot.nextCursor === null
          ? null
          : h('span', { className: 'dsf-global-summary-more' }, t('global.summaryMore')),
      ),
      h(
        'div',
        { className: 'dsf-global-groups' },
        snapshot.groups.map((group, groupIndex) => {
          const summary = sessionState.byId[group.sessionId]
          const clientTitle = typeof summary?.title === 'string' ? summary.title.trim() : ''
          const clientDisplayTitle = typeof summary?.displayTitle === 'string'
            ? summary.displayTitle.trim()
            : ''
          const hostTitle = typeof group.title === 'string' ? group.title.trim() : ''
          const groupTitle = clientTitle
            || hostTitle
            || clientDisplayTitle
            || group.cwd
            || (typeof summary?.cwd === 'string' ? summary.cwd : '')
            || t('global.untitled')
          const groupNoteId = `${baseId}-archived-${groupIndex}`
          const groupHeadingId = `${baseId}-group-${groupIndex}`
          const groupMeta = group.workspaceTitle?.trim()
            || group.cwd
            || group.workspaceId
            || group.sessionId
          const countLabel = `${group.matchCount}${group.hasMoreMatches ? '+' : ''}`
          return h(
            'section',
            {
              key: group.sessionId,
              className: 'dsf-global-group',
              'aria-labelledby': groupHeadingId,
            },
            h(
              'header',
              { className: 'dsf-global-group-head' },
              h(
                'div',
                { className: 'dsf-global-group-copy' },
                h('h2', { id: groupHeadingId, className: 'dsf-global-group-title' }, groupTitle),
                h(
                  'div',
                  { className: 'dsf-global-group-meta' },
                  h('span', { title: group.cwd ?? undefined }, groupMeta),
                  h('span', { className: 'dsf-global-group-sep', 'aria-hidden': true }, '·'),
                  h('span', null, t('global.matchCount', { count: countLabel })),
                ),
              ),
              group.archived
                ? h('span', { className: 'dsf-global-badge dsf-global-badge-archived' }, t('global.archived'))
                : null,
            ),
            group.archived
              ? h('p', { id: groupNoteId, className: 'dsf-global-group-note dsf-global-archived-note' }, t('global.archivedNote'))
              : null,
            group.hasMoreMatches
              ? h(
                'p',
                { className: 'dsf-global-group-note' },
                t('global.matchesCapped', { count: String(group.matchCount) }),
              )
              : null,
            h(
              'ul',
              {
                className: 'dsf-global-matches',
                'aria-label': t('global.matchesLabel', { title: groupTitle }),
              },
              group.matches.map((match) => {
                const matchKey = `${group.sessionId}:${match.seq}:${match.type}`
                const busyRow = openingKey === matchKey
                const disabled = group.archived || openingKey !== null
                const snippet = displaySnippet(match.snippet)
                return h(
                  'li',
                  { key: `${match.seq}:${match.type}` },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dsf-global-match',
                      'data-dsf-global-match': matchKey,
                      'aria-disabled': disabled ? 'true' : undefined,
                      'aria-busy': busyRow ? 'true' : undefined,
                      'aria-describedby': group.archived ? groupNoteId : undefined,
                      onClick: () => { void openMatch(group, match) },
                    },
                    h(
                      'span',
                      {
                        className: 'dsf-global-match-kind',
                        'data-channel': match.channel,
                        'data-role': match.role,
                      },
                      matchRoleLabel(match, t),
                    ),
                    h(
                      'span',
                      { className: 'dsf-global-snippet' },
                      snippet.length > 0 ? snippet : t('global.snippetUnavailable'),
                    ),
                    busyRow ? h('span', { className: 'dsf-global-opening' }, t('global.opening')) : null,
                  ),
                )
              }),
            ),
          )
        }),
      ),
    )
  }

  let results = null
  if (queryEmpty) {
    results = stateBlock({
      icon: h(GlobalSearchIcon, { size: 28 }),
      title: t('global.initial.title'),
      copy: t('global.initial.copy'),
      role: 'status',
    })
  } else if (scopesEmpty) {
    results = stateBlock({
      icon: h(NoticeGlyph, { size: 20 }),
      title: t('global.scopeRequired'),
      copy: null,
      role: 'status',
    })
  } else if (snapshot.status === 'loading') {
    results = stateBlock({
      icon: h('span', { className: 'dsf-global-spinner', 'aria-hidden': true }),
      title: t('global.loading.title'),
      copy: t('global.loading.copy'),
      role: 'status',
      actions: cancelButton(),
    })
  } else if (snapshot.status === 'cancelled') {
    results = stateBlock({
      icon: h(GlobalSearchIcon, { size: 28 }),
      title: t('global.cancelled.title'),
      copy: t('global.cancelled.copy'),
      role: 'status',
      actions: h(
        'button',
        {
          type: 'button',
          className: 'dsf-global-button',
          onClick: () => {
            focusAfterChangeRef.current = true
            void store.retrySearch()
          },
        },
        t('global.searchAgain'),
      ),
    })
  } else if (snapshot.status === 'error') {
    const copy = errorCopy(snapshot.error?.code, t)
    results = stateBlock({
      icon: h(NoticeGlyph, { size: 20 }),
      tone: 'error',
      title: copy.title,
      copy: copy.body,
      role: 'alert',
      actions: copy.retry
        ? h(
          'button',
          {
            type: 'button',
            className: 'dsf-global-button',
            onClick: () => {
              focusAfterChangeRef.current = true
              void store.retrySearch()
            },
          },
          t('global.retry'),
        )
        : null,
    })
  } else if (snapshot.status === 'ready' || snapshot.status === 'loadingMore') {
    if (snapshot.groups.length === 0) {
      if (snapshot.status === 'loadingMore') {
        results = stateBlock({
          icon: h('span', { className: 'dsf-global-spinner', 'aria-hidden': true }),
          title: t('global.loadingMore'),
          copy: null,
          role: 'status',
          actions: cancelButton(),
        })
      } else if (snapshot.errorPhase === 'loadMore' && snapshot.error !== null) {
        const copy = errorCopy(snapshot.error.code, t)
        const actions = []
        if (copy.retry && snapshot.nextCursor !== null) {
          actions.push(h(
            'button',
            {
              key: 'retry',
              type: 'button',
              className: 'dsf-global-button',
              onClick: () => {
                focusAfterChangeRef.current = true
                void store.retryLoadMore()
              },
            },
            t('global.retry'),
          ))
        }
        actions.push(h(
          'button',
          {
            key: 'dismiss',
            type: 'button',
            className: 'dsf-global-button',
            onClick: () => {
              focusAfterChangeRef.current = true
              store.dismissError()
            },
          },
          t('global.dismiss'),
        ))
        results = stateBlock({
          icon: h(NoticeGlyph, { size: 20 }),
          tone: 'error',
          title: copy.title,
          copy: copy.body,
          role: 'alert',
          actions,
        })
      } else if (snapshot.nextCursor !== null) {
        results = stateBlock({
          icon: h(GlobalSearchIcon, { size: 24 }),
          title: t('global.empty.partial.title'),
          copy: t('global.empty.partial.copy'),
          role: 'status',
          actions: h(
            'button',
            {
              type: 'button',
              className: 'dsf-global-button',
              onClick: () => {
                focusAfterChangeRef.current = true
                void store.loadMore()
              },
            },
            t('global.loadMore'),
          ),
        })
      } else {
        results = stateBlock({
          icon: h(GlobalSearchIcon, { size: 24 }),
          title: t('global.empty.title'),
          copy: t('global.empty.copy'),
          role: 'status',
          actions: hasActiveFilters
            ? h(
              'button',
              {
                type: 'button',
                className: 'dsf-global-button',
                onClick: clearFilters,
              },
              t('global.filters.clear'),
            )
            : null,
        })
      }
    } else {
      results = h(
        React.Fragment,
        null,
        renderGroups(),
        renderFooter(),
      )
    }
  } else {
    results = stateBlock({
      icon: h(GlobalSearchIcon, { size: 28 }),
      title: t('global.initial.title'),
      copy: t('global.initial.copy'),
      role: 'status',
    })
  }

  const openingText = openingError === null ? null : openingErrorCopy(openingError, t)
  const pickerEmpty = sessionProjection.rows.length === 0
    ? t('global.sessions.empty')
    : pickerRows.length === 0
      ? t('global.sessions.noMatches')
      : null

  const filterPicker = filtersOpen
    ? h(
      'div',
      {
        id: filtersId,
        className: 'dsf-global-session-picker',
        role: 'group',
        'aria-label': t('global.sessions.pickerLabel'),
        onKeyDown: (event) => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing || event.keyCode === 229 || event.defaultPrevented) return
          event.preventDefault()
          event.stopPropagation()
          setFiltersOpen(false)
          sessionsButtonRef.current?.focus({ preventScroll: true })
        },
      },
      h(
        'div',
        { className: 'dsf-global-session-picker-head' },
        h(
          'label',
          { className: 'dsf-global-sr-only', htmlFor: sessionSearchId },
          t('global.sessions.find'),
        ),
        h(
          'div',
          { className: 'dsf-global-session-search' },
          h(GlobalSearchIcon, { size: 14 }),
          h('input', {
            ref: sessionPickerSearchRef,
            id: sessionSearchId,
            className: 'dsf-global-session-search-input',
            type: 'text',
            value: sessionSearch,
            placeholder: t('global.sessions.find'),
            autoComplete: 'off',
            spellCheck: false,
            onChange: handleSessionSearchChange,
          }),
        ),
        sessionFilterCount > 0
          ? h(
            'button',
            {
              type: 'button',
              className: 'dsf-global-text-button',
              onClick: clearSessionFilters,
            },
            t('global.filters.clearSessions'),
          )
          : null,
      ),
      h('p', { className: 'dsf-global-picker-help' }, t('global.sessions.help')),
      pickerEmpty !== null
        ? h('div', { className: 'dsf-global-picker-empty' }, pickerEmpty)
        : h(
          'ul',
          { className: 'dsf-global-session-list', 'aria-label': t('global.sessions.pickerLabel') },
          pickerRows.map(row => h(SessionPickerRow, {
            key: row.id,
            row,
            included: includeSet.has(row.id),
            excluded: excludeSet.has(row.id),
            t,
            onInclude: () => {
              setOpeningError(null)
              void store.toggleIncludeSession(row.id)
            },
            onExclude: () => {
              setOpeningError(null)
              void store.toggleExcludeSession(row.id)
            },
          })),
        ),
    )
    : null

  return h(
    React.Fragment,
    null,
    h('style', null, GLOBAL_STYLES),
    h(
      'section',
      {
        ref: viewRef,
        className: 'dsf-global-view',
        'aria-labelledby': titleId,
        onScroll: (event) => { store.setScrollMemory(event.currentTarget.scrollTop) },
      },
      h(
        'div',
        { className: 'dsf-global-shell' },
        h(
          'header',
          { className: 'dsf-global-header' },
          h('h1', { id: titleId, className: 'dsf-global-title' }, t('global.title')),
          h('p', { className: 'dsf-global-description' }, t('global.description')),
        ),
        h(
          'form',
          { className: 'dsf-global-search', role: 'search', onSubmit: submitSearch },
          h(
            'div',
            { className: 'dsf-global-search-row' },
            h(
              'div',
              { className: 'dsf-global-search-box' },
              h('span', { className: 'dsf-global-search-icon' }, h(GlobalSearchIcon, { size: 18 })),
              h('input', {
                ref: inputRef,
                id: searchId,
                className: 'dsf-global-input',
                type: 'text',
                value: snapshot.query,
                maxLength: 500,
                placeholder: t('global.search.placeholder'),
                'aria-label': t('global.search.label'),
                autoComplete: 'off',
                autoCorrect: 'off',
                autoCapitalize: 'none',
                spellCheck: false,
                onChange: (event) => {
                  setOpeningError(null)
                  store.setQuery(event.target.value)
                },
              }),
              snapshot.query.length > 0
                ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dsf-global-icon-button',
                    'aria-label': t('global.search.clear'),
                    title: t('global.search.clear'),
                    onClick: clearSearch,
                  },
                  h(CloseGlyph, { size: 14 }),
                )
                : null,
            ),
            h(
              'button',
              {
                type: 'submit',
                className: 'dsf-global-search-submit',
                disabled: queryEmpty || scopesEmpty,
              },
              t('global.search.submit'),
            ),
          ),
          h(
            'div',
            { className: 'dsf-global-search-meta' },
            h(
              'div',
              {
                className: 'dsf-global-scopes',
                role: 'group',
                'aria-label': t('global.scopes.label'),
              },
              SCOPES.map(scope => h(
                'button',
                {
                  key: scope,
                  type: 'button',
                  className: 'dsf-global-scope',
                  'aria-pressed': snapshot.scopes.includes(scope),
                  title: t(`scope.channel.${scope}`),
                  onClick: () => { toggleScope(scope) },
                },
                h('span', { className: 'dsf-global-scope-dot', 'aria-hidden': true }),
                t(`channel.${scope}`),
              )),
            ),
          ),
        ),
        h(
          'div',
          {
            className: 'dsf-global-filters',
            role: 'group',
            'aria-label': t('global.filters.label'),
          },
          h(
            'div',
            { className: 'dsf-global-filter-row' },
            h(
              'label',
              { className: 'dsf-global-field' },
              h('span', { className: 'dsf-global-field-label' }, t('global.filters.workspace')),
              h(
                'select',
                {
                  className: 'dsf-global-select',
                  value: filters.workspaceId ?? '',
                  onChange: handleWorkspaceChange,
                },
                h('option', { value: '' }, t('global.filters.allWorkspaces')),
                sessionProjection.workspaceItems.map(workspace => h(
                  'option',
                  { key: workspace.workspaceId, value: workspace.workspaceId },
                  workspace.title || workspace.path || workspace.workspaceId,
                )),
              ),
            ),
            h(
              'label',
              { className: 'dsf-global-check' },
              h('input', {
                type: 'checkbox',
                className: 'dsf-global-check-input',
                checked: filters.includeArchived,
                onChange: handleArchivedChange,
              }),
              t('global.filters.includeArchived'),
            ),
            h(
              'button',
              {
                ref: sessionsButtonRef,
                type: 'button',
                className: 'dsf-global-filter-button',
                'aria-expanded': filtersOpen,
                'aria-controls': filtersOpen ? filtersId : undefined,
                onClick: () => { setFiltersOpen(open => !open) },
              },
              t('global.filters.sessions'),
              sessionFilterCount > 0
                ? h('span', { className: 'dsf-global-count' }, String(sessionFilterCount))
                : null,
              h(ChevronGlyph, { direction: filtersOpen ? 'up' : 'down', size: 14 }),
            ),
            hasActiveFilters
              ? h(
                'button',
                {
                  type: 'button',
                  className: 'dsf-global-text-button',
                  onClick: clearFilters,
                },
                t('global.filters.clear'),
              )
              : null,
          ),
          includeChips.length > 0 || excludeChips.length > 0
            ? h(
              'div',
              { className: 'dsf-global-chips', role: 'group', 'aria-label': t('global.filters.sessions') },
              includeChips.map(chip => h(SessionFilterChip, {
                key: `include:${chip.id}`,
                id: chip.id,
                title: chip.title,
                mode: 'include',
                t,
                onRemove: (id) => {
                  focusAfterChangeRef.current = true
                  setOpeningError(null)
                  void store.removeSessionFilter(id)
                },
              })),
              excludeChips.map(chip => h(SessionFilterChip, {
                key: `exclude:${chip.id}`,
                id: chip.id,
                title: chip.title,
                mode: 'exclude',
                t,
                onRemove: (id) => {
                  focusAfterChangeRef.current = true
                  setOpeningError(null)
                  void store.removeSessionFilter(id)
                },
              })),
            )
            : null,
          filterPicker,
        ),
        h(
          'div',
          {
            className: 'dsf-global-results',
            'aria-busy': busy ? 'true' : undefined,
          },
          openingText !== null
            ? h(
              'div',
              { className: 'dsf-global-alert' },
              h('span', { className: 'dsf-global-alert-icon', 'aria-hidden': true }, h(NoticeGlyph, { size: 16 })),
              h('span', { className: 'dsf-global-alert-copy', role: 'alert' }, openingText),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dsf-global-icon-button',
                  'aria-label': t('global.dismiss'),
                  title: t('global.dismiss'),
                  onClick: () => {
                    focusAfterChangeRef.current = true
                    setOpeningError(null)
                  },
                },
                h(CloseGlyph, { size: 14 }),
              ),
            )
            : null,
          results,
        ),
      ),
    ),
  )
}
