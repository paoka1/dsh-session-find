/**
 * React find bar for one Session header.
 *
 * The component owns the query and result navigation, reads the Chat snapshot
 * through the slot's standard `useChat` hook, requests older history while a
 * query is active, and renders its panel through the application document
 * portal so the header's overflow clipping cannot affect it. Message DOM is
 * addressed through the Chat target's public row markers; the plugin never
 * wraps or rewrites Chat's own renderers.
 */
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { extractSearchDocuments } from '../core/documents.js'
import { compileSearch, findMatches } from '../core/search.js'
import { clearHighlight, findChatNodeElement, highlightOccurrence, highlightStyle } from './highlight.js'
import { pinMatchScroll, scrollMatchIntoView } from './scroll.js'
import { resolveActiveIndex } from './selection.js'
import { FIND_STYLES } from './styles.js'

const h = React.createElement
const HISTORY_LOAD_DELAY_MS = 250

/**
 * Locate the rendered conversation elements that belong to this header's pane.
 * Walking up from the header prefers the nearest ancestor that owns a matching
 * content root, so another mounted pane for the same Session cannot win. The
 * document-wide fallback only covers a header detached from its pane.
 * @param trigger - this entry's trigger button, or null while unmounting.
 * @param sessionId - Session identity used by the header.
 * @returns candidate roots in search order, without duplicates.
 */
function conversationRoots(trigger, sessionId) {
  const local = trigger?.closest('[data-conversation-session]') ?? null
  if (local !== null) return [local]
  let ancestor = trigger?.parentElement ?? null
  while (ancestor !== null) {
    const roots = []
    for (const root of ancestor.querySelectorAll('[data-conversation-session]')) {
      if (root.getAttribute('data-conversation-session') === sessionId) roots.push(root)
    }
    if (roots.length > 0) return roots
    ancestor = ancestor.parentElement
  }
  const roots = []
  for (const root of document.querySelectorAll('[data-conversation-session]')) {
    if (root.getAttribute('data-conversation-session') === sessionId) roots.push(root)
  }
  return roots
}

/**
 * Find the visible Chat row for a match across the Session's mounted roots.
 * @param trigger - this entry's trigger button.
 * @param sessionId - Session identity used by the header.
 * @param key - stable Chat node key.
 * @returns the owning root and target row, or null.
 */
function findConversationTarget(trigger, sessionId, key) {
  for (const root of conversationRoots(trigger, sessionId)) {
    const target = findChatNodeElement(root, key)
    if (target !== null) return { root, target }
  }
  return null
}

/**
 * Keep the fixed panel anchored below the trigger as its header position moves.
 * @param open - whether the panel is visible.
 * @param triggerRef - ref to the persisted header trigger.
 * @param onHidden - closes the panel if its trigger leaves the rendered document.
 * @returns `{ top, right, maxHeight }` once measured, otherwise null.
 */
function usePanelPosition(open, triggerRef, onHidden) {
  const [position, setPosition] = useState(null)
  useLayoutEffect(() => {
    if (!open) return undefined
    const measure = () => {
      const trigger = triggerRef.current
      if (trigger === null || !trigger.isConnected || trigger.getClientRects().length === 0) {
        onHidden()
        return
      }
      const rect = trigger.getBoundingClientRect()
      const viewportWidth = window.innerWidth
      const viewportHeight = window.innerHeight
      const width = Math.min(420, viewportWidth - 16)
      const right = Math.max(8, Math.min(viewportWidth - rect.right, viewportWidth - 8 - width))
      const top = Math.max(8, Math.min(rect.bottom + 8, viewportHeight - 160))
      const maxHeight = Math.max(120, Math.min(viewportHeight - top - 8, Math.round(viewportHeight * 0.72)))
      setPosition(previous => previous !== null
        && previous.top === top
        && previous.right === right
        && previous.maxHeight === maxHeight
        ? previous
        : { top, right, maxHeight })
    }
    measure()
    const timer = window.setInterval(measure, 250)
    window.addEventListener('resize', measure)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('resize', measure)
    }
  }, [open, onHidden, triggerRef])
  return position
}

