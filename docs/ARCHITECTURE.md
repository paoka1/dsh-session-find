# Architecture

## Goals

`dsh-session-find` combines a reliable, low-risk current-session find bar with Host-backed global search. The architecture keeps the concerns separate so each half can evolve without rewriting Chat or duplicating DSH's storage:

1. **What is searchable** — `extractSearchDocuments` turns product data into plain text documents.
2. **How matching works** — `findMatches` and `findOccurrence` implement the query rules and result shape.
3. **How current-conversation results are shown and reached** — the Client plugin owns keyboard routing, React UI, and Chat navigation.
4. **How cross-conversation search is indexed and authorized** — the Host route delegates to DSH's Session Query and Workspace Registry, returning bounded metadata and snippets.
5. **How a global result reaches its Chat node** — the Client resolves durable event identity to a Chat key, loads the needed history, and reuses the same reveal and scroll helpers as current-conversation find.

Current-conversation matching still runs in the browser and asks DSH's existing Sessions service for older history pages only when a query needs them. Global matching runs over DSH's persisted/live session-query corpus on the Host through its ranked full-text backend; recall is token/phrase-based rather than arbitrary substring matching. The browser receives only bounded result groups. The complete Host contract, limits, and privacy model are in [GLOBAL_SEARCH.md](GLOBAL_SEARCH.md).

## Package layout

| File | Responsibility |
| --- | --- |
| `index.js` | Host plugin entry; registers one authenticated exact search route and resolves Session Query/Workspace Registry per request. |
| `cordis.patch.yml` | Inserts the `session-find` Host row into the profile composition. |
| `client.js` | Generated `window.__ModuleLoader__.load` artifact. Do not edit. |
| `src/host/search.js` | Plain-ESM search service over session-query facilities: visibility/workspace/archive filters, grouped paging, bounded matches, titles, and target metadata. |
| `src/host/route.js` | Same-origin POST handler: owner check, method/content-type/size validation, cancellation, and public errors. |
| `src/core/route.js` | Shared route path. |
| `src/client/index.js` | Registers locale dictionaries, the header utility, global main/sidebar entries, the current-find fixed action, the rebindable global command, and both history loaders. |
| `src/client/find-widget.js` | React trigger and portaled find panel; channel scope, history controls, and jump orchestration. |
| `src/client/global-panel.js` | Dedicated global view: query, scopes, workspace/archive/session filters, grouped results, paging, and status states. |
| `src/client/global-search-store.js` | External query/store state with debounce, cancellation, paging, filters, focus requests, and in-memory retention. |
| `src/client/global-search-api.js` | Same-origin search/resolve requests and defensive response normalization. |
| `src/client/global-target.js` | Maps Host event metadata to Chat node keys and local highlight occurrences. |
| `src/client/global-sessions.js` | Pure projection of Session/Workspace snapshots for the eligible Session picker. |
| `src/client/jump-store.js` | One pending result target bridge from the global view to the target Session helper. |
| `src/client/global-icons.js`, `src/client/global-styles.js` | Token-only sidebar/main-view presentation. |
| `src/client/host-store.js` | Per-Session open/focus state shared by the header entry and shortcut. |
| `src/client/highlight.js` | CSS Custom Highlight rendering over visible Chat text. |
| `src/client/reveal.js` | Chat row selection and native disclosure/fold expansion for navigation. |
| `src/client/scroll.js` | Range-aware scroll centering that avoids conversation chrome. |
| `src/client/selection.js` | Stable active-result resolution when the match list changes. |
| `src/client/styles.js` | Token-only, `dsf-`-prefixed styles. |
| `src/client/locales.js` | Runtime English and Simplified Chinese copy. |
| `src/core/channels.js` | Searchable channel ids and the default message-text selection for current-conversation find. |
| `src/core/search.js` | Pure matcher, snippet builder, and occurrence lookup. |
| `src/core/documents.js` | Pure Chat snapshot to channel-aware searchable document extraction. |
| `docs/GLOBAL_SEARCH.md` | v0.3 design, Host contract, privacy, and global-search limits. |

