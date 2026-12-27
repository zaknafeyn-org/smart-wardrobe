import { frameFor } from '@smart-wardrobe/domain'
import { describe, expect, it, vi } from 'vitest'
import { backdropFor, exportSize, extensionFor } from './export'
import { canShareFile, shareOrDownload } from './share'

describe('export parameters', () => {
  it('paints the background when there is one, a white matte for JPEG only when there is not', () => {
    expect(backdropFor('image/png', '#336699')).toBe('#336699')
    expect(backdropFor('image/jpeg', '#336699')).toBe('#336699') // not overwritten by the matte
    expect(backdropFor('image/png', null)).toBeNull()
    expect(backdropFor('image/jpeg', null)).toBe('#ffffff')
  })
  it('sizes every ratio to the same long side without stretching', () => {
    expect(exportSize(frameFor('4:5'))).toMatchObject({ w: 1638, h: 2048 })
    expect(exportSize(frameFor('1:1'))).toMatchObject({ w: 2048, h: 2048 })
    expect(exportSize(frameFor('5:4'))).toMatchObject({ w: 2048, h: 1638 })
    expect(exportSize(frameFor('4:5'), 1000)).toMatchObject({ w: 800, h: 1000 })
  })
  it('names files by type', () => {
    expect([extensionFor('image/png'), extensionFor('image/jpeg')]).toEqual(['png', 'jpg'])
  })
})

const file = new File([new Uint8Array([1])], 'outfit.png', { type: 'image/png' })
describe('sharing', () => {
  it('shares when the browser can, from the prepared file', async () => {
    const share = vi.fn(async () => undefined)
    const save = vi.fn()
    expect(await shareOrDownload(file, { canShare: () => true, share }, save)).toBe('shared')
    expect(share).toHaveBeenCalledWith({ files: [file], title: 'outfit.png' })
    expect(save).not.toHaveBeenCalled()
  })
  it('downloads when sharing is missing, cannot take files, or is refused', async () => {
    const save = vi.fn()
    expect(await shareOrDownload(file, {}, save)).toBe('downloaded')
    expect(await shareOrDownload(file, { canShare: () => false, share: async () => undefined }, save)).toBe(
      'downloaded',
    )
    const refused = Object.assign(new Error('no activation'), { name: 'NotAllowedError' })
    expect(
      await shareOrDownload(file, { canShare: () => true, share: async () => Promise.reject(refused) }, save),
    ).toBe('downloaded')
    expect(
      await shareOrDownload(
        file,
        { canShare: () => true, share: async () => Promise.reject(new Error('boom')) },
        save,
      ),
    ).toBe('downloaded')
    expect(save).toHaveBeenCalledTimes(4)
  })
  it('a dismissed share sheet is neither an error nor a download', async () => {
    const save = vi.fn()
    const abort = Object.assign(new Error('x'), { name: 'AbortError' })
    expect(
      await shareOrDownload(file, { canShare: () => true, share: async () => Promise.reject(abort) }, save),
    ).toBe('cancelled')
    expect(save).not.toHaveBeenCalled()
  })
  it('reports whether files can be shared at all', () => {
    expect(canShareFile(file, {})).toBe(false)
    expect(canShareFile(file, { share: async () => undefined })).toBe(false)
    expect(canShareFile(file, { canShare: () => true, share: async () => undefined })).toBe(true)
  })
})
