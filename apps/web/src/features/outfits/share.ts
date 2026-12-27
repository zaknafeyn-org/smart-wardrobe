export type ShareOutcome = 'shared' | 'cancelled' | 'downloaded'

interface NavLike {
  canShare?: (data: { files: File[] }) => boolean
  share?: (data: { files: File[]; title?: string }) => Promise<void>
}
export const canShareFile = (file: File, nav: NavLike = navigator as NavLike): boolean =>
  typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })

export function download(file: File, doc: Document = document): void {
  const url = URL.createObjectURL(file)
  const a = doc.createElement('a')
  a.href = url
  a.download = file.name
  doc.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * Call this directly from a click handler, with an already prepared file: iOS rejects `share` once the user
 * activation has been spent on slow work. The member dismissing the sheet is not an error; a refusal or missing
 * support falls back to a download.
 */
export async function shareOrDownload(
  file: File,
  nav: NavLike = navigator as NavLike,
  save: (f: File) => void = download,
): Promise<ShareOutcome> {
  if (canShareFile(file, nav)) {
    try {
      await nav.share!({ files: [file], title: file.name })
      return 'shared'
    } catch (e) {
      if ((e as { name?: string }).name === 'AbortError') return 'cancelled'
    }
  }
  save(file)
  return 'downloaded'
}