`scripts/build-client.mjs` inlines the restricted ESM source subset into one browser bundle. The supported subset is intentionally small: React and relative imports, named exports, and no default exports or circular imports. Unsupported syntax fails the build instead of being emitted ambiguously. The generated artifact is checked in and verified by `npm run check`.

## Client runtime path

### Registration

`src/client/index.js` registers:

- the `sessionFind` locale namespace with `en` and `zh`;
- one `session-find` entry in `conversation.session.header.utilities` with `order: 0`;
- one fixed shortcut action, `sessionFind.find`, bound to the primary modifier plus `KeyF`.
- a keyed `main` panel, `session-find-global`, with a matching `sidebar.panellist` icon entry at order 5;
- one rebindable shortcut command, `sessionFind.searchAll`, returned by DSH's shortcut service and shown in its reference.

The Host entry registers one exact `/session-find/search` route through `ctx.webServer.register` with `auth: 'required'`. It uses `ctx.inject(['webServer'], ...)` so the Host plugin can remain active without a WebServer; Session Query and the Workspace Registry are read at request time. The route and the Host search service are described in [GLOBAL_SEARCH.md](GLOBAL_SEARCH.md).

The Client plugin declares the standard `sessions`, `layout`, and `uiWorkspace` services plus `slots` and `locale`. The header utility is Session-scoped. Its slot `inject` face creates one `host-store` per Session and gives the component a stable store handle, an older-history loader, a `loadThrough` loader, and the pending-jump store. The current-find loader uses Chat's rendered Load earlier control when Chat is mounted; the Client plugin also declares the standard `sessions` service so the same loader can call `ctx.sessions.binding(sessionId).session.loadOlder()` when no Chat control is on screen. The global jump uses `session.loadThrough(seq)` to page the same Session history window to the target event. Both use existing Session transport rather than adding a new Host history-manipulation API.

The global main panel's slot `inject` face supplies the external search store and an `openResult` function that posts the target Session/seq to the Host route, queues the resolved target in `jump-store`, and calls `uiWorkspace.openSession(sessionId)`. The sidebar entry uses the same panel id, so DSH's layout controller can select it and the panel list can label it through the plugin locale.

### Opening and focus

The header button toggles its store. The fixed shortcut observer inspects the input target:

- inside this plugin's own panel: refocus the input without reopening;
- inside an element carrying `data-conversation-session` (the message and composer content): open the store for that Session if its header utility is mounted;
- on the plugin's own header trigger, resolve that trigger's Session from its data attribute; elsewhere on Desktop, open the most recently mounted header utility whose trigger is still connected and rendered; hidden headers never receive the chord;
- elsewhere in a browser tab: leave the chord to the browser's native Find, so the plugin does not replace page search outside conversations;
- inside `.xterm` or a `[data-code-preview]` element: leave the event alone;
- with a modal open, during composition, or with extra modifiers: leave the event alone.

The handled chord is consumed so the browser's native find bar does not open. The fixed row is deliberately not an editable command: an editable primary+F binding would conflict with DSH's contextual Find in file action, while the fixed observer can coexist with it because the code preview consumes the event first. Runtime detection comes from the DSH shortcut service; a Desktop window keeps the app-wide fallback, while a browser tab treats Ctrl/Cmd+F contextually.

The widget polls its trigger's geometry while open. If the trigger leaves the rendered document (for example after a Session switch that retains the old tree), the panel closes instead of floating at a stale position.

### Reading and searching

The header utility's standard Slot props include `useChat` and `useSession`. The component:

1. selects the current Chat target snapshot with `useChat(snapshot => (open || pendingJump !== null) ? snapshot : null)`, so Chat's streaming publications do not re-render the header for a closed panel, while a pending global-result target still activates and observes Chat;
2. holds a channel selection (message text by default) and derives documents with `extractSearchDocuments(chat, channels)`. Extraction covers visible `user`/`steering` and assistant prose, plus selected assistant reasoning, tool-tree calls (names, raw arguments, result text, errors), and visible context, turn-trigger, and system-prompt nodes. Rows whose Chat node has `visibility: 'hidden'` are skipped; rows hidden only by presentation folds remain searchable and are revealed on navigation;
3. derives matches with `findMatches(documents, query)`;
4. observes `hasMore`, `firstSeq`, `historyLoadStatus`, and the Session's cold/loading state from `useSession`.

