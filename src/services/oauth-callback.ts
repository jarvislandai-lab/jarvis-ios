export type OAuthCallbackResult =
  | { status: 'success' }
  | { status: 'cancelled'; message: string }
  | { status: 'error'; message: string }
  | { status: 'ignored' }

export type OAuthCallbackDependencies = {
  redirectUrl: string
  exchangeCode: (code: string) => Promise<void>
  closeBrowser?: () => Promise<void>
  onResult?: (result: OAuthCallbackResult) => void
}

/** Validates an app callback, single-flights duplicate URL deliveries, then exchanges the PKCE code. */
export function createOAuthCallbackProcessor(dependencies: OAuthCallbackDependencies) {
  const target = new URL(dependencies.redirectUrl)
  const inFlight = new Map<string, Promise<OAuthCallbackResult>>()
  const processed = new Set<string>()
  const processedOrder: string[] = []

  const fingerprint = async (value: string) => {
    const bytes = new TextEncoder().encode(value)
    const digest = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  }
  const matchesTarget = (candidate: URL) => candidate.protocol === target.protocol && candidate.hostname === target.hostname && candidate.pathname.replace(/\/$/, '') === target.pathname.replace(/\/$/, '')
  const notify = (result: OAuthCallbackResult) => { dependencies.onResult?.(result); return result }
  const closeBrowser = async () => { try { await dependencies.closeBrowser?.() } catch { /* Browser can already be closed by iOS. */ } }
  const remember = (id: string) => {
    processed.add(id); processedOrder.push(id)
    if (processedOrder.length > 64) processed.delete(processedOrder.shift()!)
  }

  return async function processOAuthCallback(rawUrl: string): Promise<OAuthCallbackResult> {
    let callback: URL
    try { callback = new URL(rawUrl) } catch { return { status: 'ignored' } }
    if (!matchesTarget(callback)) return { status: 'ignored' }

    const error = callback.searchParams.get('error')
    if (error) {
      const id = await fingerprint(callback.href)
      if (processed.has(id)) return { status: 'ignored' }
      remember(id)
      const result = error === 'access_denied'
        ? { status: 'cancelled' as const, message: 'Sign-in was canceled.' }
        : { status: 'error' as const, message: 'The identity provider could not complete sign-in.' }
      await closeBrowser()
      notify(result)
      return result
    }

    const code = callback.searchParams.get('code')
    if (!code) {
      const id = await fingerprint(callback.href)
      if (processed.has(id)) return { status: 'ignored' }
      remember(id)
      await closeBrowser()
      const result = { status: 'error' as const, message: 'The authentication callback did not include a PKCE code.' }
      notify(result)
      return result
    }

    const id = await fingerprint(code)
    if (processed.has(id)) return { status: 'ignored' }
    const existing = inFlight.get(id)
    if (existing) return existing

    const task = (async (): Promise<OAuthCallbackResult> => {
      try {
        await dependencies.exchangeCode(code)
        remember(id)
        await closeBrowser()
        return notify({ status: 'success' })
      } catch {
        // Keep the callback retryable if the network or PKCE exchange failed.
        await closeBrowser()
        return notify({ status: 'error', message: 'Sign-in could not be completed. Check your connection and try again.' })
      } finally { inFlight.delete(id) }
    })()
    inFlight.set(id, task)
    return task
  }
}
