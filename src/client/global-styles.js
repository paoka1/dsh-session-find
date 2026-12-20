/**
 * Global-search view styles.
 *
 * Every selector is scoped below `.dsf-global-view` and every color comes from
 * a DSH alias token so the view follows light, dark, and system themes.
 */
export const GLOBAL_STYLES = `
.dsf-global-view {
  flex: 1;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  padding: clamp(18px, 3.4vw, 40px) clamp(14px, 3.2vw, 40px) 48px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  box-sizing: border-box;
  scrollbar-color: var(--dsw-alias-scrollbar-bg-l2) transparent;
}
.dsf-global-view *,
.dsf-global-view *::before,
.dsf-global-view *::after {
  box-sizing: border-box;
}
.dsf-global-view button,
.dsf-global-view input,
.dsf-global-view select {
  font: inherit;
}
.dsf-global-view button {
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
}
.dsf-global-view button:disabled { cursor: default; }
.dsf-global-view :focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
.dsf-global-shell {
  width: 100%;
  max-width: 1040px;
  margin: 0 auto;
}
.dsf-global-header { margin-bottom: 18px; }
.dsf-global-title {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 22px;
  font-weight: 650;
  letter-spacing: -0.01em;
  line-height: 1.3;
}
.dsf-global-description {
  max-width: 760px;
  margin: 7px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 1.55;
}
.dsf-global-search {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dsf-global-search-row {
  display: flex;
  align-items: stretch;
  gap: 8px;
  min-width: 0;
}
.dsf-global-search-box {
  display: flex;
  flex: 1 1 260px;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 42px;
  padding: 0 8px 0 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
  transition: border-color 120ms ease, box-shadow 120ms ease;
}
.dsf-global-search-box:focus-within {
  border-color: var(--dsw-alias-state-business-primary);
  box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary);
}
.dsf-global-search-icon {
  display: inline-flex;
  flex: 0 0 auto;
  color: var(--dsw-alias-label-tertiary);
}
.dsf-global-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 40px;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.4;
}
.dsf-global-input:focus-visible { outline: none; }
.dsf-global-input::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1; }
.dsf-global-icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
}
.dsf-global-icon-button:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.dsf-global-button,
.dsf-global-search-submit,
.dsf-global-filter-button,
.dsf-global-session-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: 8px;
  white-space: nowrap;
}
.dsf-global-button {
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
  font-weight: 550;
}
.dsf-global-button:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
}
.dsf-global-button:disabled { opacity: 0.55; }
.dsf-global-search-submit {
  flex: 0 0 auto;
  min-height: 42px;
  padding: 0 18px;
  border: 0;
  background: var(--dsw-alias-state-business-primary);
  color: var(--dsw-alias-label-on-color);
  font-size: 13px;
  font-weight: 600;
}
.dsf-global-search-submit:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover);
}
.dsf-global-search-submit:disabled { opacity: 0.5; }
.dsf-global-search-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  min-width: 0;
}
.dsf-global-scopes {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.dsf-global-scope {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.dsf-global-scope:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.dsf-global-scope[aria-pressed="true"] {
  border-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-state-business-tertiary);
  color: var(--dsw-alias-state-business-primary);
}
.dsf-global-scope-dot {
  width: 6px;
  height: 6px;
  border: 1px solid currentColor;
  border-radius: 50%;
}
.dsf-global-scope[aria-pressed="true"] .dsf-global-scope-dot {
  background: currentColor;
}
.dsf-global-filters {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin-top: 16px;
  padding: 11px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsf-global-filter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  min-width: 0;
}
.dsf-global-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.dsf-global-field-label {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  white-space: nowrap;
}
.dsf-global-select {
  min-width: 150px;
  max-width: 260px;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
}
.dsf-global-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  cursor: pointer;
}
.dsf-global-check-input {
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: var(--dsw-alias-state-business-primary);
}
.dsf-global-filter-button {
  min-height: 32px;
  padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
}
.dsf-global-filter-button:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.dsf-global-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--dsw-alias-state-business-tertiary);
  color: var(--dsw-alias-state-business-primary);
  font-size: 11px;
  font-weight: 650;
  line-height: 1;
}
.dsf-global-text-button {
  min-height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.dsf-global-text-button:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.dsf-global-chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}
.dsf-global-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  min-height: 26px;
  padding: 0 3px 0 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
}
.dsf-global-chip[data-mode="include"] { border-color: var(--dsw-alias-state-business-primary); }
.dsf-global-chip[data-mode="exclude"] { border-color: var(--dsw-alias-state-warn-primary); }
.dsf-global-chip-mode {
  color: var(--dsw-alias-label-tertiary);
  font-weight: 600;
  white-space: nowrap;
}
.dsf-global-chip[data-mode="exclude"] .dsf-global-chip-mode { color: var(--dsw-alias-state-warn-label); }
.dsf-global-chip-title {
  max-width: 210px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-primary);
}
.dsf-global-chip-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
}
.dsf-global-chip-remove:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dsf-global-session-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding-top: 9px;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsf-global-picker-help {
  margin: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  line-height: 1.45;
}
.dsf-global-session-picker-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.dsf-global-session-search {
  display: flex;
  flex: 1 1 220px;
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 32px;
  padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-tertiary);
}
.dsf-global-session-search:focus-within { border-color: var(--dsw-alias-state-business-primary); }
.dsf-global-session-search-input {
  flex: 1 1 auto;
  min-width: 0;
  height: 30px;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12.5px;
}
.dsf-global-session-search-input::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1; }
.dsf-global-session-list {
  max-height: 260px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  scrollbar-color: var(--dsw-alias-scrollbar-bg-l2) transparent;
}
.dsf-global-session-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  padding: 7px 2px;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
}
.dsf-global-session-row:first-child { border-top: 0; }
.dsf-global-session-copy {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.dsf-global-session-title-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.dsf-global-session-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 550;
}
.dsf-global-session-sub {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
}
.dsf-global-session-actions {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
}
.dsf-global-session-action {
  min-height: 28px;
  padding: 0 7px;
  border: 1px solid var(--dsw-alias-border-l2);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11.5px;
}
.dsf-global-session-action[data-action="include"][aria-pressed="true"] {
  border-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-state-business-tertiary);
  color: var(--dsw-alias-state-business-primary);
}
.dsf-global-session-action[data-action="exclude"][aria-pressed="true"] {
  border-color: var(--dsw-alias-state-warn-primary);
  background: var(--dsw-alias-state-warn-tertiary);
  color: var(--dsw-alias-state-warn-label);
}
.dsf-global-picker-empty { padding: 8px 2px 3px; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.dsf-global-results {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  margin-top: 18px;
}
.dsf-global-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 10px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
}
.dsf-global-summary-more { color: var(--dsw-alias-label-tertiary); }
.dsf-global-groups {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.dsf-global-group {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsf-global-group-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  padding: 12px 14px 10px;
}
.dsf-global-group-copy { flex: 1 1 auto; min-width: 0; }
.dsf-global-group-title {
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
}
.dsf-global-group-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 4px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 1.4;
}
.dsf-global-group-meta > span { overflow-wrap: anywhere; }
.dsf-global-group-sep { color: var(--dsw-alias-label-tertiary); }
.dsf-global-group-note {
  margin: 0;
  padding: 0 14px 10px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 1.45;
}
.dsf-global-group-note.dsf-global-archived-note { color: var(--dsw-alias-state-warn-label); }
.dsf-global-matches {
  margin: 0;
  padding: 0;
  overflow: hidden;
  list-style: none;
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.dsf-global-matches > li { border-top: 0.5px solid var(--dsw-alias-border-l1); }
.dsf-global-matches > li:first-child { border-top: 0; }
.dsf-global-match {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  min-width: 0;
  padding: 10px 14px;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  font-size: 13px;
  line-height: 1.5;
}
.dsf-global-match:hover:not([aria-disabled="true"]) { background: var(--dsw-alias-interactive-bg-hover); }
.dsf-global-match[aria-disabled="true"] { cursor: not-allowed; opacity: 0.78; }
.dsf-global-match-kind {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  margin-top: 1px;
  padding: 1px 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.4;
  white-space: nowrap;
}
.dsf-global-match-kind[data-channel="tool"] {
  border-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-state-business-tertiary);
  color: var(--dsw-alias-state-business-primary);
}
.dsf-global-snippet {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--dsw-alias-label-secondary);
}
.dsf-global-opening {
  flex: 0 0 auto;
  margin-top: 1px;
  color: var(--dsw-alias-state-business-primary);
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}
.dsf-global-badge {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  padding: 1px 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1.45;
}
.dsf-global-badge-archived {
  border-color: transparent;
  background: var(--dsw-alias-state-warn-tertiary);
  color: var(--dsw-alias-state-warn-label);
}
.dsf-global-state {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 12px;
  min-width: 0;
  padding: 18px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsf-global-state-icon {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  min-height: 22px;
  color: var(--dsw-alias-label-tertiary);
}
.dsf-global-state[data-tone="error"] .dsf-global-state-icon { color: var(--dsw-alias-state-error-primary); }
.dsf-global-state-body {
  display: flex;
  flex: 1 1 220px;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.dsf-global-state-title {
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
}
.dsf-global-state-copy {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  line-height: 1.5;
}
.dsf-global-state-actions {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.dsf-global-alert {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-left: 3px solid var(--dsw-alias-state-error-primary);
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  line-height: 1.5;
}
.dsf-global-alert-icon {
  display: inline-flex;
  flex: 0 0 auto;
  margin-top: 1px;
  color: var(--dsw-alias-state-error-primary);
}
.dsf-global-alert-copy { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.dsf-global-more {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 9px;
  padding: 3px 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
}
.dsf-global-more-status {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.dsf-global-spinner {
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  border: 2px solid var(--dsw-alias-border-l2);
  border-top-color: var(--dsw-alias-state-business-primary);
  border-radius: 50%;
  animation: dsf-global-spin 0.8s linear infinite;
}
@keyframes dsf-global-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .dsf-global-spinner { animation: none; }
  .dsf-global-search-box { transition: none; }
}
.dsf-global-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
@media (max-width: 720px) {
  .dsf-global-view { padding: 16px 12px 32px; }
  .dsf-global-title { font-size: 19px; }
  .dsf-global-search-row { flex-wrap: wrap; }
  .dsf-global-search-box { flex-basis: 100%; }
  .dsf-global-search-submit { width: 100%; }
  .dsf-global-field { flex: 1 1 100%; }
  .dsf-global-select { flex: 1 1 auto; max-width: none; min-width: 0; }
  .dsf-global-state-actions { flex: 1 1 100%; }
  .dsf-global-session-row { align-items: flex-start; flex-wrap: wrap; }
  .dsf-global-session-actions { flex: 1 1 100%; justify-content: flex-end; }
}
`.trim()
