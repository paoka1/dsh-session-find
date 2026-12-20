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
import { DEFAULT_SEARCH_CHANNELS, SEARCH_CHANNELS } from '../core/channels.js'
import { extractSearchDocuments } from '../core/documents.js'
import { compileSearch, findMatches } from '../core/search.js'
import { clearHighlight, highlightOccurrence, highlightStyle } from './highlight.js'
import { GLOBAL_TARGET_MATCH_OPTIONS, resolveGlobalTargetMatch } from './global-target.js'
import { findMatchRow, resolveRevealedTarget, revealMatchTarget } from './reveal.js'
import { pinMatchScroll, scrollMatchIntoView } from './scroll.js'
import { resolveActiveIndex } from './selection.js'
import { FIND_STYLES } from './styles.js'

const h = React.createElement
const HISTORY_LOAD_DELAY_MS = 250
const GLOBAL_JUMP_OPEN_TIMEOUT_MS = 4000
const GLOBAL_JUMP_HISTORY_TIMEOUT_MS = 2500
const GLOBAL_JUMP_LOAD_TIMEOUT_MS = 5000
const GLOBAL_JUMP_TARGET_TIMEOUT_MS = 2200
const GLOBAL_JUMP_DOM_TIMEOUT_MS = 1800
const GLOBAL_JUMP_TOTAL_TIMEOUT_MS = 10000
const GLOBAL_JUMP_POLL_MS = 100
const NO_JUMP_SNAPSHOT = { request: null }
const NO_JUMP_STORE = {
  getSnapshot: () => NO_JUMP_SNAPSHOT,
  subscribe: () => () => {},
}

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
 * Human summary of the selected search channels.
 * @param channels - selected channel ids.
 * @param t - localized translate seat.
 * @returns a compact channel summary.
 */
function channelSummary(channels, t) {
  const selected = SEARCH_CHANNELS.filter(channel => channels.includes(channel))
  if (selected.length === 0) return t('scope.none')
  if (selected.length === SEARCH_CHANNELS.length) return t('scope.all')
  return selected.map(channel => t(`channel.${channel}`)).join(' + ')
}

/**
 * Source label shown beside a result's channel chip.
 * @param match - one search match.
 * @param t - localized translate seat.
 * @returns a source label that adds information, or null when the channel
 *   badge already says all that is known.
 */
function matchSourceLabel(match, t) {
  if (match.channel === 'tool') {
    return typeof match.label === 'string' && match.label.length > 0 ? match.label : null
  }
  if (match.channel === 'context') {
    if (typeof match.label === 'string' && match.label.length > 0) return match.label
    return match.nodeKind === 'system-prompt' ? t('role.system') : null
  }
  return match.role === 'assistant' ? t('role.assistant') : t('role.user')
}

/**
 * Cancel a pending jump on genuine outside interaction, but not on the find
 * panel's own controls or typing.
 * @param cancel - callback that invalidates the current jump.
 * @returns cleanup for the installed listeners.
 */
function listenForUserCancel(cancel) {
  const listener = (event) => {
    const target = event.target
    if (target instanceof Element
      && (target.closest('[data-dsh-session-find]') !== null
        || target.closest('[data-dsh-session-find-trigger]') !== null)) return
    cancel()
  }
  const types = ['pointerdown', 'wheel', 'touchstart', 'keydown']
  for (const type of types) window.addEventListener(type, listener, { capture: true, passive: true })
  return () => {
    for (const type of types) window.removeEventListener(type, listener, true)
  }
}

/**
 * Header trigger and its portaled find panel.
 * @param props - Session slot props, localized translate seat, and this entry's host store.
 * @returns the trigger button plus an optional panel.
 */