The search runs synchronously against the loaded window. When the panel is open, the query is valid and has been stable for 250 ms outside IME composition, the Session is open, `hasMore` is true, and the current query has not been stopped, an effect requests one older page at a time. The readiness timer is keyed to the exact query text, so intermediate or invalid queries never start history paging. Like Chat, `hasMore` means `SessionSnapshot.hasMore && !inheritedHistoryFolded`; inherited history that Chat withholds is not treated as missing searchable history. Loading only starts while `historyLoadStatus` is `idle`, and `firstSeq` plus the Chat documents are dependencies so a consumed page immediately allows the next request.

The request path respects Chat's shared history window. When the Chat view's own Load earlier control is rendered for this Session, the plugin activates that control: Chat then prepares, consumes, and anchors the page through its normal viewport protocol. This is the normal Chat path; it also means Chat's normal manual-load reading side effects apply, including pausing auto-follow while the page loads. The Client plugin's `sessions` service and direct `loadOlder()` call are the fallback when no Chat control is mounted, such as in another conversation view, so no Chat viewport is displaced. A fallback page that is already in flight when the user switches back to Chat can publish before Chat runs its own anchor preparation; that switch is a narrow border case.

The footer reports progress, gives a Stop action while auto-loading is active, gives Continue after the current query is stopped, reports a history error with Retry, and reports folded inherited history. Stop sets `historyStoppedQuery` and prevents future page requests for that query; the page already in flight is allowed to complete because DSH exposes no cancellation for it. Continue clears the opt-out, as does changing the query. Retry clears the opt-out and requests a page again. Retry and Continue are shown only while the query is non-empty and valid. Loading also stops when the query is cleared, the panel closes, or history is exhausted. Because older pages prepend matches, the active match is tracked by its stable match id rather than by index; `resolveActiveIndex` maps that id to the new index so the current selection follows the message the user was on. If matches first appear only after a page arrives, the pending first-match jump runs once; later prepends do not re-navigate.

There is no debounce for match calculation; only the automatic first-match navigation is delayed by 150 ms to avoid scrolling on every keystroke. IME composition suppresses that automatic jump until `compositionend`.

The result list is collapsed by default. The counter is a dropdown button; pressing it opens every match in a results region capped at `min(42vh, 420px)`, with `overflow-y: auto` and overscroll containment. The whole find panel is separately capped at 72% of the viewport height. Each result row shows a channel badge, a source label when it adds information (user, assistant, tool name, context producer, or system), and the snippet. Opening the dropdown, moving the current match, or seeing the preserved active index move to a new numeric position scrolls the active row into view, and the dropdown closes when the query is cleared or the panel closes.

Three toggle buttons sit to the right of the input: `Aa` toggles case sensitivity, `ab` toggles whole-word matching, and `.*` toggles regular-expression mode. They combine freely, update results immediately, and reset navigation to the first match. A Scope button sits between those toggles and the counter and opens the channel checkboxes. Opening the scope section closes the results dropdown, and opening the results closes the scope section. Channels apply immediately; if the current match's channel remains selected its stable id is kept, otherwise navigation returns to the first available match. With no channel selected, the panel counter, footer, inline notice, and results region ask for at least one scope. Channel and match-option choices are component state in the mounted Session header, so they survive closing and reopening the find bar but are not written to disk.

### Appearance

The panel uses `--dsw-alias-bg-layer-1` as its surface: white in DSH's light palette and the raised dark surface under the dark palette. Hover and pressed rows use `--dsw-alias-interactive-bg-hover` so they remain visible on either surface. Focus rings use `--dsw-focus-ring-color`; current-result, snippet, channel-badge, and scope accents use `--dsw-alias-state-business-primary`; secondary scope text uses `--dsw-alias-label-tertiary`; the shadow uses `--dsw-elevation-prominent`. Switching DSH's theme or a theme override needs no JavaScript theme reads. The panel is capped at 480 px, and its search row wraps the fixed controls below the input at container widths of 440 px or less.

