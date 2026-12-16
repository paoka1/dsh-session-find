# Session find for DeepSeek Harness

[![CI](https://github.com/paoka1/dsh-session-find/actions/workflows/ci.yml/badge.svg)](https://github.com/paoka1/dsh-session-find/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

English | [简体中文](README.zh.md)

Find text in the current DeepSeek Harness (DSH) conversation with <kbd>Ctrl</kbd>+<kbd>F</kbd> or <kbd>Command</kbd>+<kbd>F</kbd> on macOS. The plugin opens a compact find bar, counts matches, and lets you step through matching user and assistant messages and jump to the message that contains the current match.

This is the first milestone of a larger plan: a focused current-conversation search with a deliberately extensible core. Advanced filters and global search are tracked in [the roadmap](docs/ROADMAP.md).

## Features

- **Current-conversation search** — searches the loaded user and assistant prose in the visible conversation.
- **Find bar** — type to jump to the first match, then use <kbd>Enter</kbd> / <kbd>Shift</kbd>+<kbd>Enter</kbd>, the arrow buttons, or <kbd>Esc</kbd> to navigate and close.
- **Result list** — shows role, an excerpt, and the match in context; select a result to jump to that message. Large result sets render a bounded window around the current match while the counter and navigation still cover every match.
- **In-message highlight** — the selected occurrence is marked with the CSS Custom Highlight API without rewriting Chat's DOM.
- **Header button** — the same find bar is available from a search icon beside the Session header utilities.
- **Bilingual UI** — English and Simplified Chinese copy, following DSH's active locale.
- **No network access** — no dependencies, no telemetry, no background requests, and no storage of query text.

## Requirements

- DeepSeek Harness `0.3.0-rc.2` or a compatible `0.3.x` release.
- The built-in Web/Desktop Client UI. The plugin targets the Web Client and uses DSH's standard Slot and Shortcut services.

## Install

The plugin is not published to npm yet. Install it from a checkout:

1. Clone this repository or download it as a folder.
2. In DSH Desktop, open **Plugins → Add plugin** (Chinese UI: **插件 → 添加插件**) and choose the repository folder.
3. Open a conversation. The search button appears in the Session header, and <kbd>Ctrl</kbd>+<kbd>F</kbd> (macOS: <kbd>Command</kbd>+<kbd>F</kbd>) opens the find bar.

The plugin has no configuration. Turning it off or removing it removes both the button and the shortcut.

## Usage

1. Open a conversation and press <kbd>Ctrl</kbd>+<kbd>F</kbd> or <kbd>Command</kbd>+<kbd>F</kbd>, or click the magnifier button in the Session header.
2. Type a literal substring. Matching is case-insensitive.
3. Press <kbd>Enter</kbd>, <kbd>Down</kbd>, or the down-arrow button for the next match; press <kbd>Shift</kbd>+<kbd>Enter</kbd>, <kbd>Up</kbd>, or the up-arrow button for the previous match.
4. Click a result to jump to its message.
5. Press <kbd>Esc</kbd> or the close button to close the find bar. <kbd>Esc</kbd> also closes it after you move focus into the conversation. Press <kbd>Ctrl</kbd>+<kbd>F</kbd> again while it is open to return to the input.

Inside a code preview, <kbd>Ctrl</kbd>+<kbd>F</kbd> keeps its existing **Find in file** behavior. In a terminal, the chord is left to the terminal. The find bar targets the conversation that owns the focused input when possible; with focus outside conversations, it targets the most recently shown conversation whose header is still visible. If no such header is visible, the shortcut is left alone.

## Scope and limitations

This release intentionally searches one conversation at a time and only its loaded main prose:

- User and assistant message text is searchable. Steering messages count as user messages.
- Reasoning content, tool names, tool arguments, tool results, system prompts, and command output are not searched. Those channels are planned.
- Matching is literal and case-insensitive. Regular expressions, case-sensitive matching, whole-word matching, and channel toggles are planned.
- Only messages in the currently loaded history window are searched. When older history is not loaded, the footer says so. Loading earlier messages and searching again includes them.
- Jumping to a result uses the Chat view. If another conversation view such as Trajectory is active, switch back to Chat to see the message; when a result cannot be revealed, the find bar says so.
- Result counts and excerpts use the stored message text, so Markdown syntax is included and rendered text can differ. In-message highlighting is best-effort; the message still scrolls into view when the highlight cannot be aligned.
- <kbd>Ctrl</kbd>+<kbd>F</kbd> is a fixed DSH shortcut action, not a user-rebindable command, so it can coexist with the contextual code-preview shortcut. Keyboard shortcuts appear in DSH's shortcut reference.

## Privacy

The current-session search runs in the browser against the conversation window DSH has already loaded. It adds no Host calls, model requests, session events, analytics, or persistent storage. A future Host-backed global search is planned separately and documented in the roadmap.

## Development

Requirements: Node.js 20 or newer. There are no runtime or development dependencies.

```sh
npm test          # run the Node test suite
npm run build     # regenerate the checked-in client.js from src/
npm run check     # verify that client.js is current and syntactically valid
```

`client.js` is generated from `src/client/index.js` with a small, dependency-free bundler in `scripts/build-client.mjs`. Commit the regenerated file whenever client source changes. See [CONTRIBUTING.md](CONTRIBUTING.md) for the source conventions and test expectations.

## Project layout

| Path | Purpose |
| --- | --- |
| `index.js` | Host entry; intentionally empty in v0.1, reserved for Host-backed search. |
| `client.js` | Generated browser bundle loaded by DSH's Client module loader. |
| `src/core/search.js` | Framework-free literal matcher, snippets, and occurrence lookup. |
| `src/core/documents.js` | Extracts searchable prose from an assembled Chat snapshot. |
| `src/client/` | Find bar UI, per-Session host store, shortcut routing, highlighting, styles, copy. |
| `test/` | Node tests for the matcher, document extraction, and generated plugin registration. |
| `docs/ARCHITECTURE.md` | Data flow, extension points, and design decisions. |
| `docs/ROADMAP.md` | Planned advanced options and global search. |

## License

[MIT](LICENSE) © 2026 dsh-session-find contributors
