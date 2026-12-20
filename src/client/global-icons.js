/**
 * Small stroke icons for the global-search panel and its sidebar entry.
 *
 * `GlobalSearchIcon` intentionally accepts the sidebar's size and active props
 * as well as its use as an ordinary inline icon.
 */
import React from 'react'

const h = React.createElement

/**
 * Search icon used by the sidebar panel list and the search form.
 * @param props - optional size and sidebar active flag.
 * @returns magnifier SVG.
 */
export function GlobalSearchIcon({ size = 16 } = {}) {
  return h(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      focusable: 'false',
      style: { display: 'block' },
    },
    h('circle', { cx: 10.5, cy: 10.5, r: 6.25 }),
    h('path', { d: 'm15.2 15.2 4.8 4.8' }),
  )
}

/**
 * Close or clear glyph.
 * @param props - optional size.
 * @returns cross SVG.
 */
export function CloseGlyph({ size = 16 } = {}) {
  return h(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      focusable: 'false',
    },
    h('path', { d: 'M6 6l12 12M18 6 6 18' }),
  )
}

/**
 * Disclosure chevron.
 * @param props - direction and optional size.
 * @returns chevron SVG.
 */
export function ChevronGlyph({ direction = 'down', size = 16 } = {}) {
  return h(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      focusable: 'false',
    },
    h('path', { d: direction === 'up' ? 'm6 14 6-6 6 6' : 'm6 10 6 6 6-6' }),
  )
}

/**
 * Error or warning notice glyph.
 * @param props - optional size.
 * @returns circled exclamation SVG.
 */
export function NoticeGlyph({ size = 18 } = {}) {
  return h(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': true,
      focusable: 'false',
    },
    h('circle', { cx: 12, cy: 12, r: 8 }),
    h('path', { d: 'M12 7.5v5.2' }),
    h('circle', { cx: 12, cy: 16.5, r: 0.8, fill: 'currentColor', stroke: 'none' }),
  )
}