### Keyboard and focus

- Opening captures the focused element. Closing from inside the panel restores that element when it is still connected and falls back to the trigger; closing after focus has moved into the conversation leaves focus where it is.
- <kbd>Esc</kbd> at the panel collapses an open Scope section first, then closes the panel. Opening the section from the keyboard moves focus to its first channel checkbox, and collapsing it with Escape returns focus to the Scope button; closing the section from its trigger while focus is inside also restores that trigger. While the panel is open, the document portal also listens for <kbd>Esc</kbd> so the panel closes after focus moves elsewhere; it skips events during composition, already-prevented events, and targets inside dialogs, menus, or the panel itself.
- <kbd>Enter</kbd>/<kbd>Shift</kbd>+<kbd>Enter</kbd> and the arrow keys step through matches while the input owns focus. A result click keeps focus in the input.
- If the target row cannot be revealed, the panel reports that state through a status message instead of silently doing nothing.

## Search data model

A search document is:

```js
{
  id: string,        // unique id: text/context use the Chat key; reasoning adds :reasoning; tools add :tool:<callPath>
  key: string,       // Chat node key, used to find the rendered row
  role: 'user' | 'assistant' | 'tool' | 'context',
  channel: 'text' | 'reasoning' | 'tool' | 'context',
  nodeKind: string,  // Chat node kind
  part?: 'response' | 'reasoning',
  callId?: string,
  callPath?: string[],
  label?: string,    // tool name or visible context producer
  text: string,
  seq: number | undefined,
  turn: number | undefined,
  time: number | undefined,
}
```

A match record is:

```js
{
  id: string,        // document id plus match offset
  key: string,
  documentId: string,
  role: 'user' | 'assistant' | 'tool' | 'context',
  channel: 'text' | 'reasoning' | 'tool' | 'context',
  nodeKind: string,
  part?: 'response' | 'reasoning',
  callId?: string,
  callPath?: string[],
  label?: string,
  seq, turn, time,
  offset, length,    // UTF-16 offsets in the document text
  occurrence,        // zero-based match ordinal within the document
  snippet: { before, match, after },
}
```

The default `channels` selection is `['text']`. Assistant text and reasoning are separate documents per node; between the two, document order follows the first block of each kind. Tool documents are emitted for every call in the tree, including nested program calls, in render order. Context documents cover the `context`, `turn-trigger`, and `system-prompt` Chat node kinds. Rows whose Chat node has `visibility: 'hidden'` are not extracted. Channel filtering happens before matching; the matcher itself stays channel-agnostic. Search results use the document id plus offset so two channels sharing a Chat key never collide.

Matching is compiled by `compileSearch`. It builds a global pattern with the `u` flag and, unless case sensitivity is enabled, the `i` flag. Literal mode escapes the input; regular-expression mode uses it as written; whole-word mode wraps the source in Unicode letter/number/underscore lookarounds. A regex that does not compile returns a compile error, which the UI shows as an inline alert and an error-tinted `.*` button; direct `findMatches` callers receive a `SyntaxError`, while `findOccurrence` returns `undefined`. Zero-length regex matches are skipped. The match result shape is the same for every combination of options.

## Navigation and highlight

The widget locates its conversation root by walking up from the header trigger to the nearest ancestor that owns a matching `[data-conversation-session]` root, so another mounted pane showing the same Session cannot win. If the header is detached from its pane, it falls back to document order. A result carries its Chat node key, channel, node kind, optional assistant part, and optional tool call path. `findMatchRow` selects rows in that Session root by key and node kind, and by `data-chat-group-part` when an assistant node is split. Rows still hidden by Chat folds are deliberately included.

