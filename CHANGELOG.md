# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses [Semantic Versioning](https://semver.org/).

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
