/**
 * Host half of dsh-session-find.
 *
 * The current-session find UI is entirely client-side: the browser already has
 * the loaded conversation window, and searching it there keeps keystrokes and
 * message text on the machine. This empty Host entry keeps the bundle
 * installable and leaves room for the Host-backed global search planned in
 * docs/ROADMAP.md.
 */
export function apply() {}