Before highlighting, `revealMatchTarget` opens the native Chat controls that withhold the row: the whole-Turn process button, closed process-group headers (walking outward through nested groups), reasoning and tool/program disclosures, omitted sub-call lists, and context, system-prompt, or turn-trigger disclosures. Reasoning matches also open the whole-Turn control when needed to expose inline reasoning. Chat's own markers (`data-chat-node-key`, `data-chat-group-key`, `data-chat-turn`, `data-chat-call-id`, `data-tool`, `data-program-call`, `data-variant="think"`, and disclosure headers) identify the controls; the plugin writes no Chat DOM and changes no presentation setting. Reveal restores focus after Chat controls that focus themselves, checks cancellation between steps, waits for Chat's fold motion and stable geometry, and leaves every opened fold open. If that wait runs longer than 180 ms, the footer status reports that folded content is being revealed. If the target still has no usable layout, the jump reports the unavailable notice.

The visible occurrence is marked with the CSS Custom Highlight API, and the same DOM `Range` drives navigation:

1. collect visible text nodes under the target row (or the target Tool row) and join them with offsets;
2. use `findOccurrence` with the result's occurrence ordinal;
3. fall back to the first occurrence if the rendered text differs from the extracted text;
4. create a DOM `Range` and register a `Highlight` under a unique name when the API is available;
5. pass that range (or, if none was found, the row) to `scrollMatchIntoView`.

`scrollMatchIntoView` finds the conversation scrollport, computes the usable vertical band by subtracting the conversation header, sticky composer seat, and this plugin's own panel when it overlaps the match horizontally, centers the first line of the match range in that band, and assigns the resulting `scrollTop`. The pure geometry lives in `computeSafeBand` and `scrollTopForCenter`. A range fallback keeps scrolling useful when a browser lacks CSS Highlights. No text nodes, wrappers, attributes, or message components are replaced; the plugin owns only its `::highlight(...)` pseudo-element style and removes its registry entry when closing or unmounting.

Chat can override a programmatic jump while it still follows the tail, while its delayed reader sample is pending, or while a restored reading position or history anchor settles. After a successful jump the widget therefore starts a short hold (`pinMatchScroll`, up to 1.5 s) that re-aims on scroll events. The hold ignores input whose target is inside the find panel or its header trigger, so opening the result dropdown does not cancel it; genuine conversation input, a new jump, a query or match-option change, a scope change that drops the active match, panel close, or unmount releases it. Each jump carries a token; a newer jump, query or option change, scope change that drops the active match, panel close, or unmount invalidates an in-flight reveal so a stale completion cannot scroll or install a hold. Outside pointer, wheel, touch, or keyboard interaction during the asynchronous reveal also cancels that jump; find-panel actions continue through the normal query and navigation path. Manual navigation also cancels a pending 150 ms automatic first-match timer, so a fast Enter press or result click cannot be overwritten by the live jump.

## Global search (v0.3)

The Host entry registers an exact `POST /session-find/search` route with DSH authentication required. The handler admits only the `owner` principal, requires `application/json`, limits the request body to 128 KiB, and maps every failure to a public error code. Session Query and the Workspace Registry are read at request time, so the current-conversation find bar remains usable if the Host route cannot serve.

`src/host/search.js` keeps the search logic independent of DSH imports. A page calls `listSessions` to derive the visible corpus, combines workspace membership with workspace/include/exclude/archive filters, requests up to 8 ranked Session groups from `searchSessions`, and calls `searchEvents` with limit 8 for each surviving Session. These are DSH's full-text methods: the query is passed as plain data (FTS syntax is inert) and the Host preserves the provider's token/phrase ranking instead of re-ranking in the browser. It reads titles in one batch with `readTitleSnapshots`. A bounded loop can consume at most three provider Session pages while filtered candidates are skipped. Full bodies never cross the route; the Client receives only event metadata and snippets. `action: "resolve"` reads one event with `readEvent` and returns turn/step/call-id metadata for navigation.

