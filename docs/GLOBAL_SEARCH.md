# Global conversation search

v0.3 adds a dedicated, Host-backed search view over every visible conversation. The current-conversation find bar stays browser-only; global search uses DSH's own session-query index and keeps full message bodies on demand.

## Architecture

```
Global view (Client)
  -> POST /session-find/search (same-origin, authenticated exact route)
      -> owner check
      -> Host search service
          -> sessionQuery.listSessions / searchSessions / searchEvents
          -> workspaceRegistry.list / archivedSessionIds
          -> sessionQuery.readTitleSnapshots
  <- bounded groups, snippets, event metadata, cursor

Result click
  -> POST /session-find/search { action: "resolve" }
      -> sessionQuery.readEvent
  <- event type, seq, turn/step, call ID
  -> uiWorkspace.openSession
  -> target Session's jump helper
      -> Session.loadThrough(seq)
      -> map the event to a Chat node
      -> reveal the existing Chat row, highlight when an exact local occurrence exists
```

### Host entry

`index.js` registers one exact WebServer route. It uses `auth: 'required'`, so DSH authenticates the browser session before the handler runs. The handler additionally admits only the `owner` principal. On this DSH release `PrincipalMap` contains only `owner`; if another principal kind is introduced, it receives the public `permission-denied` state instead of session data.

The route is registered only while the WebServer service exists. Session Query and the Workspace Registry are resolved per request, so a composition without either returns `503 search-unavailable` rather than breaking the browser bundle or the current-conversation find bar.

The handler accepts only `POST application/json`, caps the body at 128 KiB, and rejects unknown actions. It never logs or returns raw provider errors; provider failures map to a small public error taxonomy.

### Search service

`src/host/search.js` is plain ESM with no DSH runtime imports. It receives the two services through getters and is covered by in-memory tests.

A search page:

1. Lists logical Sessions with `sessionQuery.listSessions(signal)`. Only live or persisted records with a working directory and without `subagent` or `side` origin are visible; this mirrors the visible Session rows of DSH's own session search.
2. Resolves Workspace membership and the registry-global archive set. The result is `allowed`, the intersection of visible Sessions with the selected Workspace, the optional include set, and the optional archive policy, minus excluded Sessions.
3. Uses `sessionQuery.searchSessions` with the query, selected event filters, and a provider page limit of 8. Workspace and include filters are sent to the provider as an explicit Session-id filter; visibility, archive, and explicit exclusion are checked against the ranked pages so the provider stays bounded.
4. For each surviving Session, calls `searchEvents` with the same query and filters, limit 8, to obtain the matching event rows and the first per-Session cursor. If that call fails because a Session vanished or is corrupt, that candidate is skipped. A result group therefore never contains a Session that cannot be opened.
5. Reads titles for the returned Sessions in one `readTitleSnapshots` batch. A title failure is non-fatal; the Client falls back to the live Session-list title or the working directory.
6. Returns at most 8 Session groups, each with up to 8 matches, their snippets, roles/channels, title, directory, Workspace label, archive flag, loaded match count, and `hasMoreMatches`.

The provider returns a Session page and an opaque continuation cursor. The Host passes that cursor through unchanged and never stores it. A provider `SESSION_QUERY_STALE_CURSOR` becomes `cursor-expired`; the Client treats it as a request to start a fresh search. While filtered candidates are skipped, one request consumes at most three provider Session pages, so a page of excluded or vanished Sessions cannot trigger unbounded index work; if more remains, the Host returns the provider cursor and the view offers Load more.

### Search semantics

