import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

/**
 * Load the generated browser bundle with a minimal module-loader shim and a
 * React stub. Components are registered but never rendered, so only top-level
 * imports and plugin setup need to execute.
 */
async function loadPlugin() {
  let definition
  const previousWindow = globalThis.window
  globalThis.window = {
    __ModuleLoader__: {
      load(value) {
        definition = value
      },
    },
  }
  try {
    await import(`${pathToFileURL(path.resolve('client.js')).href}?plugin-test=${Date.now()}`)
  } finally {
    globalThis.window = previousWindow
  }
  assert.ok(definition, 'client.js must register a module-loader definition')
  const React = {
    createElement() {},
    Fragment: Symbol('Fragment'),
    useCallback() {},
    useEffect() {},
    useId() {},
    useLayoutEffect() {},
    useMemo() {},
    useRef() {},
    useState() {},
    useSyncExternalStore() {},
  }
  return definition.factory(name => {
    if (name === 'react') return React
    throw new Error(`unexpected external module: ${name}`)
  })
}

function createPluginHarness() {
  const effects = []
  const slots = []
  const fixed = []
  const normal = []
  const mainEntries = []
  const layoutSelections = []
  const openedSessions = []
  const loadOlderCalls = []
  let observer
  let platform = 'windows'
  let runtime = 'desktop'
  let shortcutsInstalled = false
  let sessionSnapshot = { openState: 'open', hasMore: true, historyLoadStatus: 'idle' }

  const shortcuts = {
    get platform() {
      return platform
    },
    get runtime() {
      return runtime
    },
    describeBinding: () => ({
      binding: { code: 'KeyF', modifiers: ['primary'] },
      keys: ['Ctrl', 'F'],
      issue: null,
      conflicts: [],
    }),
    registerFixed(command) {
      fixed.push(command)
      return () => {}
    },
    register(command) {
      normal.push(command)
      return () => {}
    },
    observeFixedInput(listener) {
      observer = listener
      return () => { observer = undefined }
    },
  }

  const ctx = {
    sessions: {
      binding(sessionId) {
        return {
          session: {
            getSnapshot() {
              return sessionSnapshot
            },
            async loadOlder() {
              loadOlderCalls.push(sessionId)
            },
          },
        }
      },
    },
    layout: {
      selectPanel(panelId) {
        layoutSelections.push(panelId)
      },
    },
    uiWorkspace: {
      openSession(sessionId) {
        openedSessions.push(sessionId)
      },
    },
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') effects.push(dispose)
    },
    locale: {
      bind: () => key => key,
      register: () => () => {},
    },
    slots: {
      inject(_name, callback) { callback() },
      register(options, component) {
        slots.push({ options, component })
        if (options.name === 'main' && typeof options.key === 'string') {
          mainEntries.push({ options: { key: options.key } })
        }
        return () => {}
      },
      entries(name) {
        return name === 'main' ? mainEntries : []
      },
    },
    inject(names, callback) {
      if (names.includes('shortcuts')) {
        shortcutsInstalled = true
        callback({ shortcuts, effect: ctx.effect })
      }
    },
  }
  return {
    ctx,
    slots,
    fixed,
    normal,
    layoutSelections,
    openedSessions,
    get observer() {
      return observer
    },
    get shortcutsInstalled() {
      return shortcutsInstalled
    },
    loadOlderCalls,
    setPlatform(value) {
      platform = value
    },
    setRuntime(value) {
      runtime = value
    },
    setSessionSnapshot(value) {
      sessionSnapshot = value
    },
  }
}

function eventTarget({ conversation, panel, codePreview, trigger }) {
  return {
    closest(selector) {
      if (selector === '.xterm, [data-code-preview]') return codePreview ? { preview: true } : null
      if (selector === '[data-dsh-session-find]') return panel ?? null
      if (selector === '[data-dsh-session-find-trigger]') return trigger ?? null
      if (selector === '[data-conversation-session]') return conversation ?? null
      return null
    },
  }
}

function shortcutInput(harness, target, overrides = {}) {
  const consumed = []
  const input = {
    type: 'keydown',
    gesture: {
      code: 'KeyF', control: true, meta: false, alt: false, shift: false,
      repeat: false, composing: false, defaultPrevented: false,
      ...overrides.gesture,
    },
    context: { modal: overrides.modal ?? null, target },
    consume() { consumed.push(true) },
  }
  harness.observer(input)
  return consumed.length > 0
}

function headerSlot(harness) {
  const slot = harness.slots.find(entry =>
    entry.options.name === 'conversation.session.header.utilities')
  assert.ok(slot, 'header slot must be registered')
  return slot
}

