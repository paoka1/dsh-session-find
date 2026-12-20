import assert from 'node:assert/strict'
import test from 'node:test'
import { collectSearchableSessions, filterSessionRows } from '../src/client/global-sessions.js'

function summary(id, options = {}) {
  return {
    sessionId: id,
    title: options.title ?? '',
    cwd: options.cwd,
    origin: options.origin,
    blank: options.blank ?? false,
    updatedAt: options.updatedAt ?? 0,
  }
}

function fixture() {
  const sessionState = {
    ids: ['s-a', 's-b', 's-c', 's-d', 's-e', 's-f', 's-g'],
    byId: {
      's-a': summary('s-a', { title: 'Alpha', cwd: '/w/a', updatedAt: 100 }),
      's-b': summary('s-b', { title: '', cwd: '/w/b', updatedAt: 200 }),
      's-c': summary('s-c', { title: 'Subagent', cwd: '/w/c', origin: 'subagent', updatedAt: 300 }),
      's-d': summary('s-d', { title: 'Side', cwd: '/w/d', origin: 'side', updatedAt: 400 }),
      's-e': summary('s-e', { title: 'No cwd', updatedAt: 500 }),
      's-f': summary('s-f', { title: 'Blank', cwd: '/w/f', blank: true, updatedAt: 600 }),
      's-g': summary('s-g', { title: 'Gamma', cwd: '/w/g', updatedAt: 50 }),
    },
    phase: 'ready',
  }
  const workspaceState = {
    items: [
      { workspaceId: 'w1', title: 'Work A', path: '/w/a', sessionIds: ['s-a', 's-c'] },
      { workspaceId: 'w2', title: 'Work B', path: '/w/b', sessionIds: ['s-b', 's-g', 's-d'] },
    ],
    archivedSessionIds: ['s-g'],
    phase: 'ready',
  }
  return { sessionState, workspaceState }
}

test('eligible Sessions follow visibility, archive, and workspace filters', () => {
  const { sessionState, workspaceState } = fixture()
  const all = collectSearchableSessions(sessionState, workspaceState, {
    workspaceId: null,
    includeArchived: false,
  })
  assert.deepEqual(all.rows.map(row => row.id), ['s-b', 's-a'])
  assert.equal(all.rows[0].workspace.workspaceId, 'w2')
  assert.equal(all.rows[0].title, '')
  assert.deepEqual(all.ids, ['s-b', 's-a'])

  const withArchived = collectSearchableSessions(sessionState, workspaceState, {
    workspaceId: null,
    includeArchived: true,
  })
  assert.deepEqual(withArchived.rows.map(row => row.id), ['s-b', 's-a', 's-g'])
  assert.equal(withArchived.rows[2].archived, true)

  const workB = collectSearchableSessions(sessionState, workspaceState, {
    workspaceId: 'w2',
    includeArchived: true,
  })
  assert.deepEqual(workB.rows.map(row => row.id), ['s-b', 's-g'])

  const workBDefault = collectSearchableSessions(sessionState, workspaceState, {
    workspaceId: 'w2',
    includeArchived: false,
  })
  assert.deepEqual(workBDefault.rows.map(row => row.id), ['s-b'])

  const missingWorkspace = collectSearchableSessions(sessionState, workspaceState, {
    workspaceId: 'missing',
    includeArchived: true,
  })
  assert.deepEqual(missingWorkspace.rows, [])
  assert.equal(missingWorkspace.workspaceItems.length, 2)
})

test('picker search matches title, workspace, path, cwd, and Session id case-insensitively', () => {
  const { sessionState, workspaceState } = fixture()
  const { rows } = collectSearchableSessions(sessionState, workspaceState, {
    workspaceId: null,
    includeArchived: false,
  })
  assert.equal(filterSessionRows(rows, '').length, 2)
  assert.deepEqual(filterSessionRows(rows, 'ALPHA').map(row => row.id), ['s-a'])
  assert.deepEqual(filterSessionRows(rows, 'work b').map(row => row.id), ['s-b'])
  assert.deepEqual(filterSessionRows(rows, '/w/b').map(row => row.id), ['s-b'])
  assert.deepEqual(filterSessionRows(rows, 's-a').map(row => row.id), ['s-a'])
  assert.deepEqual(filterSessionRows(rows, 'nothing-here'), [])
})
