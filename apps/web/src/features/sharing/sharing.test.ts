import { describe, expect, it } from 'vitest'
import { secretFromHash } from './use-public-share'
import { DEFAULT_SHARE_FIELDS, FRESH, linkUrl, SHARE_FIELDS } from './use-share-links'

const secret = 'A'.repeat(43)

describe('reading the secret from the address', () => {
  it('accepts exactly 43 url-safe characters after the #', () => {
    expect(secretFromHash(`#${secret}`)).toBe(secret)
    expect(secretFromHash(secret)).toBe(secret)
    for (const bad of [
      '',
      '#',
      '#short',
      `#${secret}x`,
      `#${secret.slice(1)}=`,
      `#${'a/'.repeat(21)}a`,
      '#../../etc',
    ])
      expect(secretFromHash(bad)).toBeNull()
  })
})

describe('the address of a link', () => {
  it('puts the secret after the # so no server or referrer receives it', () => {
    const url = linkUrl('https://wardrobe.example', secret)
    expect(url).toBe(`https://wardrobe.example/share#${secret}`)
    expect(new URL(url).search).toBe('')
    expect(new URL(url).pathname).toBe('/share')
  })
})

describe('the defaults of a new link', () => {
  it('show the picture, the name and the description only, and no download button', () => {
    expect(FRESH).toEqual({ fields: ['name', 'description'], expiry: 'never', allowDownload: false })
    expect([...DEFAULT_SHARE_FIELDS].every((f) => SHARE_FIELDS.includes(f))).toBe(true)
    expect(SHARE_FIELDS).toHaveLength(9)
  })
})