test('the generated client registers the header, global panel, sidebar entry, locale, and shortcuts', async () => {
  const plugin = await loadPlugin()
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'sessions', 'layout', 'uiWorkspace'])
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)

  assert.equal(harness.shortcutsInstalled, true)
  assert.equal(harness.slots.length, 3)
  const slot = headerSlot(harness)
  assert.equal(slot.options.id, 'session-find')
  assert.equal(slot.options.locale, 'sessionFind')
  assert.equal(typeof slot.options.inject, 'function')

  const main = harness.slots.find(entry => entry.options.name === 'main')
  assert.ok(main, 'the global search main panel must be registered')
  assert.equal(main.options.key, 'session-find-global')
  assert.equal(main.options.locale, 'sessionFind')
  const mainFace = main.options.inject()
  assert.equal(typeof mainFace.store.getSnapshot, 'function')
  assert.equal(typeof mainFace.store.subscribe, 'function')
  assert.equal(typeof mainFace.openResult, 'function')

  const sidebar = harness.slots.find(entry => entry.options.name === 'sidebar.panellist')
  assert.ok(sidebar, 'the sidebar search entry must be registered')
  assert.equal(sidebar.options.id, 'session-find-global')
  assert.equal(sidebar.options.order, 5)
  assert.equal(sidebar.options.label(), 'global.nav')

  assert.equal(harness.fixed.length, 1)
  assert.equal(harness.fixed[0].id, 'sessionFind.find')
  assert.equal(harness.fixed[0].group, 'application')
  assert.deepEqual(harness.fixed[0].bindings, [{ code: 'KeyF', modifiers: ['primary'] }])

  assert.equal(harness.normal.length, 1)
  const command = harness.normal[0]
  assert.equal(command.id, 'sessionFind.searchAll')
  assert.equal(command.label(), 'shortcut.global')
  assert.deepEqual(command.regions, ['page', 'editable'])
  assert.deepEqual(command.modals, [])
  assert.deepEqual(command.defaults['desktop:windows'], { code: 'KeyE', modifiers: ['primary', 'alt'] })
  assert.deepEqual(command.defaults['web:windows'], { code: 'KeyE', modifiers: ['primary', 'shift'] })
  assert.equal(command.defaults['web:linux'], undefined)

  const first = slot.options.inject('session-a')
  const second = slot.options.inject('session-a')
  assert.equal(first.host, second.host)
  assert.equal(first.host.sessionId, 'session-a')
  assert.equal(typeof first.loadThrough, 'function')
  assert.equal(typeof first.jumpStore.enqueue, 'function')
})

test('the configurable global command focuses and selects the registered search panel', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  const main = harness.slots.find(entry => entry.options.name === 'main')
  const { store } = main.options.inject()
  const result = harness.normal[0].resolve({})
  assert.equal(result.status, 'handled')
  result.run()
  assert.deepEqual(harness.layoutSelections, ['session-find-global'])
  assert.equal(store.getSnapshot().focusPending, true)
})

test('a cancelled global result open does not leave the current view', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  const main = harness.slots.find(entry => entry.options.name === 'main')
  const { openResult } = main.options.inject()
  const originalFetch = globalThis.fetch
  let received = null
  globalThis.fetch = async (url, init) => {
    received = { url, init }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          target: {
            sessionId: 's-a',
            seq: 5,
            type: 'user/message',
            channel: 'text',
            role: 'user',
          },
        }
      },
    }
  }
  try {
    const controller = new AbortController()
    controller.abort()
    await openResult({
      sessionId: 's-a',
      seq: 5,
      query: 'alpha',
      scopes: ['text'],
      signal: controller.signal,
    })
    assert.equal(received.init.signal, controller.signal)
    assert.deepEqual(harness.openedSessions, [])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('the header face can request older history for its own session', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  const face = headerSlot(harness).options.inject('session-a')
  assert.equal(typeof face.loadOlder, 'function')
  await face.loadOlder('session-a')
  assert.deepEqual(harness.loadOlderCalls, ['session-a'])
})

test('the history loader skips a non-idle or exhausted Session but retries an error', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  const face = headerSlot(harness).options.inject('session-a')

  harness.setSessionSnapshot({ openState: 'open', hasMore: true, historyLoadStatus: 'loading' })
  await face.loadOlder('session-a')
  harness.setSessionSnapshot({ openState: 'open', hasMore: true, historyLoadStatus: 'pendingConsumption' })
  await face.loadOlder('session-a')
  harness.setSessionSnapshot({ openState: 'open', hasMore: false, historyLoadStatus: 'idle' })
  await face.loadOlder('session-a')
  harness.setSessionSnapshot({ openState: 'cold', hasMore: true, historyLoadStatus: 'idle' })
  await face.loadOlder('session-a')
  assert.deepEqual(harness.loadOlderCalls, [])

  harness.setSessionSnapshot({ openState: 'open', hasMore: true, historyLoadStatus: 'error' })
  await face.loadOlder('session-a')
  assert.deepEqual(harness.loadOlderCalls, ['session-a'])
})

