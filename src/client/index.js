/**
 * Client entry for dsh-session-find.
 *
 * One header utility per Session owns the find bar. A fixed Ctrl/Cmd+F row
 * routes to the mounted bar whose conversation contains the input target, so
 * the same chord can coexist with Find in file inside code previews. Desktop
 * falls back to the visible conversation header; a browser tab leaves the
 * chord to the browser outside conversations (except for the plugin's own
 * trigger) so native Find remains available.
 */
import { FindTrigger } from './find-widget.js'
import { createHostStore } from './host-store.js'
import { en, zh } from './locales.js'

const NS = 'sessionFind'
const FIND = { code: 'KeyF', modifiers: ['primary'] }
const SHORTCUT_ID = 'sessionFind.find'
const TRIGGER_ID = 'session-find'

export const inject = ['slots', 'locale']

/**
 * Register the localized copy, Session-header find bar, and fixed shortcut.
 * @param ctx - plugin-owned Client context.
 */
export function apply(ctx) {
  const t = ctx.locale.bind(NS)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'session-find: dictionaries')

  const hosts = new Map()
  let nextMountOrder = 0
  const hostFor = (sessionId) => {
    let host = hosts.get(sessionId)
    if (host === undefined) {
      host = createHostStore(sessionId, () => nextMountOrder++)
      hosts.set(sessionId, host)
    }
    return host
  }
  const visibleHost = () => {
    let latest
    for (const host of hosts.values()) {
      if (!host.isTriggerVisible()) continue
      if (latest === undefined || host.mountOrder > latest.mountOrder) latest = host
    }
    return latest
  }

  ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: TRIGGER_ID,
    order: 0,
    locale: NS,
    inject: sessionId => ({ host: hostFor(sessionId) }),
  }, FindTrigger))

  ctx.inject(['shortcuts'], (scope) => {
    const described = scope.shortcuts.describeBinding(FIND)
    if (described.binding === null) return
    scope.effect(() => {
      const disposeFixed = scope.shortcuts.registerFixed({
        id: SHORTCUT_ID,
        label: () => t('shortcut.find'),
        keys: described.keys,
        bindings: [FIND],
        group: 'application',
      })
      const disposeInput = scope.shortcuts.observeFixedInput((input) => {
        if (input.type !== 'keydown') return
        const { gesture, context } = input
        if (gesture.code !== FIND.code || gesture.repeat || gesture.composing || gesture.defaultPrevented) return
        if (gesture.alt || gesture.shift) return
        const primary = scope.shortcuts.platform === 'macos'
          ? gesture.meta && !gesture.control
          : gesture.control && !gesture.meta
        if (!primary || context.modal !== null) return

        const target = context.target
        if (target !== null && target.closest('.xterm, [data-code-preview]') !== null) return

        const panel = target?.closest('[data-dsh-session-find]') ?? null
        if (panel !== null) {
          const id = panel.getAttribute('data-dsh-session-find')
          const host = id === null ? undefined : hosts.get(id)
          if (host?.mounted === true) {
            input.consume()
            host.focus()
          }
          return
        }

        const conversation = target?.closest('[data-conversation-session]') ?? null
        let host
        if (conversation !== null) {
          const id = conversation.getAttribute('data-conversation-session')
          host = id === null ? undefined : hosts.get(id)
          if (host?.mounted !== true) return
        } else {
          const ownTrigger = target !== null ? target.closest('[data-dsh-session-find-trigger]') : null
          if (ownTrigger !== null) {
            const id = ownTrigger.getAttribute('data-dsh-session-find-session')
            host = id === null ? undefined : hosts.get(id)
            if (host?.mounted !== true) return
          } else {
            if (scope.shortcuts.runtime === 'web') return
            host = visibleHost()
          }
        }
        if (host?.mounted !== true) return
        input.consume()
        host.open()
      })
      return () => {
        disposeInput()
        disposeFixed()
      }
    }, 'session-find: shortcut')
  })
}