function SearchIcon() {
  return h(
    'svg',
    {
      viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
      'aria-hidden': true, focusable: 'false',
    },
    h('circle', { cx: 10.5, cy: 10.5, r: 6.25 }),
    h('path', { d: 'm15.2 15.2 4.8 4.8' }),
  )
}

function ChevronIcon({ direction }) {
  return h(
    'svg',
    {
      viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
      'aria-hidden': true, focusable: 'false',
    },
    h('path', { d: direction === 'up' ? 'm6 14 6-6 6 6' : 'm6 10 6 6 6-6' }),
  )
}

function CloseIcon() {
  return h(
    'svg',
    {
      viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor',
      strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
      'aria-hidden': true, focusable: 'false',
    },
    h('path', { d: 'M6 6l12 12M18 6 6 18' }),
  )
}

function OptionGlyph({ kind }) {
  const glyph = kind === 'caseSensitive' ? 'Aa' : kind === 'wholeWord' ? 'ab' : '.*'
  const className = kind === 'caseSensitive'
    ? 'dsf-option-glyph'
    : kind === 'wholeWord'
      ? 'dsf-option-glyph dsf-option-word'
      : 'dsf-option-glyph dsf-option-regex'
  return h('span', { className, 'aria-hidden': 'true' }, glyph)
}

function OptionToggle({ label, pressed, invalid, onClick, children }) {
  return h(
    'button',
    {
      type: 'button',
      className: 'dsf-option-button',
      'aria-label': label,
      'aria-pressed': pressed,
      'data-invalid': invalid ? 'true' : undefined,
      title: label,
      onMouseDown: event => { event.preventDefault() },
      onClick,
    },
    children,
  )
}

/**
 * Header trigger and its portaled find panel.
 * @param props - Session slot props, localized translate seat, and this entry's host store.
 * @returns the trigger button plus an optional panel.
 */
