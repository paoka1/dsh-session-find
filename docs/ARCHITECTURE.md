# Architecture

## Goals

`dsh-session-find` starts as a reliable, low-risk current-session find bar. The architecture keeps three concerns separate so later milestones can grow without rewriting the UI:

1. **What is searchable** — `extractSearchDocuments` turns product data into plain text documents.
2. **How matching works** — `findMatches` and `findOccurrence` implement the query rules and result shape.
3. **How results are shown and reached** — the Client plugin owns keyboard routing, React UI, and Chat navigation.

The Host half is intentionally empty in this release. Current-session search does not need an RPC round trip: the browser already holds the loaded conversation window.

## Package layout

| File | Responsibility |
| --- | --- |
| `index.js` | Host plugin entry; no model-facing, storage, or service changes in this release. |
| `cordis.patch.yml` | Inserts the `session-find` Host row into the profile composition. |
| `client.js` | Generated `window.__ModuleLoader__.load` artifact. Do not edit. |
| `src/client/index.js` | Registers the locale dictionaries, header utility, and Ctrl/Cmd+F fixed action. |
| `src/client/find-widget.js` | React trigger and portaled find panel. |
| `src/client/host-store.js` | Per-Session open/focus state shared by the header entry and shortcut. |
| `src/client/highlight.js` | Chat-row lookup and CSS Custom Highlight rendering. |
| `src/client/styles.js` | Token-only, `dsf-`-prefixed styles. |
| `src/client/locales.js` | Runtime English and Simplified Chinese copy. |
| `src/core/search.js` | Pure matcher, snippet builder, and occurrence lookup. |
| `src/core/documents.js` | Pure Chat snapshot to searchable document extraction. |

`scripts/build-client.mjs` inlines the restricted ESM source subset into one browser bundle. The supported subset is intentionally small: React and relative imports, named exports, and no default exports or circular imports. Unsupported syntax fails the build instead of being emitted ambiguously. The generated artifact is checked in and verified by `npm run check`.

## Client runtime path

### Registration

`src/client/index.js` registers:

- the `sessionFind` locale namespace with `en` and `zh`;
- one `session-find` entry in `conversation.session.header.utilities` with `order: 0`;
- one fixed shortcut action, `sessionFind.find`, bound to the primary modifier plus `KeyF`.

The header utility is Session-scoped. Its slot `inject` face creates one `host-store` per Session and gives the component a stable store handle. The shortcut observer uses those same stores.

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

1. selects the current Chat target snapshot with `useChat(snapshot => open ? snapshot : null)`, so Chat's streaming publications do not re-render the header for a closed panel;
2. derives documents with `extractSearchDocuments`, which keeps visible `user`, `steering`, and `assistant-step` prose and ignores hidden rows, reasoning blocks, and tool data;
3. derives matches with `findMatches(documents, query)`;
4. notes `useSession(snapshot => snapshot.hasMore)` so the footer can say when only loaded history is being searched, and the Session's cold/loading state so an empty snapshot reads as loading rather than as an empty conversation.

The search runs synchronously against the loaded window. There is no debounce for match calculation; only the automatic first-match navigation is delayed by 150 ms to avoid scrolling on every keystroke. IME composition suppresses that automatic jump until `compositionend`.

The result list is collapsed by default. The counter is a dropdown button; pressing it opens every match in a results region capped at `min(42vh, 420px)`, with `overflow-y: auto` and overscroll containment. The whole find panel is separately capped at 72% of the viewport height. Opening the dropdown or moving the current match scrolls the active row into view, and the dropdown closes when the query is cleared or the panel closes.

Three toggle buttons sit between the input and the counter: `Aa` toggles case sensitivity, `ab` toggles whole-word matching, and `.*` toggles regular-expression mode. They combine freely, update results immediately, and reset navigation to the first match. Options are component state in the mounted Session header, so they survive closing and reopening the find bar but are not written to disk.

### Appearance

The panel uses `--dsw-alias-bg-layer-1` as its surface: white in DSH's light palette and the raised dark surface under the dark palette. Hover and pressed rows use `--dsw-alias-interactive-bg-hover` so they remain visible on either surface. Focus rings use `--dsw-focus-ring-color`; current-result and snippet accents use `--dsw-alias-state-business-primary`; the shadow uses `--dsw-elevation-prominent`. Switching DSH's theme or a theme override needs no JavaScript theme reads.

