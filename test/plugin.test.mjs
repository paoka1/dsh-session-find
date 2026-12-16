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
        return () => {}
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

test('the generated client registers its header slot, locale namespace, and fixed shortcut', async () => {
  const plugin = await loadPlugin()
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'sessions'])
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)

  assert.equal(harness.shortcutsInstalled, true)
  assert.equal(harness.slots.length, 1)
  const [slot] = harness.slots
  assert.equal(slot.options.name, 'conversation.session.header.utilities')
  assert.equal(slot.options.id, 'session-find')
  assert.equal(slot.options.locale, 'sessionFind')
  assert.equal(typeof slot.options.inject, 'function')
  assert.equal(harness.fixed.length, 1)
  assert.equal(harness.fixed[0].id, 'sessionFind.find')
  assert.equal(harness.fixed[0].group, 'application')
  assert.deepEqual(harness.fixed[0].bindings, [{ code: 'KeyF', modifiers: ['primary'] }])

  const first = slot.options.inject('session-a')
  const second = slot.options.inject('session-a')
  assert.equal(first.host, second.host)
  assert.equal(first.host.sessionId, 'session-a')
})

test('the header face can request older history for its own session', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  const face = harness.slots[0].options.inject('session-a')
  assert.equal(typeof face.loadOlder, 'function')
  await face.loadOlder('session-a')
  assert.deepEqual(harness.loadOlderCalls, ['session-a'])
})

test('the history loader skips a non-idle or exhausted Session but retries an error', async () => {
  const plugin = await loadPlugin()
  const harness = createPluginHarness()
  plugin.apply(harness.ctx)
  const face = harness.slots[0].options.inject('session-a')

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
  const { host } = harness.slots[0].options.inject('session-a')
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
  const first = harness.slots[0].options.inject('session-a').host
  const second = harness.slots[0].options.inject('session-b').host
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
  const host = harness.slots[0].options.inject('session-a').host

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
  const host = harness.slots[0].options.inject('session-w').host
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
  const older = harness.slots[0].options.inject('session-older').host
  const newer = harness.slots[0].options.inject('session-newer').host
  older.mount(visibleTrigger)
  newer.mount(visibleTrigger)

  const trigger = {
    getAttribute: name => name === 'data-dsh-session-find-session' ? 'session-older' : null,
  }
  assert.equal(shortcutInput(harness, eventTarget({ trigger })), true)
  assert.equal(older.getSnapshot().open, true)
  assert.equal(newer.getSnapshot().open, false)
})