The Client view is a keyed `main` panel with a matching sidebar entry. `global-search-store` owns query, scopes, filters, loaded groups, cursor, focus requests, and cancellation across main-panel unmounts. Query changes clear the page and debounce; scope/filter changes search immediately. Every request has an `AbortController` and a generation token. Continuation errors keep loaded groups; stale cursors become fresh-search errors. The panel's Session picker is projected from the standard `useSessions`/`useWorkspaces` hooks, while the Host remains authoritative for what is visible, archived, or in a Workspace.

Opening a result is a two-step handshake. `openResult` posts the target Session/seq to `resolve`, queues the returned metadata in `jump-store`, and calls `uiWorkspace.openSession`. The target Session's find component sees the pending target, waits for the Session and any history load, calls `Session.loadThrough(seq)`, maps the event to a Chat node via `global-target` (message seq, assistant turn/step, Tool call id/path), and runs the same chat-row reveal, highlight, scroll, and short scroll-hold helpers used by current-conversation find. If it cannot map or reveal the target, it opens the regular find bar with the query and an unavailable notice. The target mapping never injects Chat DOM.

The global view uses only `--dsw-alias-*` tokens under `dsf-global-*` classes. Its initial, loading, cancelled, empty, argument, permission, unavailable, cursor-expired, and generic failure states are explicit. Query text and results stay in browser memory; opening a result uses DSH's normal Session-history transport. The exact Host contract, limits, and privacy statement live in [GLOBAL_SEARCH.md](GLOBAL_SEARCH.md).

## Extension points

### Channels and future history loading

- Add recognized channels in `src/core/channels.js`, extract them in `documents.js`, and add English/Chinese labels and tests. A channel whose Chat row can be folded also needs a matching path in `reveal.js` so navigation can reveal it.
- Keep the option toggles, the scope menu, and the pure `compileSearch`/`findMatches` pair aligned when new match modes are added.
- A history-only loader that leaves Chat's reader follow untouched remains the open history item. It needs a public DSH API rather than a DOM workaround; until then the find bar uses Chat's Load earlier path and offers a per-query Stop/Continue opt-out.

### Extending global search

- Add a scope to `src/host/search.js` only when Session Query indexes the underlying events and their surface can be bounded without scanning full logs. Update the Client scope labels and the Host event-filter map together.
- New match modes that cannot be expressed through Session Query should be an explicit, bounded scan feature rather than a client-side post-filter over already-truncated pages.
- Extend `src/client/global-target.js` whenever a new searchable event type needs a Chat mapping, and add a synthetic-target test for the row it should reveal.
- Keep `src/client/global-search-api.js` normalization strict: a malformed group, cursor, or target must become a local error state rather than reaching React render paths.
- Host access expansion must remain explicit. The route currently admits only the owner; a future non-owner policy needs a per-Session access decision and tests before any data is returned.

## Testing strategy

- Node tests cover current-conversation matching, option combinations (case, whole word, regex), Unicode offsets, snippets, literal escaping, error handling, channel extraction for reasoning, tools, and visible context, unique channel match ids, active-result selection, safe-band scroll geometry, the header face's older-history loader, and the generated bundle's registration and shortcut routing with a lightweight Context harness. Fold reveal uses Chat's live DOM markers and is not covered by a DOM-emulation test.
- Global-search Node tests cover Host paging/ranking/filtering/visibility/archive/cancellation/unavailable Sessions, route authentication and validation, response normalization, query store cancellation/debounce/paging/retry/repeated cursors and view-memory, target mapping for user/context/turn-trigger/assistant/nested Tool events, Session-picker projection, pending-jump replacement, and the cancelled-open guard.
- `npm run check` verifies that `client.js` is in sync and both runtime entries parse.
- Browser visual and interaction checks are manual while the plugin is consumed through a live DSH page. Verify light and dark themes, English and Chinese locales, the scope menu and no-scope prompt, channel badges, folded reveal, Stop/Continue history behavior, header hover/focus, keyboard navigation, code-preview handoff, scroll/highlight behavior, match navigation while Chat is following/restoring/loading history, the global view's filter/load-more/error states, and global-result landing in Chat. Those checks are not performed by the Node suite.
