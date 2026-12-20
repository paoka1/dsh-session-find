# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses [Semantic Versioning](https://semver.org/).

## [0.3.0] - 2026-12-20

### Added

- A dedicated global conversation-search view in the sidebar panel list, with a focusable query field, **Messages** and **Tools** content scopes, grouped results by Session, and a rebindable command in DSH's shortcut reference.
- Global result groups with Session title, Workspace/directory, role or channel badge, snippet, loaded match count, archived/capped-count notes, and explicit initial, loading, cancelled, partial-empty, final-empty, invalid-request, permission-denied, unavailable, cursor-expired, and generic error states.
- Workspace, archived-visibility, and per-Session Include/Exclude filters. Multiple includes form an allowlist, while excludes remove sessions. Active Session filters appear as removable chips. Changing Workspace or archived visibility removes selections that no longer apply.
- Cursor-paged continuation with **Load more**, spinner/status progress, **Cancel** for initial and continuation requests, debounced live queries, and strict generation-token cancellation so late responses cannot overwrite a newer search.
- An authenticated exact `POST /session-find/search` Host route with `auth: 'required'`, an owner-only check, bounded JSON parsing, cancellation, and stable public error codes. The Host service reads visible Sessions, Workspace membership, the archive set, ranked grouped hits, per-Session event hits, titles, and target metadata through DSH's Session Query and Workspace Registry facilities.
- Result opening that resolves an event's `seq` to Chat identity (user message or wake-up turn trigger seq, assistant turn/step, or durable Tool call id/path), calls `Session.loadThrough(seq)`, reveals the existing Chat row with the current find-bar fold helpers, highlights an exact local occurrence when present, and falls back to the regular find bar with a visible notice if the target cannot be revealed. A successful landing has a polite screen-reader confirmation.
- Unit tests for Host ranking/paging/filtering/cancellation/visibility/archive/unavailable Sessions, Host route authorization/validation/error mapping, Client response normalization, query-store debounce/cancel/continuation/retry/repeated cursors and scroll/focus memory, target mapping for user/context/turn-trigger/assistant/nested Tool events, Session-picker projection, pending-jump replacement, and cancelled-open guards.
- A detailed [global-search design](docs/GLOBAL_SEARCH.md) covering the Host contract, access rules, navigation, privacy, and limits.

### Changed

- The Host entry is no longer empty. It registers the search route when DSH's WebServer is available while keeping Session Query and the Workspace Registry optional at request time; the current-conversation find bar can therefore keep working if global search is unavailable.
- The Client plugin now declares the standard layout and Workspace UI services and lists the layout, sidebar, and Workspace Client packages in its bundle dependencies. The dedicated view reuses the root main slot and sidebar panel mechanism rather than adding an iframe or wrapping Chat.
- The existing find bar observes a pending global target and subscribes to Chat while one is present, but its query, scope, history, and highlight behavior is otherwise unchanged. Global-result opening uses the existing find-bar reveal/scroll/hold helpers.
- README, architecture, roadmap, plugin metadata, and English/Simplified Chinese runtime copy now describe both current-conversation and global search.

### Fixed

- Opening a global result now has a bounded resolve deadline (15 seconds), aborts the request when the global view unmounts or starts a newer search, ignores late results, and never switches Sessions after cancellation. The target landing has a 10-second overall deadline and completes a pending jump when its Session header unmounts, so an abandoned jump cannot replay later.
- A `user/message` hit rendered by Chat as a wake-up `turn-trigger` now maps to that Chat node instead of falling through to the find-bar fallback.
- Live-region containers now hold only text; their Cancel, Retry, and Dismiss buttons are siblings. Controls that disappear after an action return focus to the persistent query field when focus would otherwise drop to the document. Result rows use `aria-disabled` with a synchronous opening guard, keeping focus and the archived-note description reachable.
- The Sessions picker focuses its search field when opened and closes on Escape with focus returned to the Sessions button. **Include** wording now matches its allowlist semantics, and a short picker note explains how multiple selections combine. Chip-remove targets are 24 px, and the unsupported `--dsw-alias-label-quaternary` token was replaced.
- Returning to the global view restores the scroll offset and the last-opened result's focus. A repeated continuation cursor now becomes a fresh-search error, and invalid-request versus invalid-response errors have accurate copy.

### Security and privacy

- The global route authenticates through DSH's WebServer/Connection and admits only the `owner` principal. A non-owner receives `permission-denied` rather than Session data.
- Visibility, archive, Workspace, include, and exclude filters are applied to every returned Session. Deleted/unavailable candidates are skipped during paging, and archived results are readable but not openable.
- Only bounded metadata and snippets cross the route; full message bodies stay in DSH's logs and are loaded through the existing Session transport when a result is opened. Query text and results remain in browser memory, and the plugin adds no third-party requests, model requests, Session events, analytics, or on-disk query store.