### Keyboard and focus

- Opening captures the focused element. Closing from inside the panel restores that element when it is still connected and falls back to the trigger; closing after focus has moved into the conversation leaves focus where it is.
- <kbd>Esc</kbd> at the panel closes it. While the panel is open, the document portal also listens for <kbd>Esc</kbd> so the panel closes after focus moves elsewhere; it skips events during composition, already-prevented events, and targets inside dialogs, menus, or the panel itself.
- <kbd>Enter</kbd>/<kbd>Shift</kbd>+<kbd>Enter</kbd> and the arrow keys step through matches while the input owns focus. A result click keeps focus in the input.
- If the target row cannot be revealed, the panel reports that state through a status message instead of silently doing nothing.

## Search data model

A search document is:

```js
{
  id: string,
  key: string,       // Chat node key, used to find the rendered row
  role: 'user' | 'assistant',
  text: string,
  seq: number | undefined,
  turn: number | undefined,
  time: number | undefined,
}
```

A match record is:

```js
{
  id: string,        // document key plus match offset
  key: string,
  documentId: string,
  role: 'user' | 'assistant',
  seq, turn, time,
  offset, length,    // UTF-16 offsets in the document text
  occurrence,        // zero-based match ordinal within the document
  snippet: { before, match, after },
}
```

Matching is compiled by `compileSearch`. It builds a global pattern with the `u` flag and, unless case sensitivity is enabled, the `i` flag. Literal mode escapes the input; regular-expression mode uses it as written; whole-word mode wraps the source in Unicode letter/number/underscore lookarounds. A regex that does not compile returns a compile error, which the UI shows as an inline alert and an error-tinted `.*` button; direct `findMatches` callers receive a `SyntaxError`, while `findOccurrence` returns `undefined`. Zero-length regex matches are skipped. The match result shape is the same for every combination of options.

## Navigation and highlight

The widget locates its conversation root from the header entry's DOM ancestry (`[data-conversation-session]`). A result carries its stable Chat node key. Rows are selected by the Chat target's `data-chat-node-key` marker; for assistant rows split into parts, the response part is preferred. The target scrolls into view with `scrollIntoView({ block: 'center' })`, reduced when the browser requests reduced motion.

The current occurrence is marked with the CSS Custom Highlight API:

1. collect visible text nodes under the row and join them with offsets;
2. use `findOccurrence` with the result's occurrence ordinal;
3. fall back to the first occurrence if the rendered text differs from the extracted text;
4. create a DOM `Range` and register a `Highlight` under a unique name.

No text nodes, wrappers, attributes, or message components are replaced. The plugin owns only its `::highlight(...)` pseudo-element style and removes its registry entry when closing or unmounting.

## Extension points

### Advanced options

- Add channel flags to `extractSearchDocuments` and include the corresponding Chat node kinds or block kinds.
- Keep the option toggles and the pure `compileSearch`/`findMatches` pair aligned when new match modes are added.
- Consider loading more history on demand before claiming a complete-session result.

Reasoning and tool content is already present in Chat snapshots (`assistant-step` blocks and tool-row data), but this release deliberately excludes it. Tool rows that are folded by Chat's presentation may need the navigation layer to reveal their group before highlighting.

### Global search

The empty Host entry is reserved for this milestone. The intended split is:

- **Host**: a search service over persisted and live session logs, with pagination, channel filters, and session/workspace metadata. DSH exposes session-query services that make this feasible without duplicating storage.
- **Client**: a sidebar search surface with query options, session/workspace filters, result groups, and result selection that opens the target Session.
- **Shared UI logic**: reuse the pure matcher and snippet shapes from `src/core/search.js`.

The current DOM highlight and in-session jump logic can be reused after a result opens its Session and loads the required history.

## Testing strategy

- Node tests cover matching, option combinations (case, whole word, regex), Unicode offsets, snippets, literal escaping, error handling, document extraction, and the generated bundle's registration and shortcut routing with a lightweight Context harness.
- `npm run check` verifies that `client.js` is in sync and both runtime entries parse.
- Browser visual and interaction checks are manual while the plugin is consumed through a live DSH page. Verify light and dark themes, English and Chinese locales, header hover/focus, keyboard navigation, code-preview handoff, and scroll/highlight behavior.
