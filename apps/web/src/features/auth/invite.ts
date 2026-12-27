const KEY = 'sw.invite'

/** Moves ?invite= from the URL into tab-scoped storage so it survives the OAuth redirect without staying in history. */
export function captureInvite(loc: Location = window.location, history: History = window.history): void {
  const params = new URLSearchParams(loc.search)
  const token = params.get('invite')
  if (!token) return
  try {
    sessionStorage.setItem(KEY, token)
  } catch {
    /* ignore */
  }
  params.delete('invite')
  const qs = params.toString()
  history.replaceState(history.state, '', loc.pathname + (qs ? `?${qs}` : '') + loc.hash)
}

/** Returns the stored token and erases it, whether or not redemption later succeeds. */
export function takeInvite(): string | undefined {
  try {
    const t = sessionStorage.getItem(KEY) ?? undefined
    sessionStorage.removeItem(KEY)
    return t
  } catch {
    return undefined
  }
}