test('the shortcut opens the mounted host whose conversation owns the target', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  const { host } = headerSlot(harness).options.inject('session-a')
  host.mount()

  const conversation = {
    getAttribute: name => name === 'data-conversation-session' ? 'session-a' : null,
  }
  const consumed = shortcutInput(harness, eventTarget({ conversation }))
  assert.equal(consumed, true)
  assert.deepEqual(host.getSnapshot(), { open: true, focusRequest: 1 })

  // A second press while open only refocuses the panel.
  const panel = {
    getAttribute: name => name === 'data-dsh-session-find' ? 'session-a' : null,
  }
  assert.equal(shortcutInput(harness, eventTarget({ panel })), true)
  assert.deepEqual(host.getSnapshot(), { open: true, focusRequest: 2 })

  // Text entry guards and code previews keep their own keyboard handling.
  assert.equal(shortcutInput(harness, eventTarget({ conversation }), { gesture: { shift: true } }), false)
  assert.equal(shortcutInput(harness, eventTarget({ codePreview: true })), false)
  assert.equal(shortcutInput(harness, eventTarget({ conversation }), { modal: 'dialog' }), false)
  assert.equal(host.getSnapshot().focusRequest, 2)

  host.close()
  assert.deepEqual(host.getSnapshot(), { open: false, focusRequest: 2 })
  host.unmount()
  assert.equal(shortcutInput(harness, eventTarget({ conversation })), false)
})

test('the shortcut follows the platform primary modifier and mounted order', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  const visibleTrigger = { isConnected: true, getClientRects: () => [{}] }
  const first = headerSlot(harness).options.inject('session-a').host
  const second = headerSlot(harness).options.inject('session-b').host
  first.mount(visibleTrigger)
  second.mount(visibleTrigger)

  // With focus outside a conversation, the most recently mounted header wins.
  assert.equal(shortcutInput(harness, eventTarget({})), true)
  assert.equal(second.getSnapshot().open, true)
  assert.equal(first.getSnapshot().open, false)

  harness.setPlatform('macos')
  assert.equal(shortcutInput(harness, eventTarget({}), { gesture: { control: true, meta: false } }), false)
  assert.equal(shortcutInput(harness, eventTarget({}), { gesture: { control: false, meta: true } }), true)
  assert.equal(second.getSnapshot().focusRequest, 2)

  first.unmount()
  second.unmount()
  assert.equal(shortcutInput(harness, eventTarget({})), false)
})

test('the fallback shortcut ignores a mounted host whose header is not visible', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  const host = headerSlot(harness).options.inject('session-a').host

  host.mount({ isConnected: true, getClientRects: () => [] })
  assert.equal(shortcutInput(harness, eventTarget({})), false)
  assert.equal(host.getSnapshot().open, false)

  // A target inside the conversation still resolves the host it belongs to.
  const conversation = {
    getAttribute: name => name === 'data-conversation-session' ? 'session-a' : null,
  }
  assert.equal(shortcutInput(harness, eventTarget({ conversation })), true)
  assert.deepEqual(host.getSnapshot(), { open: true, focusRequest: 1 })
})

test('a browser tab keeps native Find outside conversations and owns the chord inside them', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  harness.setRuntime('web')
  const visibleTrigger = { isConnected: true, getClientRects: () => [{}] }
  const host = headerSlot(harness).options.inject('session-w').host
  host.mount(visibleTrigger)

  // Outside a conversation, the browser handles Ctrl/Cmd+F itself.
  assert.equal(shortcutInput(harness, eventTarget({})), false)
  assert.equal(host.getSnapshot().open, false)

  // The plugin's own header trigger still opens its find bar.
  const trigger = {
    getAttribute: name => name === 'data-dsh-session-find-session' ? 'session-w' : null,
  }
  assert.equal(shortcutInput(harness, eventTarget({ trigger })), true)
  assert.deepEqual(host.getSnapshot(), { open: true, focusRequest: 1 })
  host.close()

  // Inside the conversation, the plugin consumes the chord.
  const conversation = {
    getAttribute: name => name === 'data-conversation-session' ? 'session-w' : null,
  }
  assert.equal(shortcutInput(harness, eventTarget({ conversation })), true)
  assert.equal(host.getSnapshot().open, true)
})

test('a focused header trigger resolves its own Session instead of the newest header', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  const visibleTrigger = { isConnected: true, getClientRects: () => [{}] }
  const older = headerSlot(harness).options.inject('session-older').host
  const newer = headerSlot(harness).options.inject('session-newer').host
  older.mount(visibleTrigger)
  newer.mount(visibleTrigger)

  const trigger = {
    getAttribute: name => name === 'data-dsh-session-find-session' ? 'session-older' : null,
  }
  assert.equal(shortcutInput(harness, eventTarget({ trigger })), true)
  assert.equal(older.getSnapshot().open, true)
  assert.equal(newer.getSnapshot().open, false)
})
