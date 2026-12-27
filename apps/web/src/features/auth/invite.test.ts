import { beforeEach, describe, expect, it } from 'vitest'
import { captureInvite, takeInvite } from './invite'

describe('invitation carry-through', () => {
  beforeEach(() => sessionStorage.clear())
  it('moves the token to session storage and strips it from the URL, keeping other params and hash', () => {
    const calls: string[] = []
    const loc = { search: '?invite=abc123&x=1', pathname: '/p', hash: '#h' } as Location
    captureInvite(loc, {
      state: null,
      replaceState: (_s: unknown, _t: string, url: string) => calls.push(url),
    } as unknown as History)
    expect(calls).toEqual(['/p?x=1#h'])
    expect(takeInvite()).toBe('abc123')
  })
  it('erases the token once taken', () => {
    sessionStorage.setItem('sw.invite', 't')
    expect(takeInvite()).toBe('t')
    expect(takeInvite()).toBeUndefined()
  })
  it('does nothing without a token', () => {
    const calls: string[] = []
    captureInvite(
      { search: '?x=1', pathname: '/', hash: '' } as Location,
      { replaceState: (...a: unknown[]) => calls.push(String(a[2])) } as unknown as History,
    )
    expect(calls).toEqual([])
    expect(takeInvite()).toBeUndefined()
  })
})