export function FindTrigger(props) {
  const { sessionId, host, loadOlder, useChat, useConversation, useSession, useDocumentPortal, t } = props
  const Portal = useDocumentPortal()
  const state = useSyncExternalStore(host.subscribe, host.getSnapshot, host.getSnapshot)
  const open = state.open
  // Returning null while closed keeps Chat's streaming publications from
  // re-rendering the header for a panel that is not visible.
  const chat = useChat(snapshot => open ? snapshot : null)
  const inheritedFolded = useConversation(snapshot => snapshot.inheritedHistoryFolded === true)
  const hasMore = useSession(snapshot => snapshot.hasMore) && !inheritedFolded
  const firstSeq = useSession(snapshot => snapshot.firstSeq)
  const loading = useSession(snapshot => snapshot.openState === 'cold' || snapshot.openState === 'loading')
  const failed = useSession(snapshot => snapshot.openState === 'error')
  const historyLoadStatus = useSession(snapshot => snapshot.historyLoadStatus)
  const documents = useMemo(() => extractSearchDocuments(chat), [chat])
  const [query, setQuery] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [regex, setRegex] = useState(false)
  const [composing, setComposing] = useState(false)
  const [historyReadyQuery, setHistoryReadyQuery] = useState(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [jumpFailed, setJumpFailed] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(false)
  const triggerRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const panelRef = useRef(null)
  const liveTimerRef = useRef(undefined)
  const composingRef = useRef(false)
  const lastFocusRequestRef = useRef(-1)
  const lastOpenRequestRef = useRef(-1)
  const previousFocusRef = useRef(null)
  const wasOpenRef = useRef(false)
  const searchOptions = useMemo(() => ({ caseSensitive, wholeWord, regex }), [caseSensitive, wholeWord, regex])
  const search = useMemo(() => {
    if (query.length === 0) return { matches: [], error: null }
    const compiled = compileSearch(query, searchOptions)
    if (!compiled.ok) return { matches: [], error: compiled.error }
    return { matches: findMatches(documents, query, searchOptions), error: null }
  }, [documents, query, searchOptions])
  const matches = search.matches
  const searchError = search.error
  const safeIndex = matches.length === 0 ? 0 : Math.min(activeIndex, matches.length - 1)
  const autoLoadHistory = open && historyReadyQuery === query && searchError === null && !composing
    && query.length > 0 && hasMore && !loading && !failed && typeof loadOlder === 'function'
  const closeHost = useCallback(() => { host.close() }, [host])
  const requestOlderHistory = useCallback(() => {
    if (typeof loadOlder !== 'function') return
    void Promise.resolve().then(() => loadOlder(sessionId)).catch(() => {})
  }, [loadOlder, sessionId])
  const position = usePanelPosition(open, triggerRef, closeHost)
  const rawId = useId()
  const highlightName = `dsf-${rawId.replace(/[^A-Za-z0-9_-]/g, '')}`
  const panelId = `${highlightName}-panel`
  const resultsId = `${highlightName}-results`
  const errorNoticeId = `${highlightName}-error`
  const queryRef = useRef(query)
  const matchesRef = useRef(matches)
  const activeIndexRef = useRef(safeIndex)
  const optionsRef = useRef(searchOptions)
  const activeMatchIdRef = useRef(null)
  const pendingInitialJumpRef = useRef(false)
  const scrollPinRef = useRef(null)
  const releaseScrollPin = useCallback(() => {
    scrollPinRef.current?.()
    scrollPinRef.current = null
  }, [])
  const clearLiveJump = useCallback(() => {
    if (liveTimerRef.current !== undefined) {
      window.clearTimeout(liveTimerRef.current)
      liveTimerRef.current = undefined
    }
  }, [])

  useEffect(() => {
    queryRef.current = query
    matchesRef.current = matches
    activeIndexRef.current = safeIndex
    optionsRef.current = searchOptions
  })

  useEffect(() => {
    if (!open || query.length === 0 || searchError !== null || composing) {
      setHistoryReadyQuery(null)
      return undefined
    }
    const timer = window.setTimeout(() => setHistoryReadyQuery(query), HISTORY_LOAD_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [composing, open, query, searchError])

  useEffect(() => {
    if (!autoLoadHistory || historyLoadStatus !== 'idle') return
    requestOlderHistory()
  }, [autoLoadHistory, documents, firstSeq, historyLoadStatus, requestOlderHistory])

  useEffect(() => {
    host.mount(triggerRef.current)
    return () => { host.unmount() }
  }, [host])

  useEffect(() => () => {
    clearHighlight(highlightName)
    releaseScrollPin()
    clearLiveJump()
  }, [clearLiveJump, highlightName, releaseScrollPin])

  useEffect(() => {
    if (open) return
    wasOpenRef.current = false
    previousFocusRef.current = null
    pendingInitialJumpRef.current = false
    setJumpFailed(false)
    setResultsOpen(false)
    clearHighlight(highlightName)
    releaseScrollPin()
    clearLiveJump()
  }, [clearLiveJump, open, highlightName, releaseScrollPin])

  const jumpToMatch = useCallback((match, forQuery) => {
    releaseScrollPin()
    clearHighlight(highlightName)
    const located = findConversationTarget(triggerRef.current, sessionId, match.key)
    if (located === null) return false
    const { root, target } = located
    const range = highlightOccurrence(target, forQuery, match.occurrence, optionsRef.current, highlightName)
    const positioned = scrollMatchIntoView({
      root,
      trigger: triggerRef.current,
      target,
      range,
      panel: panelRef.current,
    })
    if (!positioned) return false
    scrollPinRef.current = pinMatchScroll({
      root,
      reapply: () => {
        const againTarget = findChatNodeElement(root, match.key)
        if (againTarget === null) return false
        const againRange = highlightOccurrence(
          againTarget,
          forQuery,
          match.occurrence,
          optionsRef.current,
          highlightName,
        )
        return scrollMatchIntoView({
          root,
          trigger: triggerRef.current,
          target: againTarget,
          range: againRange,
          panel: panelRef.current,
        })
      },
    })
    return true
  }, [highlightName, releaseScrollPin, sessionId])

  const goTo = useCallback((index) => {
    // A manual jump supersedes a pending live jump; otherwise a fast Enter or
    // result click lands and then the timer snaps back to match zero.
    clearLiveJump()
    const match = matchesRef.current[index]
    if (match === undefined) {
      activeMatchIdRef.current = null
      return false
    }
    pendingInitialJumpRef.current = false
    activeMatchIdRef.current = match.id
    const jumped = jumpToMatch(match, queryRef.current)
    setJumpFailed(!jumped)
    return jumped
  }, [clearLiveJump, jumpToMatch])

  const step = useCallback((delta) => {
    const total = matchesRef.current.length
    if (total === 0) return
    const next = (activeIndexRef.current + delta + total) % total
    activeIndexRef.current = next
    setActiveIndex(next)
    goTo(next)
  }, [goTo])

  const selectResult = useCallback((index) => {
    activeIndexRef.current = index
    setActiveIndex(index)
    goTo(index)
  }, [goTo])

  const scheduleLiveJump = useCallback((forQuery) => {
    clearLiveJump()
    if (!open || composingRef.current || forQuery.length === 0) return
    liveTimerRef.current = window.setTimeout(() => {
      liveTimerRef.current = undefined
      if (composingRef.current) return
      if (matchesRef.current.length === 0) {
        pendingInitialJumpRef.current = true
        return
      }
      activeIndexRef.current = 0
      setActiveIndex(0)
      goTo(0)
    }, 150)
  }, [clearLiveJump, goTo, open])

  const changeQuery = useCallback((next) => {
    releaseScrollPin()
    queryRef.current = next
    activeIndexRef.current = 0
    activeMatchIdRef.current = null
    pendingInitialJumpRef.current = false
    setQuery(next)
    setActiveIndex(0)
    setJumpFailed(false)
    if (next.length === 0) setResultsOpen(false)
    clearHighlight(highlightName)
    scheduleLiveJump(next)
  }, [highlightName, releaseScrollPin, scheduleLiveJump])

  const toggleOption = (option) => {
    releaseScrollPin()
    if (option === 'caseSensitive') setCaseSensitive(value => !value)
    else if (option === 'wholeWord') setWholeWord(value => !value)
    else setRegex(value => !value)
    activeIndexRef.current = 0
    activeMatchIdRef.current = null
    pendingInitialJumpRef.current = false
    setActiveIndex(0)
    setJumpFailed(false)
    clearHighlight(highlightName)
    scheduleLiveJump(queryRef.current)
  }

  const close = useCallback(() => {
    const active = document.activeElement
    const focusWasInside = active instanceof Element && active.closest('[data-dsh-session-find]') !== null
    const previous = previousFocusRef.current
    previousFocusRef.current = null
    clearHighlight(highlightName)
    clearLiveJump()
    host.close()
    if (!focusWasInside) return
    const canRestore = previous !== null
      && previous !== document.body
      && previous.isConnected === true
      && typeof previous.focus === 'function'
    if (canRestore) previous.focus({ preventScroll: true })
    else {
      const trigger = triggerRef.current
      if (trigger !== null) trigger.focus({ preventScroll: true })
    }
  }, [clearLiveJump, highlightName, host])

  const onDocumentKeyDown = useCallback((event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
    const target = event.target
    if (target instanceof Element
      && (target.closest('[data-dsh-session-find]') !== null
        || target.closest('[role="dialog"], [aria-modal="true"], [data-menu-popup], dialog') !== null)) return
    event.preventDefault()
    event.stopPropagation()
    close()
  }, [close])

  useEffect(() => {
    if (!open || position === null) return
    if (lastOpenRequestRef.current === state.focusRequest) return
    const wasOpen = wasOpenRef.current
    lastOpenRequestRef.current = state.focusRequest
    wasOpenRef.current = true
    if (!wasOpen) {
      const active = document.activeElement
      previousFocusRef.current = active instanceof Element && active !== document.body ? active : null
    }
    pendingInitialJumpRef.current = false
    const list = matchesRef.current
    if (queryRef.current.length === 0) {
      setJumpFailed(false)
      return
    }
    if (list.length === 0) {
      pendingInitialJumpRef.current = true
      setJumpFailed(false)
      return
    }
    const index = Math.min(activeIndexRef.current, list.length - 1)
    activeIndexRef.current = index
    setActiveIndex(index)
    goTo(index)
  }, [goTo, open, position, state.focusRequest])

  useEffect(() => {
    if (!open || position === null) return
    if (lastFocusRequestRef.current === state.focusRequest) return
    const input = inputRef.current
    if (input === null) return
    input.focus({ preventScroll: true })
    input.select()
    if (document.activeElement === input) lastFocusRequestRef.current = state.focusRequest
  }, [open, position, state.focusRequest])

  useEffect(() => {
    if (matches.length === 0) {
      activeMatchIdRef.current = null
      if (activeIndexRef.current !== 0) {
        activeIndexRef.current = 0
        setActiveIndex(0)
      }
      return
    }
    const index = resolveActiveIndex(matches, activeMatchIdRef.current, activeIndexRef.current)
    activeMatchIdRef.current = matches[index].id
    if (index !== activeIndexRef.current) {
      activeIndexRef.current = index
      setActiveIndex(index)
    }
  }, [matches])

  useEffect(() => {
    if (!pendingInitialJumpRef.current) return
    if (!open || query.length === 0 || searchError !== null || composing) return
    if (matches.length === 0) return
    activeIndexRef.current = 0
    setActiveIndex(0)
    goTo(0)
  }, [composing, goTo, matches, open, query, searchError])

  useEffect(() => {
    if (!open || !resultsOpen || query.length === 0 || position === null) return
    const list = listRef.current
    if (list === null) return
    const row = list.querySelector(`[data-dsf-index="${safeIndex}"]`)
    if (row === null) return
    const rowRect = row.getBoundingClientRect()
    const listRect = list.getBoundingClientRect()
    if (rowRect.top < listRect.top) list.scrollTop += rowRect.top - listRect.top
    else if (rowRect.bottom > listRect.bottom) list.scrollTop += rowRect.bottom - listRect.bottom
  }, [open, position, query, resultsOpen, safeIndex, searchOptions, matches.length])

  const onInputKeyDown = (event) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Enter') {
      event.preventDefault()
      step(event.shiftKey ? -1 : 1)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      step(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      step(-1)
    }
  }

  const onPanelKeyDown = (event) => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing || event.keyCode === 229 || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    close()
  }

  const onCompositionStart = () => {
    composingRef.current = true
    setComposing(true)
    clearLiveJump()
  }

  const onCompositionEnd = (event) => {
    composingRef.current = false
    setComposing(false)
    scheduleLiveJump(event.currentTarget.value)
  }

  const invalidRegex = searchError !== null
  const countText = query.length === 0
    ? ''
    : invalidRegex
      ? t('find.invalidRegexShort')
      : loading && documents.length === 0
        ? t('find.searching')
        : matches.length === 0
          ? t('find.noMatches')
          : `${safeIndex + 1}/${matches.length}`
  const countAria = query.length === 0
    ? ''
    : invalidRegex
      ? t('find.invalidRegex')
      : loading && documents.length === 0
        ? t('find.searching')
        : matches.length === 0
          ? t('find.noMatches')
          : t('find.position', { current: safeIndex + 1, total: matches.length })
  let emptyMessage = null
  if (invalidRegex) {
    emptyMessage = t('results.invalidRegex')
  } else if (failed && documents.length === 0) {
    emptyMessage = t('results.error')
  } else if (loading && documents.length === 0) {
    emptyMessage = t('results.loading')
  } else if (query.length === 0) {
    if (documents.length === 0) emptyMessage = t('results.emptyConversation')
  } else if (matches.length === 0) {
    emptyMessage = documents.length === 0 ? t('results.emptyConversation') : t('results.empty')
  }
  const historyFailed = historyLoadStatus === 'error'
  const historyScope = inheritedFolded
    ? t('scope.inheritedFolded')
    : hasMore
      ? (historyFailed ? t('scope.historyError') : autoLoadHistory ? t('scope.loadingHistory') : t('scope.loaded'))
      : null
  const scopeText = [
    t('scope.current'),
    ...(historyScope !== null ? [historyScope] : []),
    t('scope.channels'),
  ].join(' · ')
  const showHistoryRetry = historyFailed && hasMore && !loading && !failed && typeof loadOlder === 'function'
  const showResults = resultsOpen && query.length > 0
  const searchNotice = invalidRegex && !showResults ? t('find.invalidRegex') : null
  const loadNotice = !invalidRegex && failed && documents.length === 0 && !showResults ? t('results.error') : null
  const errorNotice = searchNotice ?? loadNotice
  const notice = errorNotice ?? (jumpFailed && !invalidRegex ? t('jump.unavailable') : null)
  const noticeIsError = errorNotice !== null
  const resultsButtonLabel = resultsOpen
    ? t('results.hide', { count: countAria })
    : t('results.show', { count: countAria })
  const isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform ?? '')
  const primaryShortcut = isApple ? '⌘F' : 'Ctrl+F'
  const primaryShortcutAria = isApple ? 'Meta+F' : 'Control+F'

  const panel = open && position !== null
    ? h(
      Portal,
      { onKeyDown: onDocumentKeyDown },
      h(
        'div',
        {
          id: panelId,
          ref: panelRef,
          className: 'dsf-panel',
          role: 'search',
          'aria-label': t('panel.label'),
          'data-dsh-session-find': sessionId,
          style: { top: position.top, right: position.right, maxHeight: position.maxHeight },
          onKeyDown: onPanelKeyDown,
        },
        h(
          'div',
          { className: 'dsf-search-row' },
          h('input', {
            ref: inputRef,
            className: 'dsf-input',
            type: 'text',
            value: query,
            placeholder: t('input.placeholder'),
            'aria-label': t('input.label'),
            'aria-controls': showResults ? resultsId : undefined,
            'aria-invalid': invalidRegex ? 'true' : undefined,
            'aria-describedby': invalidRegex ? errorNoticeId : undefined,
            autoComplete: 'off',
            autoCorrect: 'off',
            autoCapitalize: 'none',
            spellCheck: false,
            onChange: event => { changeQuery(event.target.value) },
            onKeyDown: onInputKeyDown,
            onCompositionStart,
            onCompositionEnd,
          }),
          h(
            'div',
            { className: 'dsf-options', role: 'group', 'aria-label': t('options.label') },
            h(
              OptionToggle,
              {
                label: t('option.caseSensitive'),
                pressed: caseSensitive,
                onClick: () => { toggleOption('caseSensitive') },
              },
              h(OptionGlyph, { kind: 'caseSensitive' }),
            ),
            h(
              OptionToggle,
              {
                label: t('option.wholeWord'),
                pressed: wholeWord,
                onClick: () => { toggleOption('wholeWord') },
              },
              h(OptionGlyph, { kind: 'wholeWord' }),
            ),
            h(
              OptionToggle,
              {
                label: t('option.regex'),
                pressed: regex,
                invalid: invalidRegex,
                onClick: () => { toggleOption('regex') },
              },
              h(OptionGlyph, { kind: 'regex' }),
            ),
          ),
          query.length === 0
            ? h('span', { className: 'dsf-count-placeholder', 'aria-hidden': 'true' })
            : h(
              'button',
              {
                type: 'button',
                className: 'dsf-results-toggle',
                'aria-label': resultsButtonLabel,
                'aria-expanded': resultsOpen,
                'aria-controls': resultsOpen ? resultsId : undefined,
                title: resultsButtonLabel,
                onMouseDown: event => { event.preventDefault() },
                onClick: () => { setResultsOpen(value => !value) },
              },
              h('span', { 'aria-hidden': 'true' }, countText),
              h(ChevronIcon, { direction: resultsOpen ? 'up' : 'down' }),
            ),
          h('span', { className: 'dsf-sr-only', 'aria-live': 'polite', 'aria-atomic': 'true' }, countAria),
          h(
            'button',
            {
              type: 'button',
              className: 'dsf-icon-button',
              'aria-label': t('find.previous'),
              title: t('find.previous'),
              disabled: matches.length === 0,
              onMouseDown: event => { event.preventDefault() },
              onClick: () => { step(-1) },
            },
            h(ChevronIcon, { direction: 'up' }),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dsf-icon-button',
              'aria-label': t('find.next'),
              title: t('find.next'),
              disabled: matches.length === 0,
              onMouseDown: event => { event.preventDefault() },
              onClick: () => { step(1) },
            },
            h(ChevronIcon, { direction: 'down' }),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dsf-icon-button',
              'aria-label': t('find.close'),
              title: t('find.close'),
              onClick: close,
            },
            h(CloseIcon, null),
          ),
        ),
        notice !== null
          ? h(
            'div',
            {
              id: invalidRegex ? errorNoticeId : undefined,
              className: noticeIsError ? 'dsf-notice dsf-notice-error' : 'dsf-notice',
              role: noticeIsError ? 'alert' : 'status',
              title: invalidRegex && searchError !== null ? searchError : undefined,
            },
            notice,
          )
          : null,
        showResults
          ? h(
            'div',
            { id: resultsId, ref: listRef, className: 'dsf-results' },
            emptyMessage !== null
              ? h(
                'div',
                {
                  id: invalidRegex ? errorNoticeId : undefined,
                  className: 'dsf-empty',
                  role: invalidRegex ? 'alert' : 'status',
                  title: invalidRegex && searchError !== null ? searchError : undefined,
                },
                emptyMessage,
              )
              : h(
                'ul',
                { className: 'dsf-list', 'aria-label': t('results.label') },
                matches.map((match, index) => h(
                  'li',
                  { key: match.id },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: index === safeIndex ? 'dsf-result dsf-result-current' : 'dsf-result',
                      'data-dsf-index': index,
                      'aria-current': index === safeIndex ? 'true' : undefined,
                      onMouseDown: event => { event.preventDefault() },
                      onClick: () => { selectResult(index) },
                    },
                    h('span', { className: 'dsf-role' }, match.role === 'assistant' ? t('role.assistant') : t('role.user')),
                    h(
                      'span',
                      { className: 'dsf-snippet' },
                      match.snippet.before,
                      h('mark', null, match.snippet.match),
                      match.snippet.after,
                    ),
                  ),
                )),
              ),
          )
          : null,
        h(
          'div',
          { className: 'dsf-footer' },
          h(
            'span',
            null,
            h('span', { role: 'status' }, scopeText),
            showHistoryRetry
              ? h('button', {
                type: 'button',
                className: 'dsf-retry-button',
                onMouseDown: (event) => { event.preventDefault() },
                onClick: requestOlderHistory,
              }, t('history.retry'))
              : null,
          ),
          h('span', null, t('hint.keys')),
        ),
      ),
    )
    : null

  return h(
    React.Fragment,
    null,
    h('style', null, `${FIND_STYLES}\n${highlightStyle(highlightName)}`),
    h(
      'button',
      {
        ref: triggerRef,
        type: 'button',
        className: 'dsf-trigger',
        'data-dsh-session-find-trigger': '',
        'data-dsh-session-find-session': sessionId,
        'aria-label': t('action.find'),
        'aria-keyshortcuts': primaryShortcutAria,
        'aria-expanded': open,
        'aria-controls': open ? panelId : undefined,
        title: `${t('action.find')} (${primaryShortcut})`,
        onClick: () => {
          if (state.open) close()
          else host.open()
        },
      },
      h(SearchIcon, null),
    ),
    panel,
  )
}