- **Scopes**: `text` selects `user/message` and `assistant/message`; `tool` selects `tool/call` and `tool/result`. Event metadata is further limited to the `current` and `log-only` surfaces. That admits current messages and tool results plus tool-call process events, while excluding replaced (`shadowed`) history.
- **Index coverage**: these are exactly the first-party event types that `session-query` gives searchable semantic text. Reasoning blocks and visible/hidden context are not in the global index and remain available in the current-conversation find bar.
- **Matching and recall**: the Host hands the query to DSH's ranked full-text backend as data. The shipped SQLite FTS5 backend trims and whitespace-normalizes it into a literal phrase, so FTS syntax such as quotes, `OR`, `NEAR`, and `*` is inert. Its `unicode61` tokenizer is case-insensitive and matches tokens and phrases, not arbitrary substrings inside a larger token. The Host preserves the provider's Session ranking and event order; it does not re-rank. Substring recall and the case-sensitive, whole-word, and regular-expression modes remain current-conversation features.
- **Workspace filter**: membership is read from `Workspace.sessionIds`, not inferred from text matching, so Sessions with a matching directory but no Workspace account are not silently assigned to it.
- **Archive**: hidden by default. `includeArchived` admits them and marks their groups. Archived results are readable and grouped but cannot be opened from this view.
- **Unavailable Sessions**: deleted or corrupt candidates are skipped while paging; opening a result that disappears later resolves to `session-unavailable` or `match-unavailable` and leaves the view usable.
- **Match counts**: `matchCount` is the number of matching events returned for that Session in the current page, at most 8. `hasMoreMatches` tells the UI to show `8+` and the note that the count is a first-page count. The API intentionally does not return every match in a very active Session.
- **Pagination**: a cursor advances the Session-group page. Session ordering is the provider's ranking; event ordering within a group is the provider's event order. The Client appends groups without repeating Session ids.

### Target resolution

`action: "resolve"` accepts a Session id and event seq, rechecks visibility and archive state, reads one event with `sessionQuery.readEvent`, and returns only navigation metadata:

- `assistant/message`: `turn`, `step`;
- `tool/call`: `turn`, `step`, `callId`;
- `tool/result`: `turn`, `step`, and the result message's call id;
- `user/message`: `sourceKind` when present.

Message bodies stay in the Host log. The Client receives the same bounded snippet it already displayed in the result row.

## Client

### View and state

The dedicated view is a keyed entry in the root `main` slot and a matching entry in `sidebar.panellist`. It is reachable from the sidebar and a user-rebindable command (`sessionFind.searchAll`). Defaults are primary+Alt+E on Desktop and primary+Shift+E in the Windows/macOS Web Client; Linux Web leaves it unbound by default because DSH restricts Web defaults there. The command is registered through DSH's shortcut service, so it appears in the shortcut reference and can be rebound there.

`src/client/global-search-store.js` is the view's external store. It survives the main slot unmounting, so opening a result and returning preserves the query, filters, and loaded groups. It also remembers the view's scroll offset and last-opened result key; returning restores both unless a shortcut focus request asks for the search field. Query changes:

- clear the previous page immediately and start a 300 ms debounced request;
- cancel a previous request with an `AbortController` and ignore late completions by generation token;
- show loading, error, cancelled, empty, or ready states;
- let `Cancel` stop either the debounce window or an in-flight request.

Scope and filter changes start immediately without debounce. Continuation pages append without clearing existing groups. A continuation failure keeps the loaded groups and offers Retry/Dismiss; an expired or repeated cursor becomes a fresh-search error.

`src/client/global-sessions.js` projects the standard `useSessions` and `useWorkspaces` Slot props into the Session picker. Only searchable rows (a working directory, not blank, not subagent/side) are shown. Changing Workspace or archived visibility prunes selected Session ids that are no longer eligible.

### Rendering and accessibility

`src/client/global-panel.js` renders one centered view:

- query field, **Search** submission, clear-input button, and **Messages** / **Tools** scope toggles;
- Workspace select, **Include archived** checkbox, a session-filter popover with Include/Exclude controls (multiple includes form an allowlist), and removable active-filter chips;
- grouped result cards showing Session title, Workspace/directory, loaded match count, archived and capped-count notes;
- one button per result row with a User/Assistant/Tool-call/Tool-result badge and its snippet;
- explicit initial, loading, cancelled, partial-empty, final-empty, invalid-request, permission-denied, unavailable, cursor-expired, and generic-error states;
- progress text, a spinner, and a Cancel control during loading; a bounded Load more footer during continuation.

The view uses ARIA labels, `aria-pressed` scope controls, `aria-expanded`/`aria-controls` for the Session picker, live status regions, alert regions for failures, `aria-busy` on the result container and opening row, and a focus-visible ring. Live regions contain text only; their action buttons are siblings. Controls that disappear after an action move focus to the persistent query field only if focus would otherwise drop to the document. Result rows stay focusable through `aria-disabled` while opening or archived, so the archived note remains reachable through `aria-describedby`. Opening the picker focuses its search field; Escape closes it and returns focus to the Sessions button. When the sidebar entry opens a fresh view, the query field receives focus; the configured shortcut requests, scrolls to, and selects the field even when the view is already active.

### Opening a result

