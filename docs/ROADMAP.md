# Roadmap

The roadmap separates the current-session find bar from Host-backed global search. Each milestone should remain usable on its own.

## v0.1 — Current-session find (shipped)

- [x] Header search button plus <kbd>Ctrl</kbd>+<kbd>F</kbd> / <kbd>Command</kbd>+<kbd>F</kbd>.
- [x] Literal, case-insensitive search over loaded user and assistant prose.
- [x] Match count, previous/next controls, click-to-jump, and in-message highlight.
- [x] Results hidden by default behind a counter dropdown; the opened list shows all matches in a bounded, scrollable window.
- [x] Theme-aware panel surface: white in light mode, following DSH's dark palette through theme tokens.
- [x] Browser-tab Ctrl/Cmd+F is contextual, leaving native browser Find available outside conversations.
- [x] Loaded-history notice when older messages are not present.
- [x] English and Simplified Chinese UI.
- [x] MIT license, Node tests, zero runtime dependencies.

Known limits are listed in the [README](../README.md#scope-and-limitations).

## v0.2 — Advanced current-session search (shipped)

Goal: let users search beyond main prose and express more precise queries without changing the core find-bar workflow.

The three match-option toggles (case, whole word, and regular expression) shipped in package `0.2.0`. Automatic older-history loading, range-based positioning, and result preservation across history prepends shipped in `0.2.1`; manual-navigation precedence and the short-lived match hold against Chat's follow/restore settling shipped in `0.2.2`. Searchable reasoning, tool, and visible-context channels, channel indicators, folded-content reveal, and a per-query history opt-out shipped in `0.2.3`. A history-only loader that leaves Chat's reader follow untouched and manual visual verification remain open.

### Search options

- [x] Regular-expression mode with live validation and a clear error state.
- [x] Case-sensitive and whole-word toggles.
- [x] Optional filters for:
  - reasoning / chain-of-thought text;
  - tool names, call arguments, and tool results;
  - visible Chat system/context injections; hidden internal prompts are not exposed to the Client.
- [x] A clear channel indicator in results so a match never appears in an unexpected kind of content.
- [x] Option state that survives closing and reopening the find bar, without writing query text to disk.

### Navigation

- [x] Reveal folded process/reasoning rows when navigating to their match, or explain why the match cannot be revealed.
- [x] Load earlier history automatically after a valid query settles, with footer progress, an error state, and Retry.
- [x] Use Chat's own load-earlier path when Chat is rendered so history publication keeps Chat's reading anchor.
- [x] Explicitly opt out of further older-history pages for the current query with Stop/Continue; the page already in flight may finish.
- [ ] Use a history-only loader that does not pause Chat's reader follow state while pages load. DSH exposes no public loader for this; the current safe path remains Chat's Load earlier control.
- [x] Keep the current result position stable when new messages arrive or history is prepended by tracking the active match id.
- [x] Scroll the matched text itself into the usable area below the conversation header and above the composer.
- [x] Keep a requested match in view while Chat settles its delayed reader sample, tail-follow, or restored position.

### Engineering

- [x] Unit tests for regex flags, validation, and whole-word behavior.
- [x] Unit tests for safe-band scroll geometry.
- [x] Unit tests for new channel extraction, channel metadata, and channel-safe match ids.
- [x] Keep the pure matcher free of DOM and React so it can be reused by global search.
- [ ] Manually verify each new option in light/dark themes and both locales.

## v0.3 — Global conversation search

Goal: search across conversations the way an editor searches a workspace, and filter to specific sessions.

### Search surface

- [x] A dedicated search view with a query field, scope/filter option controls, and grouped results by Session.
- [x] Session and workspace filters: include/exclude selected sessions, archived-session visibility, and a workspace selector.
- [x] Result rows with Session title, role or channel, snippet, and match count.
- [x] Paging or incremental loading for large result sets; explicit progress and cancellation.
- [x] Opening a result switches to the Session, loads the needed history if necessary, and lands on the matching message.

### Host backing

- [x] Add a Host search service that reads persisted and live session logs through DSH's session-query facilities.
- [x] Return only bounded result pages and metadata; keep message bodies on demand.
- [x] Respect DSH access rules and archive/delete state for every Session.
- [x] Add tests for ranking, pagination, filtering, cancellation, and unavailable sessions.

### Product polish

- [x] Keyboard entry point in the global search view and a shortcut reference row.
- [x] Empty, loading, error, and permission-denied states.
- [x] Documentation for configuration and privacy implications.

The v0.3 implementation is documented in [GLOBAL_SEARCH.md](GLOBAL_SEARCH.md). Its indexed global surface intentionally covers message content and tool calls/results; current-conversation reasoning/context and the case/whole-word/regular-expression match options remain current-conversation features. Archived groups are readable but not openable from the view, and the Host route is owner-only.

### Follow-ups from v0.3

- [ ] Manually verify the global view in light and dark themes and both locales in a live Client.
- [ ] Extend global search to reasoning/context or advanced match options if DSH's session-query surface makes that bounded and safe.

## Later ideas (not committed)

- Search history or saved searches (only with explicit opt-in and local storage).
- Jump from a result to its exact turn in a fork.
- Export search results as Markdown or JSON.
- Additional locale dictionaries.

## Non-goals

- Editing or replacing messages from search results.
- Sending conversation content to external services.
- Modifying Session logs to store query state.
- Reimplementing DSH's Session storage, authorization, or session-query indexing.