### Known limits

- Global search uses DSH's ranked full-text session index, which covers message content and tool calls/results. Reasoning and visible/hidden context remain current-conversation scopes. Queries are treated as literal phrases for case-insensitive token/phrase recall (FTS syntax is inert); they do not match arbitrary substrings inside a larger token. Substring recall and case-sensitive, whole-word, and regular-expression modes remain current-conversation options.
- Match counts are the matches loaded in one per-Session page (at most eight), with a plus/cap note when more events exist. Archived result groups are visible only with **Include archived** enabled and are not openable from the view.
- Layout and landing require the Chat view. If another conversation view is active or the target row cannot be revealed, the fallback find bar reports the state. Live light/dark and English/Chinese visual verification remains pending.
- The Host route requires Session Query and the Workspace Registry; without them the global view reports search unavailable while current-conversation find remains available.

## [0.2.3] - 2026-12-17

### Added

- A **Scope** menu in the find row between the match options and the result counter. It selects **Message text**, **Reasoning**, **Tools**, and **Context** independently. Message text remains the default for user and assistant replies; channels combine with case, whole-word, and regular-expression options, apply immediately, and survive while the header stays mounted.
- Channel-aware document extraction for assistant reasoning, tool names, arguments, results, and errors (including nested program sub-calls), and visible Chat system prompts, context injections, and turn triggers. Rows whose Chat node has hidden visibility and hidden internal prompts are not indexed; presentation folds are searchable and are opened on navigation.
- Result rows now show a channel badge and, when it adds information, a source label: user, assistant, tool name, context producer, or system.
- Navigation opens the Chat folds that hide a match: the whole-Turn process control, process groups, intermediate replies, reasoning disclosures, tool and program disclosures (including omitted sub-call lists), and context, system-prompt, and turn-trigger disclosures. Opened folds stay open, focus returns to the find UI, genuine outside interaction during the reveal cancels that jump, a delayed status reports that folded content is being revealed, and the existing unavailable notice appears if the target still cannot be revealed.
- **Stop** while older history is loading automatically, and **Continue** after opting out for the current query. Stop ends future page requests; a page already in flight is allowed to finish. Changing the query re-enables automatic loading, and **Retry** clears the opt-out.
- Channel extraction tests for reasoning, tools with nested calls and metadata, and context/system-prompt nodes.

### Changed

- The no-scope state now shows an explicit "Select at least one search scope" prompt in the panel as well as in the results region.
- The result counter, snippets, active-result tracking, and active selection preservation now use channel-safe document ids and metadata.
- The find panel is capped at 480 px and moves its fixed controls below the query input at container widths of 440 px or less.
- Scope supports keyboard opening with focus on its first checkbox and Escape-first collapse; the non-default Scope state has a background cue, and the history action and scope-reset controls have larger hit areas.
- Retry and Continue appear only while the query is non-empty and valid.
- Redundant source labels are omitted when they would only repeat the channel badge.
- The README, roadmap, and architecture document the scope menu, channel extraction, fold reveal, history opt-out, and the keyboard, width, and feedback refinements.

### Fixed

- Matches with the same text offset in different channels of one Chat node no longer share a result id.
- Changing the scope keeps the current match when its channel remains selected; if the active match leaves the scope, navigation returns to the first available match.

## [0.2.2] - 2026-12-17

### Added

- A transient match hold after a successful jump. For up to 1.5 seconds, scroll movement inside the conversation re-aims at the current match so Chat's tail-follow, delayed reader sample, restored position, or history anchoring cannot immediately undo the jump. Input inside the find panel or on its header trigger does not cancel the hold; real conversation input, a new jump, query/option changes, closing, or unmounting releases it.
- Conversation-root lookup is scoped to the nearest ancestor that owns the header's pane, so another mounted pane showing the same Session cannot capture the jump.

### Fixed

- Pressing Enter, using the arrow keys, or clicking a result immediately after typing could be overridden by the still-pending 150 ms automatic first-match jump; manual navigation now cancels that timer.
- A jump could be immediately pulled back by Chat's delayed 500 ms reader sample or tail-follow when Chat still considered itself at the bottom. The match hold keeps the requested position until Chat settles.
- The pin re-aims in the same conversation root it started in instead of possibly resolving a different mounted pane.

## [0.2.1] - 2026-12-16

### Added

