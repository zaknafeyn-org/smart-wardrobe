/** Experiments are off unless this browser opted in: `localStorage.setItem('sw.experiment.localCutout', 'on')`. */
export const LOCAL_CUTOUT_KEY = 'sw.experiment.localCutout'
export function localCutoutEnabled(): boolean {
  try {
    return localStorage.getItem(LOCAL_CUTOUT_KEY) === 'on'
  } catch {
    return false // storage blocked: stay off
  }
}