`src/client/global-search-api.js` posts `resolve` to the same route. `src/client/index.js` queues the resolved target in `jump-store`, then calls `uiWorkspace.openSession(sessionId)`. The resolve request has a 15-second deadline and is aborted when the view unmounts or a newer search starts; a late result is ignored and never opens a Session. The target Session's header helper receives the queued request:

1. waits for the Session to be open and any in-flight history load to settle;
2. calls `Session.loadThrough(seq)`, DSH's existing turn-jump loader, to make the target event's history window available;
3. waits for the Chat snapshot and resolves the target to a Chat node in `src/client/global-target.js`:
   - `user/message` by durable seq;
   - `assistant/message` by turn/step;
   - tool call/result by durable call id, including nested call paths.
4. locates the target's public Chat row markers, opens the native folds needed to show it, uses the find bar's highlight helpers when an exact literal occurrence exists, scrolls it into the usable band, and applies the same short scroll hold as an in-session jump;
5. clears the pending request. Landing has an overall 10-second deadline, and the request is also completed if the target header unmounts before landing, so a stale result cannot replay later. A successful landing produces a polite, visually hidden screen-reader confirmation. If the target cannot be mapped or revealed in time, it opens the regular find bar with the query and a visible unavailable notice instead of leaving the user with a silent no-op.

The jump does not create a new Session view, inject Chat markup, or rewrite a Session log. It works through Chat's existing row and disclosure markers. If another conversation view such as Trajectory is active, the jump cannot reveal Chat rows; the fallback explains that Chat is required.

## Privacy and security

- The search path is a same-origin DSH WebServer route protected by DSH authentication and the owner-only check. The browser does not send cookies to a third party.
- No external network requests are added. The Host reads the local DSH session-query index and Workspace Registry.
- The Host route receives the query, selected scopes, filters, opaque cursor, and target Session/seq. It returns bounded metadata and snippets, not full message bodies.
- Opening a result loads older history through DSH's existing Session transport. That transport's normal retention and access rules still apply.
- Query text and results live only in browser memory. The plugin adds no `localStorage`/IndexedDB writes, no session events, no model requests, and no analytics. The shortcut preference store belongs to DSH, not this plugin.
- The Host handler does not log query text or returned snippets. Provider errors are collapsed to public codes and messages.

## Limitations

- Global search covers the session-query index: user/assistant message content and tool calls/results. Reasoning and context are current-conversation scopes only. Matching is DSH's ranked, case-insensitive full-text token/phrase search, not arbitrary substring recall; case-sensitive, whole-word, and regular-expression modes remain current-conversation options.
- The global service is owner-only. A non-owner principal gets the view's permission-denied state rather than per-Session data.
- Archived result groups are visible only when **Include archived** is enabled and are not openable from this view. Unarchive a Session in the sidebar first if you need to open it.
- Match counts are capped to the first page per Session and show `+`/a note when more events exist. The view does not fetch every matching event for a Session in one page.
- The Host endpoint is not a public model tool or a general client API. It is an internal same-origin transport for this view; its path and JSON shape can change with a plugin release.
- Global search requires Session Query and the Workspace Registry. If a deployment does not mount them, the view reports `search-unavailable`; current-conversation find remains independent.
- The browser UI's light/dark and English/Chinese appearance still needs live manual verification in a running Client.

## Tests

- `test/host-search.test.mjs`: visibility/archive/Workspace/include/exclude filtering, ranking order, cursor paging, bounded per-Session matches, title failure, vanished Sessions, cancellation, provider errors, and resolve metadata.
- `test/host-route.test.mjs`: route registration, authenticated owner gate, JSON/method/size validation, public error mapping, and target response shape.
- `test/global-target.test.mjs`: mapping user, context, turn-trigger, assistant, and nested Tool hits to Chat nodes and synthesizing a row target when only the message is local.
- `test/global-search-store.test.mjs`: query debounce/cancel, scope and filter changes, pruning, continuation, stale/repeated cursors, retry/dismiss, and scroll/focus memory.
- `test/global-search-api.test.mjs`: request encoding, same-origin JSON, response validation, target mismatch, and stable error codes.
- `test/global-sessions.test.mjs` and `test/jump-store.test.mjs`: picker projection/pruning inputs and pending-request replacement.
- `test/plugin.test.mjs`: main/sidebar registration, the new command, focus request, cancelled-open guard, and existing find-bar routing.