- Automatic older-history loading. After a valid, non-composing query stays unchanged for 250 ms, the find bar requests pages one at a time, shows progress in the footer, reports loading errors, and offers Retry. In the Chat view it activates Chat's own Load earlier control so Chat's reading anchor handles publication; other views fall back to the existing Session loader.
- Range-aware match positioning: navigation now scrolls the matched DOM text range into the part of the scrollport below the conversation header and above the composer, also accounting for the find panel when it overlaps the match horizontally.
- Active result preservation while older pages are prepended, using the stable match id instead of a numeric result index.
- One automatic jump to the first match when a history page is what finally populates an initially empty result list.
- Scroll geometry tests, active-result selection tests, and plugin tests for the injected older-history loader.

### Changed

- The Client plugin now declares the standard `sessions` service and requests history through the existing Session transport.
- History loading ignores unresolved IME composition and invalid regular expressions, and stops requesting pages when the query changes or is cleared.
- The find bar respects Chat's folded inherited history instead of trying to page rows that Chat withholds.
- The footer now labels when inherited history is folded out of the search scope.
- Navigation no longer uses `scrollIntoView` on the whole Chat row and no longer animates via `prefers-reduced-motion`; it centers the rendered match range directly.

### Fixed

- Searches in a newly opened conversation missed matches above the initially loaded window; the match count only grew after manually scrolling up. Earlier pages are now loaded automatically as the search runs.
- Matches inside long messages were often off-screen because only the whole message row was centered.
- Matched content could land behind the DSH header/tab strip, the composer, or the find panel.
- Older pages arriving during a search changed the selected result index and could move the user to a different match.
- A failed scroll positioning attempt was still reported as a successful jump.

## [0.2.0] - 2026-12-16

### Added

- Three VS Code-style option toggles between the query input and the result counter: `Aa` Match case, `ab` Match whole word, and `.*` Use regular expression. Options combine and apply immediately.
- An inline, accessible error state for an invalid regular expression, with the regex button tinted as invalid.
- Unicode-aware whole-word matching and regex matching over loaded message text, including combination with case sensitivity.
- `compileSearch` for explicit validation and compiled-pattern reuse.

### Changed

- The result counter's accessible name now includes the current match position or state, and the option button group is labeled for assistive technology.
- Tests now cover regex validation, empty matches, case-sensitive regex, whole-word Unicode boundaries, whole-word regex groups, and option-aware occurrence lookup.
- Plugin display descriptions mention the new search options.

### Fixed

- Narrow find panels wrap the option controls and counter onto a second row so the query input keeps a usable width.
- An invalid regular expression marks the query field as invalid, associates it with the error message, and exposes the compiler reason as a tooltip.

## [0.1.1] - 2026-12-16

### Changed

- Result matches are hidden by default. The match counter is now a dropdown button that opens all matches in a bounded, scrollable results window; the whole panel is capped so the dropdown never fills the screen.
- The panel surface is white in light mode and follows DSH's dark palette through theme tokens. Hover, focus, current-result, and highlight colors now use DSH's interactive, focus-ring, and business-accent tokens.
- In a browser tab, <kbd>Ctrl</kbd>+<kbd>F</kbd> is handled only inside a conversation, its find bar, or its header search button; elsewhere the browser's native Find remains available. Desktop keeps the app-wide visible-conversation fallback.

### Fixed

- The results dropdown exposes the current match count or state in its accessible name, and a conversation that fails to load now shows an explicit status instead of an empty-conversation message.
- Activating the shortcut while focused on a header search button now resolves that button's Session rather than the newest visible header.

### Removed

- The 80-row result window and its "Showing X–Y of Z" note; the dropdown now renders every match inside the scrollable results region.

## [0.1.0] - 2026-12-16

### Added

- Current-session find bar opened from the Session header or with <kbd>Ctrl</kbd>+<kbd>F</kbd> / <kbd>Command</kbd>+<kbd>F</kbd>.
- Literal, case-insensitive search over loaded user and assistant prose.
- Match count, previous/next controls, a result list limited to 80 rows around the current match, click-to-jump, and CSS Custom Highlight marking.
- Scope footer for loaded history and message-text-only search, with loading and unreachable-match status messages.
- <kbd>Esc</kbd> closes the panel even after focus moves elsewhere; closing from the panel restores the element focused before it opened.
- Shortcut routing only targets a mounted, visible conversation header, so hidden headers keep their native chord.
- Original magnifier/chat-lines icon.
- English and Simplified Chinese runtime copy and plugin metadata.
- Node tests for matching, extraction, generated-bundle registration, and shortcut routing.
- Zero-dependency build script that generates the checked-in `client.js`.
- MIT license, architecture notes, roadmap, contributing guide, and CI workflow.

### Notes

- Reasoning, tool calls/results, advanced query options, and global search are not included in this release. See [docs/ROADMAP.md](docs/ROADMAP.md).
