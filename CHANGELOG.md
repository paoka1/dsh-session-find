# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses [Semantic Versioning](https://semver.org/).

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
