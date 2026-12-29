import type { PALETTE } from './use-items'

/** How each common color is drawn. The type requires an entry for every palette key. */
export const paletteSwatches: Record<(typeof PALETTE)[number], string> = {
  black: '#111111',
  white: '#ffffff',
  grey: '#8a8a8a',
  beige: '#dcc9a6',
  brown: '#7a4a28',
  red: '#d0282e',
  orange: '#f07c1b',
  yellow: '#f5d328',
  green: '#2e8b47',
  blue: '#2f74d0',
  navy: '#1c2a56',
  purple: '#7b3fa0',
  pink: '#ec7fa9',
  multicolor: 'conic-gradient(#d0282e, #f5d328, #2e8b47, #2f74d0, #7b3fa0, #d0282e)',
}