export function FindTrigger(props) {
  const {
    sessionId, host, loadOlder, loadThrough, jumpStore,
    useChat, useConversation, useSession, useDocumentPortal, t,
  } = props
  const Portal = useDocumentPortal()
  const state = useSyncExternalStore(host.subscribe, host.getSnapshot, host.getSnapshot)
  const open = state.open
  const jumps = jumpStore ?? NO_JUMP_STORE
  const jumpSnapshot = useSyncExternalStore(jumps.subscribe, jumps.getSnapshot, jumps.getSnapshot)
  const pendingJump = jumpSnapshot.request?.sessionId === sessionId ? jumpSnapshot.request : null
  // Returning null while closed keeps Chat's streaming publications from
  // re-rendering the header for a panel that is not visible.
  const chat = useChat(snapshot => (open || pendingJump !== null) ? snapshot : null)
  const inheritedFolded = useConversation(snapshot => snapshot.inheritedHistoryFolded === true)
  const hasMore = useSession(snapshot => snapshot.hasMore) && !inheritedFolded
  const firstSeq = useSession(snapshot => snapshot.firstSeq)
  const loading = useSession(snapshot => snapshot.openState === 'cold' || snapshot.openState === 'loading')
  const failed = useSession(snapshot => snapshot.openState === 'error')
  const historyLoadStatus = useSession(snapshot => snapshot.historyLoadStatus)
  const openState = useSession(snapshot => snapshot.openState)
  const [query, setQuery] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [regex, setRegex] = useState(false)
  const [channels, setChannels] = useState(() => [...DEFAULT_SEARCH_CHANNELS])
  const [scopeOpen, setScopeOpen] = useState(false)
  const [historyStoppedQuery, setHistoryStoppedQuery] = useState(null)
  const [revealing, setRevealing] = useState(false)
  const [composing, setComposing] = useState(false)
  const [historyReadyQuery, setHistoryReadyQuery] = useState(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [jumpFailed, setJumpFailed] = useState(false)
  const [jumpLanded, setJumpLanded] = useState(false)
  const [resultsOpen, setResultsOpen] = useState(false)
  const triggerRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const panelRef = useRef(null)
  const scopeRef = useRef(null)
  const scopeButtonRef = useRef(null)
  const liveTimerRef = useRef(undefined)
  const revealFeedbackTimerRef = useRef(undefined)
  const composingRef = useRef(false)
  const lastFocusRequestRef = useRef(-1)
  const lastOpenRequestRef = useRef(-1)
  const previousFocusRef = useRef(null)
  const wasOpenRef = useRef(false)
  const chatRef = useRef(chat)
  chatRef.current = chat
  const openStateRef = useRef(openState)
  openStateRef.current = openState
  const historyLoadStatusRef = useRef(historyLoadStatus)
  historyLoadStatusRef.current = historyLoadStatus
  const openRef = useRef(open)
  openRef.current = open
  const suppressOpenJumpRef = useRef(false)
  const documents = useMemo(() => extractSearchDocuments(chat, channels), [chat, channels])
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
    && historyStoppedQuery !== query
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
  const scopeId = `${highlightName}-scope`
  const errorNoticeId = `${highlightName}-error`
  const queryRef = useRef(query)
  const matchesRef = useRef(matches)
  const activeIndexRef = useRef(safeIndex)
  const optionsRef = useRef(searchOptions)
  const activeMatchIdRef = useRef(null)
  const pendingInitialJumpRef = useRef(false)
  const scrollPinRef = useRef(null)
  const jumpTokenRef = useRef(0)
  const releaseScrollPin = useCallback(() => {
    scrollPinRef.current?.()
    scrollPinRef.current = null
  }, [])
  const cancelRevealFeedback = useCallback(() => {
    if (revealFeedbackTimerRef.current !== undefined) {
      window.clearTimeout(revealFeedbackTimerRef.current)
      revealFeedbackTimerRef.current = undefined
    }
    setRevealing(false)
  }, [])
  const cancelJump = useCallback(() => {
    jumpTokenRef.current += 1
    releaseScrollPin()
    cancelRevealFeedback()
  }, [cancelRevealFeedback, releaseScrollPin])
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
    cancelJump()
    clearLiveJump()
  }, [cancelJump, clearLiveJump, highlightName])

  useEffect(() => {
    if (open) return
    wasOpenRef.current = false
    previousFocusRef.current = null
    pendingInitialJumpRef.current = false
    suppressOpenJumpRef.current = false
    setJumpFailed(false)
    setResultsOpen(false)
    setScopeOpen(false)
    clearHighlight(highlightName)
    cancelJump()
    clearLiveJump()
  }, [cancelJump, clearLiveJump, open, highlightName])

  const findRootForMatch = useCallback((match) => {
    for (const root of conversationRoots(triggerRef.current, sessionId)) {
      if (findMatchRow(root, match) !== null) return root
    }
    return null
  }, [sessionId])
  const cancelJumpRef = useRef(cancelJump)
  cancelJumpRef.current = cancelJump
  const clearLiveJumpRef = useRef(clearLiveJump)
  clearLiveJumpRef.current = clearLiveJump
  const findRootForMatchRef = useRef(findRootForMatch)
  findRootForMatchRef.current = findRootForMatch

  const installMatchPin = useCallback((root, match, forQuery, token) => {
    scrollPinRef.current = pinMatchScroll({
      root,
      reapply: () => {
        if (token !== jumpTokenRef.current) return false
        const againTarget = resolveRevealedTarget(root, match)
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
  }, [highlightName])

  const jumpToMatch = useCallback(async (match, forQuery) => {
    cancelRevealFeedback()
    releaseScrollPin()
    clearHighlight(highlightName)
    setJumpFailed(false)
    const token = ++jumpTokenRef.current
    const root = findRootForMatch(match)
    if (root === null) {
      setJumpFailed(true)
      return
    }
    const feedbackTimer = window.setTimeout(() => {
      revealFeedbackTimerRef.current = undefined
      if (token === jumpTokenRef.current) setRevealing(true)
    }, 180)
    revealFeedbackTimerRef.current = feedbackTimer
    const stopListening = listenForUserCancel(cancelJump)
    try {
      const target = await revealMatchTarget(root, match, {
        isCancelled: () => token !== jumpTokenRef.current,
      })
      if (token !== jumpTokenRef.current) return
      if (target === null) {
        setJumpFailed(true)
        return
      }
      const range = highlightOccurrence(
        target,
        forQuery,
        match.occurrence,
        optionsRef.current,
        highlightName,
      )
      const positioned = scrollMatchIntoView({
        root,
        trigger: triggerRef.current,
        target,
        range,
        panel: panelRef.current,
      })
      if (token !== jumpTokenRef.current) return
      setJumpFailed(!positioned)
      if (!positioned) return
      installMatchPin(root, match, forQuery, token)
    } finally {
      window.clearTimeout(feedbackTimer)
      if (revealFeedbackTimerRef.current === feedbackTimer) revealFeedbackTimerRef.current = undefined
      if (token === jumpTokenRef.current) setRevealing(false)
      stopListening()
    }
  }, [cancelJump, cancelRevealFeedback, findRootForMatch, highlightName, installMatchPin, releaseScrollPin])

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
    void jumpToMatch(match, queryRef.current)
    return true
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
    cancelJump()
    setHistoryStoppedQuery(null)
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
  }, [cancelJump, highlightName, scheduleLiveJump])

  const toggleOption = (option) => {
    cancelJump()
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

  const applyChannels = (next) => {
    if (next.length === channels.length && next.every((channel, index) => channel === channels[index])) return
    const active = matchesRef.current[activeIndexRef.current]
    setChannels(next)
    if (active !== undefined && next.includes(active.channel)) return
    cancelJump()
    activeMatchIdRef.current = null
    pendingInitialJumpRef.current = false
    activeIndexRef.current = 0
    setActiveIndex(0)
    setJumpFailed(false)
    clearHighlight(highlightName)
    scheduleLiveJump(queryRef.current)
  }

  const toggleChannel = (channel) => {
    const next = channels.includes(channel)
      ? channels.filter(value => value !== channel)
      : SEARCH_CHANNELS.filter(value => channels.includes(value) || value === channel)
    applyChannels(next)
  }

  const resetChannels = () => {
    applyChannels([...DEFAULT_SEARCH_CHANNELS])
  }

  const toggleScope = (event) => {
    const next = !scopeOpen
    const active = document.activeElement
    const focusWasInside = next === false && scopeRef.current !== null
      && active !== null && scopeRef.current.contains(active)
    setScopeOpen(next)
    if (next) {
      setResultsOpen(false)
      if (event?.detail === 0) {
        window.requestAnimationFrame(() => {
          const first = scopeRef.current?.querySelector('input[type="checkbox"]')
          if (first instanceof HTMLElement) first.focus({ preventScroll: true })
        })
      }
    } else if (focusWasInside) {
      scopeButtonRef.current?.focus({ preventScroll: true })
    }
  }

  const toggleResults = () => {
    const next = !resultsOpen
    const active = document.activeElement
    const focusWasInsideScope = next && scopeOpen && scopeRef.current !== null
      && active !== null && scopeRef.current.contains(active)
    setResultsOpen(next)
    if (next) setScopeOpen(false)
    if (focusWasInsideScope) inputRef.current?.focus({ preventScroll: true })
  }

  const stopHistory = () => { setHistoryStoppedQuery(query) }
  const continueHistory = () => { setHistoryStoppedQuery(null) }
  const retryHistory = () => {
    setHistoryStoppedQuery(null)
    requestOlderHistory()
  }

  const close = useCallback(() => {
    const active = document.activeElement
    const focusWasInside = active instanceof Element && active.closest('[data-dsh-session-find]') !== null
    const previous = previousFocusRef.current
    previousFocusRef.current = null
    clearHighlight(highlightName)
    clearLiveJump()
    cancelJump()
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
  }, [cancelJump, clearLiveJump, highlightName, host])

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
    if (suppressOpenJumpRef.current) {
      suppressOpenJumpRef.current = false
      return
    }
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

  useEffect(() => {
    if (pendingJump === null) return undefined
    const request = pendingJump
    setJumpLanded(false)
    let aborted = false
    let cancelled = false
    let completed = false
    let stopCancel = () => {}
    let token = 0
    let overallTimer = 0
    const isStopped = () => aborted || cancelled || completed
    const sleep = ms => new Promise(resolve => { window.setTimeout(resolve, ms) })
    const clearOverallTimer = () => {
      if (overallTimer === 0) return
      window.clearTimeout(overallTimer)
      overallTimer = 0
    }
    const waitFor = async (predicate, timeoutMs) => {
      const deadline = Date.now() + timeoutMs
      while (!isStopped() && token === jumpTokenRef.current) {
        const value = predicate()
        if (value !== null && value !== undefined) return value
        if (Date.now() >= deadline) return null
        await sleep(GLOBAL_JUMP_POLL_MS)
      }
      return null
    }
    const finish = () => {
      completed = true
      stopCancel()
      clearOverallTimer()
    }
    const yieldRequest = () => {
      if (completed) return
      completed = true
      stopCancel()
      clearOverallTimer()
      jumps.complete(request.id)
    }
    const fail = () => {
      if (completed || isStopped()) return
      completed = true
      stopCancel()
      clearOverallTimer()
      cancelJumpRef.current()
      clearHighlight(highlightName)
      composingRef.current = false
      setComposing(false)
      setQuery(request.query)
      queryRef.current = request.query
      setCaseSensitive(false)
      setWholeWord(false)
      setRegex(false)
      optionsRef.current = GLOBAL_TARGET_MATCH_OPTIONS
      const channels = request.scopes.filter(scope => scope === 'text' || scope === 'tool')
      setChannels(channels.length > 0 ? channels : ['text'])
      activeIndexRef.current = 0
      activeMatchIdRef.current = null
      pendingInitialJumpRef.current = false
      setActiveIndex(0)
      setJumpFailed(true)
      setJumpLanded(false)
      setResultsOpen(false)
      setScopeOpen(false)
      setHistoryStoppedQuery(request.query)
      suppressOpenJumpRef.current = true
      host.open()
      jumps.complete(request.id)
    }
    const cancel = () => {
      if (completed || aborted) return
      aborted = true
      completed = true
      stopCancel()
      clearOverallTimer()
      cancelJumpRef.current()
      clearHighlight(highlightName)
      setJumpLanded(false)
      jumps.complete(request.id)
    }
    const run = async () => {
      clearLiveJumpRef.current()
      cancelJumpRef.current()
      clearHighlight(highlightName)
      token = jumpTokenRef.current
      stopCancel = listenForUserCancel(cancel)
      if (openRef.current && queryRef.current.length > 0) {
        setHistoryStoppedQuery(queryRef.current)
      }
      const opened = await waitFor(() => {
        const state = openStateRef.current
        return state === 'open' ? true : state === 'error' ? false : null
      }, GLOBAL_JUMP_OPEN_TIMEOUT_MS)
      if (isStopped()) return
      if (token !== jumpTokenRef.current) {
        yieldRequest()
        return
      }
      if (opened !== true) {
        fail()
        return
      }
      await waitFor(() => {
        const status = historyLoadStatusRef.current
        return status === 'loading' || status === 'pendingConsumption' ? null : true
      }, GLOBAL_JUMP_HISTORY_TIMEOUT_MS)
      if (isStopped()) return
      if (token !== jumpTokenRef.current) {
        yieldRequest()
        return
      }
      if (typeof loadThrough === 'function') {
        try {
          await Promise.race([
            loadThrough(sessionId, request.target.seq),
            sleep(GLOBAL_JUMP_LOAD_TIMEOUT_MS),
          ])
        } catch {
          // The target poll below decides whether history was enough.
        }
      }
      if (isStopped()) return
      if (token !== jumpTokenRef.current) {
        yieldRequest()
        return
      }
      const target = await waitFor(
        () => resolveGlobalTargetMatch(chatRef.current, request.target, request.query),
        GLOBAL_JUMP_TARGET_TIMEOUT_MS,
      )
      if (isStopped()) return
      if (token !== jumpTokenRef.current) {
        yieldRequest()
        return
      }
      if (target === null) {
        fail()
        return
      }
      const root = await waitFor(
        () => findRootForMatchRef.current(target.match),
        GLOBAL_JUMP_DOM_TIMEOUT_MS,
      )
      if (isStopped()) return
      if (token !== jumpTokenRef.current) {
        yieldRequest()
        return
      }
      if (root === null) {
        fail()
        return
      }
      let targetElement
      try {
        targetElement = await revealMatchTarget(root, target.match, {
          isCancelled: () => isStopped() || token !== jumpTokenRef.current,
        })
      } catch {
        targetElement = null
      }
      if (isStopped()) return
      if (token !== jumpTokenRef.current) {
        yieldRequest()
        return
      }
      if (targetElement === null) {
        fail()
        return
      }
      let range = null
      if (target.highlight !== null) {
        range = highlightOccurrence(
          targetElement,
          request.query,
          target.highlight.occurrence,
          GLOBAL_TARGET_MATCH_OPTIONS,
          highlightName,
        )
      }
      const positioned = scrollMatchIntoView({
        root,
        trigger: triggerRef.current,
        target: targetElement,
        range,
        panel: panelRef.current,
      })
      if (isStopped()) return
      if (token !== jumpTokenRef.current) {
        yieldRequest()
        return
      }
      if (!positioned) {
        fail()
        return
      }
      const release = pinMatchScroll({
        root,
        reapply: () => {
          if (isStopped() || token !== jumpTokenRef.current) return false
          const againTarget = resolveRevealedTarget(root, target.match)
          if (againTarget === null) return false
          const againRange = target.highlight !== null
            ? highlightOccurrence(
              againTarget,
              request.query,
              target.highlight.occurrence,
              GLOBAL_TARGET_MATCH_OPTIONS,
              highlightName,
            )
            : null
          return scrollMatchIntoView({
            root,
            trigger: triggerRef.current,
            target: againTarget,
            range: againRange,
            panel: panelRef.current,
          })
        },
      })
      scrollPinRef.current = release
      finish()
      setJumpFailed(false)
      setJumpLanded(true)
      jumps.complete(request.id)
    }
    overallTimer = window.setTimeout(() => {
      if (completed || isStopped()) return
      fail()
    }, GLOBAL_JUMP_TOTAL_TIMEOUT_MS)
    void run().catch(() => {
      if (!completed && !isStopped()) fail()
    })
    return () => {
      cancelled = true
      stopCancel()
      clearOverallTimer()
      if (!completed) {
        cancelJumpRef.current()
        clearHighlight(highlightName)
        jumps.complete(request.id)
      }
    }
  }, [pendingJump, jumps, sessionId, loadThrough, host, highlightName])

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
    if (scopeOpen) {
      setScopeOpen(false)
      scopeButtonRef.current?.focus({ preventScroll: true })
      return
    }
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
  const noChannels = channels.length === 0
  const countText = query.length === 0
    ? ''
    : invalidRegex
      ? t('find.invalidRegexShort')
      : noChannels
        ? t('find.noScopes')
        : loading && documents.length === 0
          ? t('find.searching')
          : matches.length === 0
            ? t('find.noMatches')
            : `${safeIndex + 1}/${matches.length}`
  const countAria = query.length === 0
    ? ''
    : invalidRegex
      ? t('find.invalidRegex')
      : noChannels
        ? t('find.noScopesAria')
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
  } else if (noChannels) {
    emptyMessage = t('results.noScopes')
  } else if (loading && documents.length === 0) {
    emptyMessage = t('results.loading')
  } else if (query.length === 0) {
    if (documents.length === 0) emptyMessage = t('results.emptyConversation')
  } else if (matches.length === 0) {
    emptyMessage = documents.length === 0 ? t('results.emptyConversation') : t('results.empty')
  }
  const historyFailed = historyLoadStatus === 'error'
  const historyPaused = historyStoppedQuery === query && query.length > 0 && searchError === null
    && hasMore && !loading && !failed
  const historyScope = inheritedFolded
    ? t('scope.inheritedFolded')
    : hasMore
      ? (historyFailed
          ? t('scope.historyError')
          : historyPaused
            ? t('scope.historyPaused')
            : autoLoadHistory
              ? t('scope.loadingHistory')
              : t('scope.loaded'))
      : null
  const channelsText = channelSummary(channels, t)
  const scopeText = [
    t('scope.current'),
    t('scope.range', { channels: channelsText }),
    ...(historyScope !== null ? [historyScope] : []),
  ].join(' · ')
  const showHistoryRetry = historyFailed && query.length > 0 && searchError === null
    && hasMore && !loading && !failed && typeof loadOlder === 'function'
  const showHistoryStop = autoLoadHistory && !historyFailed
  const showHistoryContinue = historyPaused && !historyFailed
  const historyAction = showHistoryRetry
    ? { label: t('history.retry'), title: t('history.retryTitle'), onClick: retryHistory }
    : showHistoryStop
      ? { label: t('history.stop'), title: t('history.stopTitle'), onClick: stopHistory }
      : showHistoryContinue
        ? { label: t('history.continue'), title: t('history.continueTitle'), onClick: continueHistory }
        : null
  const scopeIsDefault = channels.length === 1 && channels[0] === 'text'
  const showResults = resultsOpen && query.length > 0
  const searchNotice = invalidRegex && !showResults ? t('find.invalidRegex') : null
  const loadNotice = !invalidRegex && failed && documents.length === 0 && !showResults ? t('results.error') : null
  const errorNotice = searchNotice ?? loadNotice
  const noScopesNotice = noChannels && !invalidRegex && !showResults ? t('results.noScopes') : null
  const notice = errorNotice ?? noScopesNotice ?? (jumpFailed && !invalidRegex ? t('jump.unavailable') : null)
  const noticeIsError = errorNotice !== null
  const resultsButtonLabel = noChannels
    ? (resultsOpen ? t('results.hideNoScopes') : t('results.showNoScopes'))
    : resultsOpen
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
          h(
            'button',
            {
              ref: scopeButtonRef,
              type: 'button',
              className: 'dsf-scope-toggle',
              'aria-label': t('scope.range', { channels: channelsText }),
              'aria-expanded': scopeOpen,
              'aria-controls': scopeOpen ? scopeId : undefined,
              title: t('scope.range', { channels: channelsText }),
              'data-active': !scopeIsDefault || undefined,
              onMouseDown: event => { event.preventDefault() },
              onClick: toggleScope,
            },
            h('span', { 'aria-hidden': 'true' }, t('scope.button')),
            h(ChevronIcon, { direction: scopeOpen ? 'up' : 'down' }),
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
                onClick: toggleResults,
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
        scopeOpen
          ? h(
            'div',
            {
              id: scopeId,
              ref: scopeRef,
              className: 'dsf-scope',
              role: 'group',
              'aria-label': t('scope.menuLabel'),
            },
            h('div', { className: 'dsf-scope-title' }, t('scope.menuLabel')),
            SEARCH_CHANNELS.map(channel => h(
              'label',
              {
                key: channel,
                className: 'dsf-scope-option',
                onMouseDown: (event) => { event.preventDefault() },
              },
              h('input', {
                type: 'checkbox',
                className: 'dsf-scope-checkbox',
                checked: channels.includes(channel),
                onChange: () => { toggleChannel(channel) },
              }),
              h(
                'span',
                { className: 'dsf-scope-copy' },
                h('span', { className: 'dsf-scope-name' }, t(`channel.${channel}`)),
                ' ',
                h('span', { className: 'dsf-scope-description' }, t(`scope.channel.${channel}`)),
              ),
            )),
            scopeIsDefault
              ? null
              : h('button', {
                type: 'button',
                className: 'dsf-scope-reset',
                onMouseDown: (event) => { event.preventDefault() },
                onClick: resetChannels,
              }, t('scope.reset')),
          )
          : null,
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
                matches.map((match, index) => {
                  const sourceLabel = matchSourceLabel(match, t)
                  return h(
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
                      h('span', {
                        className: 'dsf-channel',
                        'data-channel': match.channel ?? 'text',
                      }, t(`channel.${match.channel ?? 'text'}`)),
                      ' ',
                      sourceLabel === null
                        ? null
                        : h('span', {
                          className: 'dsf-role',
                          title: sourceLabel,
                        }, sourceLabel),
                      sourceLabel === null ? null : ' ',
                      h(
                        'span',
                        { className: 'dsf-snippet' },
                        match.snippet.before,
                        h('mark', null, match.snippet.match),
                        match.snippet.after,
                      ),
                    ),
                  )
                }),
              ),
          )
          : null,
        h(
          'div',
          { className: 'dsf-footer' },
          h(
            'span',
            null,
            h(
              'span',
              { role: 'status' },
              revealing ? `${scopeText} · ${t('jump.revealing')}` : scopeText,
            ),
            historyAction !== null
              ? h('button', {
                type: 'button',
                className: 'dsf-footer-action',
                title: historyAction.title,
                onMouseDown: (event) => { event.preventDefault() },
                onClick: historyAction.onClick,
              }, historyAction.label)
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
    h(
      'span',
      { className: 'dsf-sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
      jumpLanded ? t('jump.landed') : '',
    ),
    panel,
  )
}
