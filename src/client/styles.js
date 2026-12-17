/**
 * Styles for the header trigger and the portaled find panel.
 *
 * Every class is prefixed with `dsf-` because client stylesheets are global.
 * Surfaces use DSH's raised-layer and interactive tokens: the panel is white in
 * the light palette and follows DSH's dark palette when the theme switches.
 * Hover states use the translucent interactive token so they stay visible on
 * both surfaces. The shadow uses the shared prominent-elevation token.
 */
export const FIND_STYLES = `
.dsf-trigger {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 28px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}

.dsf-trigger:focus-visible {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

@media (hover: hover) {
  .dsf-trigger:hover {
    color: var(--dsw-alias-label-primary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsf-panel {
  position: fixed;
  z-index: 100;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: min(480px, calc(100vw - 16px));
  container-type: inline-size;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.4;
  box-shadow: var(--dsw-elevation-prominent, 0 8px 24px color-mix(in srgb, var(--dsw-alias-label-primary) 14%, transparent));
}

.dsf-search-row {
  display: flex;
  flex: none;
  align-items: center;
  gap: 2px;
  padding: 7px 7px 7px 10px;
}

.dsf-input {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 4px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  outline: none;
}

.dsf-input::placeholder {
  color: var(--dsw-alias-label-secondary);
  opacity: 0.78;
}

.dsf-input:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsf-count-placeholder {
  flex: none;
  min-width: 44px;
  height: 28px;
}

.dsf-options {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 1px;
}

.dsf-option-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
}

.dsf-option-button:focus-visible {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 0;
}

@media (hover: hover) {
  .dsf-option-button:hover {
    color: var(--dsw-alias-label-primary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsf-option-button[aria-pressed='true'] {
  color: var(--dsw-alias-state-business-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
}

@media (hover: hover) {
  .dsf-option-button[aria-pressed='true']:hover {
    background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 20%, transparent);
  }
}

.dsf-option-button[data-invalid='true'],
.dsf-option-button[data-invalid='true']:hover {
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
}

.dsf-option-glyph {
  display: inline-block;
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.02em;
  pointer-events: none;
}

.dsf-option-word {
  text-decoration-line: underline;
  text-decoration-thickness: 1.3px;
  text-underline-offset: 2px;
}

.dsf-option-regex {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  letter-spacing: -0.08em;
}

.dsf-results-toggle {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 2px;
  box-sizing: border-box;
  min-width: 44px;
  height: 28px;
  padding: 0 5px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  white-space: nowrap;
}

.dsf-results-toggle:focus-visible {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 0;
}

.dsf-results-toggle[aria-expanded='true'] {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}

@media (hover: hover) {
  .dsf-results-toggle:hover {
    color: var(--dsw-alias-label-primary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsf-results-toggle svg {
  flex: none;
}

.dsf-scope-toggle {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 1px;
  height: 28px;
  padding: 0 5px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  line-height: 16px;
}

.dsf-scope-toggle:focus-visible {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 0;
}

.dsf-scope-toggle[aria-expanded='true'] {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}

.dsf-scope-toggle[data-active='true'] {
  color: var(--dsw-alias-state-business-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent);
}

@media (hover: hover) {
  .dsf-scope-toggle:hover {
    color: var(--dsw-alias-label-primary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsf-scope-toggle svg {
  flex: none;
}

.dsf-icon-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}

.dsf-icon-button:focus-visible {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 0;
}

.dsf-icon-button:disabled {
  opacity: 0.38;
  cursor: default;
}

@media (hover: hover) {
  .dsf-icon-button:not(:disabled):hover {
    color: var(--dsw-alias-label-primary);
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsf-results {
  flex: 0 1 auto;
  min-height: 0;
  max-height: min(42vh, 420px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 4px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}

.dsf-scope {
  flex: 0 1 auto;
  min-height: 0;
  max-height: min(40vh, 260px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 6px 6px 8px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
}

.dsf-scope-title {
  padding: 1px 5px 4px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}

.dsf-scope-option {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 5px;
  border-radius: 6px;
  cursor: pointer;
}

@media (hover: hover) {
  .dsf-scope-option:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsf-scope-checkbox {
  flex: none;
  margin: 2px 0 0;
  accent-color: var(--dsw-alias-state-business-primary);
}

.dsf-scope-checkbox:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}

.dsf-scope-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.dsf-scope-name {
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-weight: 500;
  line-height: 16px;
}

.dsf-scope-description {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 15px;
}

.dsf-scope-reset {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  margin: 2px 5px 0;
  padding: 0 2px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--dsw-alias-state-business-primary);
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.dsf-scope-reset:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

.dsf-empty {
  padding: 10px 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}

.dsf-notice {
  flex: none;
  padding: 7px 10px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 17px;
}

.dsf-notice-error {
  color: var(--dsw-alias-state-error-primary);
}

.dsf-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.dsf-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.dsf-result {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  box-sizing: border-box;
  width: 100%;
  padding: 7px 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.dsf-result:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: -2px;
}

@media (hover: hover) {
  .dsf-result:hover:not(.dsf-result-current) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

.dsf-result-current,
.dsf-result-current:hover {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent);
  box-shadow: inset 2px 0 0 var(--dsw-alias-state-business-primary);
}

.dsf-channel {
  display: inline-flex;
  flex: none;
  align-items: center;
  padding: 1px 5px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
  color: var(--dsw-alias-state-business-primary);
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  white-space: nowrap;
}

.dsf-role {
  flex: none;
  max-width: 130px;
  overflow: hidden;
  padding: 1px 6px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.dsf-snippet {
  display: -webkit-box;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  line-height: 19px;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
}

.dsf-snippet mark {
  padding: 0 1px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 24%, transparent);
  color: inherit;
}

.dsf-footer {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 10px;
  padding: 6px 10px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
}

.dsf-footer-action {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  margin-inline-start: 2px;
  padding: 0 4px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--dsw-alias-state-business-primary);
  font: inherit;
  line-height: inherit;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.dsf-footer-action:focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

@media (hover: hover) {
  .dsf-footer-action:hover {
    text-decoration-thickness: 2px;
  }
}

@container (max-width: 440px) {
  .dsf-search-row {
    flex-wrap: wrap;
    row-gap: 4px;
  }

  .dsf-input {
    flex: 1 1 100%;
  }
}
`
