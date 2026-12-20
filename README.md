# Session find for DeepSeek Harness

[![CI](https://github.com/paoka1/dsh-session-find/actions/workflows/ci.yml/badge.svg)](https://github.com/paoka1/dsh-session-find/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

English | [简体中文](README.zh.md)

Find text in the current DeepSeek Harness (DSH) conversation with <kbd>Ctrl</kbd>+<kbd>F</kbd> or <kbd>Command</kbd>+<kbd>F</kbd> on macOS, or search across conversations from the dedicated global search view. The current-conversation find bar opens a compact panel, counts matches, and scrolls the exact matching text into view; global search is Host-backed, grouped by Session, paged, and able to open a result in Chat.

Version 0.3.0 adds global search on top of the 0.2 current-conversation features. Global search follows DSH's access rules and archive state; see [Scope and limitations](#scope-and-limitations) and the dedicated [global search design](docs/GLOBAL_SEARCH.md).

## Features

- **Current-conversation search** — searches the loaded conversation, including earlier messages that DSH has not loaded yet. The default scope is user and assistant message text; optional channels also cover reasoning, tools, and visible context.
- **Global search view** — a dedicated sidebar panel with a rebindable command (default <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>E</kbd> / <kbd>Command</kbd>+<kbd>Option</kbd>+<kbd>E</kbd> on Desktop and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd> / <kbd>Command</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd> in the Windows/macOS Web Client; Linux Web leaves it unbound by default). It searches indexed message content and tool calls/results across visible conversations, groups results by Session, and shows Session title, Workspace/directory, role or channel, capped match count, and snippet. Query text and results stay in memory.
- **Global filters and paging** — a Workspace selector, **Include archived**, and a Session picker with independent **Include** and **Exclude** selections. Filter chips remove individual Session filters. A search page is bounded; **Load more** continues with an opaque cursor, while a spinner, status text, and **Cancel** cover both search and continuation.
- **Open a global result** — resolves the matched event to its Chat identity, opens the Session, loads the needed history through DSH's existing Session transport, and reveals the matching Chat node. Archived groups can be read when archived visibility is on but are not openable from this view.
- **Search scope** — a **Scope** button opens checkboxes for **Message text**, **Reasoning**, **Tools**, and **Context**. Message text is selected by default; the other channels are opt-in. Channels combine with the match options, apply immediately, and stay selected while the Session header remains mounted.
- **Automatic full-history loading** — once a valid query settles, the find bar asks DSH for older history pages and updates results as they arrive. The footer shows progress, offers **Stop** while auto-loading, **Continue** after opting out for the current query, and **Retry** when loading fails. Stop ends future page requests; a page already in flight may finish. Changing the query re-enables auto-loading. The current match stays selected as older pages are prepended.
- **Find bar** — type to jump to the first match, then use <kbd>Enter</kbd> / <kbd>Shift</kbd>+<kbd>Enter</kbd>, the previous/next buttons, or <kbd>Esc</kbd> to navigate and close.
- **Search options** — three toggle buttons to the right of the input enable **Match case** (`Aa`), **Match whole word** (`ab`), and **Use regular expression** (`.*`). They apply immediately, combine with each other and with the scope, and report an invalid regular expression inline.
- **On-demand result dropdown** — results stay hidden while the bar stays compact. Press the match counter to open every match in a scrollable dropdown capped at 42% of the viewport height, then press it again to collapse.
- **Exact match positioning** — jumps to the matched text rather than only the message, and keeps it clear of the conversation header, the composer, and the find panel. When the match is inside folded Chat content, navigation opens the whole-Turn process fold, process groups, intermediate replies, reasoning disclosures, tool/program rows, or visible context/system disclosures needed to reach it and leaves those folds open.
- **Result rows** — show a channel badge, a source label (user, assistant, tool name, context producer, or system), an excerpt, and the match in context; select a result to jump to that match.
- **In-message highlight** — the selected occurrence is marked with the CSS Custom Highlight API without rewriting Chat's DOM.
- **Header button** — the same find bar is available from a search icon beside the Session header utilities.
- **Theme-aware** — the panel is white in light mode and follows DSH's light/dark setting, with matching dark surfaces and accents in dark mode.
- **Bilingual UI** — English and Simplified Chinese copy, following DSH's active locale.
- **No third-party requests** — no runtime dependencies, telemetry, or storage of query text. Current-conversation matching stays in the browser. Global search sends same-origin requests only to the plugin's authenticated DSH Host route.

## Requirements

- DeepSeek Harness `0.3.0-rc.2` or a compatible `0.3.x` release.
- The built-in Web/Desktop Client UI. The plugin targets the Web Client and uses DSH's standard Slot, Shortcut, and Session services. Global search additionally uses DSH's Session Query and Workspace Registry services through an authenticated same-origin route; without them, that view reports that search is unavailable while the current-conversation find bar keeps working.

## Install

The plugin is not published to npm yet. Install it from a checkout:

1. Clone this repository or download it as a folder.
2. In DSH Desktop, open **Plugins → Add plugin** (Chinese UI: **插件 → 添加插件**) and choose the repository folder.
3. Open a conversation. The search button appears in the Session header, and <kbd>Ctrl</kbd>+<kbd>F</kbd> (macOS: <kbd>Command</kbd>+<kbd>F</kbd>) opens the find bar.
4. The global search view is in the sidebar panel list (search icon). Its shortcut defaults are <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>E</kbd> / <kbd>Command</kbd>+<kbd>Option</kbd>+<kbd>E</kbd> on Desktop and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd> / <kbd>Command</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd> in the Windows/macOS Web Client; Linux Web leaves it unbound by default. Rebind it from DSH's shortcut settings if needed.

The plugin has no configuration of its own. Turning it off or removing it removes the header button, the global view and sidebar entry, and both shortcuts.

## Usage

1. Open a conversation and press <kbd>Ctrl</kbd>+<kbd>F</kbd> or <kbd>Command</kbd>+<kbd>F</kbd>, or click the magnifier button in the Session header.
2. Type a query. It is matched as case-insensitive literal text by default, and the match counter updates live. Use the `Aa`, `ab`, and `.*` buttons to the right of the input to toggle Match case, Match whole word, and Use regular expression; the options combine and take effect immediately. An invalid regular expression is reported inline.
3. Press **Scope** to choose which content to search. Message text is selected by default; select Reasoning, Tools, or Context in any combination. Clearing every checkbox shows a prompt to select at least one scope. Click Scope again to hide the scope section. When opened from the keyboard, focus moves to the first checkbox; Esc collapses the section before it closes the find bar.
4. If DSH has earlier history that is not loaded yet, the find bar loads it automatically once the query settles. The footer shows loading progress and offers **Stop**. Stop prevents further page requests for the current query; a page already in flight may still finish. Use **Continue** to resume, and **Retry** after a loading error. Changing the query also re-enables automatic loading.
5. Press <kbd>Enter</kbd>, <kbd>Down</kbd>, or the next button for the next match; press <kbd>Shift</kbd>+<kbd>Enter</kbd>, <kbd>Up</kbd>, or the previous button for the previous match. Jumping to a match in folded content opens the folds needed to reveal it.
6. Press the counter button (with the chevron) to expand all matches in the scrollable dropdown; press it again to collapse. The dropdown stays within a bounded window and never covers the whole screen.
7. Click a result in the dropdown to jump to that match.
8. Press <kbd>Esc</kbd> or the close button to close the find bar. <kbd>Esc</kbd> also closes it after you move focus into the conversation. Press <kbd>Ctrl</kbd>+<kbd>F</kbd> again while it is open to return to the input.

Inside a code preview, <kbd>Ctrl</kbd>+<kbd>F</kbd> keeps its existing **Find in file** behavior. In a terminal, the chord is left to the terminal.

On the Desktop app, the find bar targets the conversation that owns the focused input when possible; with focus outside conversations, it targets the most recently shown conversation whose header is still visible. If no such header is visible, the shortcut is left alone.

In the Web Client opened in a browser tab, <kbd>Ctrl</kbd>+<kbd>F</kbd> is handled by the plugin only while focus is inside the conversation content (the message and composer area), its find bar, or its header search button. Elsewhere the browser's own Find stays available, so the plugin does not take over native page search; use the header search button to search a conversation from another panel.

## Global conversation search

1. Open the search icon in the sidebar panel list, or use the global command from DSH's shortcut reference. The default is <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>E</kbd> / <kbd>Command</kbd>+<kbd>Option</kbd>+<kbd>E</kbd> on Desktop and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd> / <kbd>Command</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd> in the Windows/macOS Web Client. Linux Web leaves it unbound by default because DSH restricts Web defaults there; choose an available combination from DSH's shortcut settings. The command is user-rebindable and appears in the shortcut reference.
2. Type a word or phrase. The view searches indexed message content and tool calls/results after a short pause; press <kbd>Enter</kbd> or **Search** to run immediately, or **Cancel** to stop. **Messages** and **Tools** are independent content scopes.
3. Narrow the result with the Workspace selector, **Include archived**, and the **Sessions** picker. A picker row can be set to **Include** or **Exclude**; multiple includes form an allowlist, and excludes remove sessions. Opening the picker focuses its search field; <kbd>Esc</kbd> closes it and returns focus to the **Sessions** button. Active selections appear as removable chips. Changing the Workspace or archived visibility prunes selected Sessions that no longer apply.
4. Results are grouped by Session. Each group shows the Session title, Workspace/directory, loaded match count, and any archived/capped-count notes. Rows show a user, assistant, tool-call, or tool-result badge plus the match snippet. **Load more** continues with the opaque page cursor.
5. Click a row to open that Session. The view asks the Host for one event's navigation metadata, switches to the conversation, loads enough history to cover the event through DSH's turn-jump loader, and reveals the matching Chat message. A successful landing is announced to screen readers. Returning to the global view restores its query, filters, loaded page, scroll position, and the last-opened result's focus. If the target is no longer present or Chat cannot reveal it, the regular find bar opens with the query and a visible notice instead.
6. Archived result groups are shown only while **Include archived** is on, but they are not openable from this view. Unarchive a Session in the sidebar first if you need to open it.

## Scope and limitations

The current-conversation find bar searches one conversation at a time. Content is divided into channels that can be selected independently:

- **Message text** (default) covers user and assistant replies. Steering messages count as user messages.
- **Reasoning** covers assistant reasoning blocks.
- **Tools** covers tool names, raw arguments, result text, and error details, including calls nested inside program tools. Some tool renderers show a transformed or truncated view of the raw result; scrolling still lands on the row, while the in-message highlight remains best-effort.
- **Context** covers the visible text of Chat system prompts, context injections, and turn triggers. Hidden internal prompts are not available to the Client. Chat command nodes and compaction artifacts are not searched in this release.
- Scope and match options combine. Matching is case-insensitive literal text by default; case-sensitive, whole-word, and regular-expression modes can be combined. Regular expressions use JavaScript syntax, and zero-length matches are ignored.
- Earlier history is loaded automatically once a valid query settles. **Stop** prevents further page requests for the current query, but a page already in flight may still finish. **Continue** resumes auto-loading; changing the query does too. If loading fails, results stay limited to the loaded messages, the footer reports the failure, and **Retry** requests the next page again.
- In the Chat view, older pages are requested through Chat's Load earlier path, so Chat's auto-follow can pause while pages load; returning to the bottom resumes following. This release uses that safe path because DSH exposes no public history-only loader that leaves Chat's reader follow untouched.
- Inherited history that Chat withholds by folding the inherited seed marker is not searched; the footer says so when that applies.
- Jumping to a result uses the Chat view. Folded whole-Turn/process groups, intermediate replies, reasoning, tool/program rows, and visible context/system disclosures are opened automatically and left open. If another conversation view such as Trajectory is active, switch back to Chat to see the message; when a result still cannot be revealed, the find bar says so. If every scope is cleared, it prompts for at least one scope.
- Result counts and excerpts use stored document text, so Markdown syntax and raw tool arguments are included and rendered text can differ. In-message highlighting is best-effort; when it cannot align, the row still scrolls into the usable area.
- <kbd>Ctrl</kbd>+<kbd>F</kbd> is a fixed DSH shortcut action, not a user-rebindable command, so it can coexist with the contextual code-preview shortcut. Keyboard shortcuts appear in DSH's shortcut reference.

Global search has a narrower indexed surface than current-conversation find:

- Global search uses DSH's ranked full-text session index: user/assistant message content and tool calls/results. Reasoning and visible/hidden context are available only in the current-conversation find bar. Global queries are treated as literal text for a case-insensitive token/phrase search (FTS syntax is inert); the index matches words and phrases, not arbitrary substrings inside a larger token. Use the current-conversation find bar for substring recall and for case-sensitive, whole-word, or regular-expression matching.
- Global search is available only to the DSH owner in this release. Other principals receive a permission-denied state. The route reads only visible, live or persisted Sessions and skips deleted/corrupt candidates.
- Archived groups can be viewed with **Include archived** but cannot be opened here. The route also denies opening an archived target if its state changes between search and click.
- Match counts are the number of matches loaded for a Session in the current page (at most 8 per Session in one group; `+` and a note mean more events exist). The view pages Sessions rather than streaming every match.
- The view searches only Sessions that are ordinary visible rows (with a working directory, and without subagent or side origin). Hidden internal prompts are not in the index.
- Result landing requires the Chat view. If another conversation view is active, or the target row cannot be revealed, the fallback find bar explains the state. The target Session's history is loaded through DSH's existing transport; older-history loading can pause Chat's reader follow while it runs.
- The Host route requires Session Query and the Workspace Registry. A deployment without them reports that global search is unavailable; current-conversation find remains independent.

## Privacy

Current-conversation matching, including matching over tool arguments and results, runs in the browser. While automatic history loading is active, the plugin asks DSH's existing history loader to load earlier pages through the normal session transport; it adds no model requests, session events, analytics, or persistent storage.

Global search sends the query, selected scopes, filters, opaque page cursor, or a target Session/seq only to the plugin's authenticated same-origin Host route. The Host reads DSH's local Session Query index and Workspace Registry, and returns bounded metadata and snippets, not full message bodies. Opening a result asks DSH's existing Session transport for the needed history. The plugin adds no third-party network requests, no model requests, no Session events, no analytics, and no on-disk query/result store; query text and results remain in browser memory. The Host handler does not log query text or snippets. Normal DSH Session retention and access rules continue to apply.

## Development

Requirements: Node.js 20 or newer. There are no runtime or development dependencies.

```sh
npm test          # run the Node test suite
npm run build     # regenerate the checked-in client.js from src/
npm run check     # verify that client.js is current and syntactically valid
```

`client.js` is generated from `src/client/index.js` with a small, dependency-free bundler in `scripts/build-client.mjs`. Commit the regenerated file whenever client source changes. The Host entry and `src/host/` are plain ESM and have no build step. See [CONTRIBUTING.md](CONTRIBUTING.md) for the source conventions and test expectations.

## Project layout

| Path | Purpose |
| --- | --- |
| `index.js` | Host entry; registers the authenticated exact global-search route and resolves Session Query/Workspace Registry per request. |
| `src/host/search.js` | Session Query-backed grouped search, paging, title/workspace/archive metadata, and target resolution. |
| `src/host/route.js` | Same-origin POST route with owner check, bounded JSON body, cancellation, and public error mapping. |
| `client.js` | Generated browser bundle loaded by DSH's Client module loader. |
| `src/core/route.js` | Shared global-search route path for the Host and Client halves. |
| `src/core/channels.js` | Searchable channel ids and the default message-text selection shared by extraction and UI. |
| `src/core/search.js` | Framework-free query compiler and matcher, snippets, and occurrence lookup. |
| `src/core/documents.js` | Extracts message, reasoning, tool, and visible context documents from an assembled Chat snapshot. |
| `src/client/scroll.js` | Centers the matched text in the part of the scrollport not covered by conversation chrome. |
| `src/client/selection.js` | Keeps the active result attached to its match id when older pages prepend results. |
| `src/client/reveal.js` | Opens Chat's own folded controls to reveal matches without changing Chat's presentation. |
| `src/client/global-panel.js` | Dedicated global-search main panel, filters, grouped results, paging, and status states. |
| `src/client/global-search-store.js` | Debounced query/filter state, cancellation, paging, focus requests, and in-memory result retention. |
| `src/client/global-search-api.js` | Same-origin request/response normalization for search and target resolution. |
| `src/client/global-target.js` | Maps Host event metadata to Chat nodes and local occurrence highlights. |
| `src/client/global-sessions.js` | Projects Session/Workspace snapshots into the eligible Session picker. |
| `src/client/jump-store.js` | Carries one pending global-result target from the view to the target Session helper. |
| `src/client/global-icons.js`, `global-styles.js` | Token-only global-view presentation. |
| `src/client/` | Find bar UI, per-Session host store, shortcut routing, highlighting, styles, copy. |
| `test/` | Node tests for matcher/channel/document behavior, Host and Client global-search services, target mapping, navigation helpers, and generated plugin registration. |
| `docs/ARCHITECTURE.md` | Data flow, extension points, and design decisions. |
| `docs/GLOBAL_SEARCH.md` | v0.3 Host contract, search semantics, navigation, privacy, and limitations. |
| `docs/ROADMAP.md` | Shipped milestones and remaining advanced-search work. |

## License

[MIT](LICENSE) © 2026 dsh-session-find contributors
