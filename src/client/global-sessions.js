/**
 * Pure projection of Session-list and Workspace state into the search view's
 * Session picker and searchable-Session ids.
 */

/**
 * Whether a Session summary belongs on the global-search Session surface.
 * Mirrors the Host's visible-row policy: a working directory, no subagent or
 * side-chat row, and not an empty draft.
 * @param summary - Client Session summary.
 * @returns whether the Session is searchable.
 */
function isSearchableSummary(summary) {
  if (summary === null || summary === undefined || typeof summary !== 'object') return false
  if (summary.blank === true) return false
  if (summary.origin === 'subagent' || summary.origin === 'side') return false
  return summary.cwd !== undefined && summary.cwd !== null
}

/**
 * Collect the eligible Sessions for the current workspace/archive filters.
 * @param sessionState - Client Session list snapshot.
 * @param workspaceState - Client Workspace snapshot.
 * @param filters - selected workspace id and archived visibility.
 * @returns ordered rows, eligible ids, and workspace items.
 */
export function collectSearchableSessions(sessionState, workspaceState, filters) {
  const ids = Array.isArray(sessionState?.ids) ? sessionState.ids : []
  const byId = sessionState?.byId ?? {}
  const workspaceItems = Array.isArray(workspaceState?.items) ? workspaceState.items : []
  const archivedIds = new Set(
    Array.isArray(workspaceState?.archivedSessionIds)
      ? workspaceState.archivedSessionIds.map(String)
      : [],
  )
  const workspaceBySession = new Map()
  for (const workspace of workspaceItems) {
    for (const sessionId of workspace.sessionIds ?? []) {
      const id = String(sessionId)
      if (!workspaceBySession.has(id)) workspaceBySession.set(id, workspace)
    }
  }
  const selectedWorkspace = filters?.workspaceId === null || filters?.workspaceId === undefined
    ? null
    : workspaceItems.find(workspace => String(workspace.workspaceId) === filters.workspaceId) ?? null
  const selectedWorkspaceIds = new Set(
    selectedWorkspace === null ? [] : (selectedWorkspace.sessionIds ?? []).map(String),
  )

  const rows = []
  for (const rawId of ids) {
    const id = String(rawId)
    const summary = byId[id]
    if (!isSearchableSummary(summary)) continue
    const archived = archivedIds.has(id)
    if (filters?.includeArchived !== true && archived) continue
    if (filters?.workspaceId !== null && filters?.workspaceId !== undefined) {
      if (selectedWorkspace === null || !selectedWorkspaceIds.has(id)) continue
    }
    rows.push({
      id,
      summary,
      archived,
      title: typeof summary.title === 'string' ? summary.title.trim() : '',
      workspace: workspaceBySession.get(id) ?? null,
    })
  }
  rows.sort((left, right) => {
    const leftTime = typeof left.summary.updatedAt === 'number' ? left.summary.updatedAt : 0
    const rightTime = typeof right.summary.updatedAt === 'number' ? right.summary.updatedAt : 0
    return rightTime - leftTime
  })
  return {
    rows,
    ids: rows.map(row => row.id),
    byId: new Map(rows.map(row => [row.id, row])),
    workspaceItems,
  }
}

/**
 * Filter picker rows by a case-insensitive title/path/workspace query.
 * @param rows - eligible rows.
 * @param term - picker search text.
 * @returns matching rows.
 */
export function filterSessionRows(rows, term) {
  const needle = typeof term === 'string' ? term.trim().toLowerCase() : ''
  if (needle.length === 0) return rows
  return rows.filter((row) => {
    const haystack = [
      row.title,
      row.workspace?.title ?? '',
      row.workspace?.path ?? '',
      row.summary.cwd ?? '',
      row.id,
    ].join('\n').toLowerCase()
    return haystack.includes(needle)
  })
}
