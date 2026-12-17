# Contributing

Thanks for helping improve Session find. The project is small on purpose; focused issues and pull requests are welcome.

## Development setup

- Node.js 20 or newer.
- No package install is required: the plugin has no runtime or development dependencies.
- A running DeepSeek Harness Web/Desktop Client is only needed for manual UI checks.

```sh
npm test
npm run check
```

To change client code, edit `src/client/` or `src/core/`, then run:

```sh
npm run build
npm run check
```

Commit the regenerated `client.js`. A review that changes source without updating the artifact will fail `npm run check`.

## Source conventions

- Use two-space indentation, no semicolons, and single quotes, matching the existing source.
- Keep `src/core/` free of React, DSH, and DOM imports. It must stay usable by a future Host-backed search.
- Keep user-visible Client text in both `en` and `zh` dictionaries (`src/client/locales.js`) and both metadata locales (`locale/`).
- Prefix global CSS classes with `dsf-`. Use `--dsw-alias-*` theme tokens for colors and surfaces; shared elevation tokens such as `--dsw-elevation-prominent` are acceptable for shadows.
- Do not import DSH Client packages at runtime. Use Slot standard props, injected faces, and declared Cordis services such as the standard Sessions service for older history.
- Client source must stay inside the bundler subset described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): React and relative imports, named exports, no default exports, no circular imports.
- New shortcut or slot behavior should be exercised by `test/plugin.test.mjs` with the minimal Context harness rather than by adding browser-only test dependencies.
- Channel extraction changes should add pure tests in `test/channels.test.mjs`. Navigation changes should keep using Chat's rendered markers; do not add DOM emulation for fold reveal, which is checked manually in a live Client.

## Pull requests

1. Explain the user-visible need and what changed.
2. Add or update tests for pure behavior and registration/shortcut routing.
3. Run `npm test` and `npm run check`.
4. Describe manual UI checks you performed (theme, locale, keyboard, and code-preview handoff) and what remains unverified.

If a change touches storage, network access, or message content handling, call that out explicitly. The current release must remain local-only and read-only with respect to Session data; it may ask DSH's standard Session loader for existing older history.

## Reporting issues

Please include:

- DSH version and whether you use Desktop or Web;
- the UI locale and theme;
- steps to reproduce, expected behavior, and actual behavior;
- for search failures, whether the conversation view was Chat or another view, and whether older history was loaded.

Do not paste private conversation content into a public issue. Describe the message shape or use a minimal synthetic example.
