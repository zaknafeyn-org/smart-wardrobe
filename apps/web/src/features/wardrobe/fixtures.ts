/** Synthetic placeholder items for shell journeys before real garments exist (phase 6). Enabled by VITE_SHELL_FIXTURES=1 only. */
export interface FixtureItem {
  id: string
  n: number
  hue: number
}
export const shellFixturesEnabled = () => import.meta.env.VITE_SHELL_FIXTURES === '1'
export const fixtureItems = (count = 60): FixtureItem[] =>
  Array.from({ length: count }, (_, i) => ({ id: `sample-${i + 1}`, n: i + 1, hue: (i * 47) % 360 }))
