import { Capacitor, registerPlugin } from '@capacitor/core'
import { authClient } from './auth'

export type GitHubConnectionStatus = { state: 'unavailable' | 'authentication-required' | 'connected' | 'needs-attention'; detail: string; login?: string; profileUrl?: string }
export type GitHubDeviceCode = { userCode: string; verificationUri: string }
type GitHubProfile = { id: number; login: string; html_url: string }
type KeychainBridge = { get(input: { key: string }): Promise<{ value?: string | null }>; set(input: { key: string; value: string }): Promise<void>; remove(input: { key: string }): Promise<void> }
const Keychain = registerPlugin<KeychainBridge>('JarvisKeychain')
const configuredClientId = (import.meta as ImportMeta & { env?: { VITE_GITHUB_CLIENT_ID?: string } }).env?.VITE_GITHUB_CLIENT_ID?.trim() || ''
const API_ROOT = 'https://api.github.com'
const DEVICE_ROOT = 'https://github.com/login/oauth'
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code'

export type GitHubConnectorDependencies = {
  clientId: string
  native: boolean
  accountId: () => Promise<string | null>
  keychain: Pick<KeychainBridge, 'get' | 'set' | 'remove'>
  fetcher?: typeof fetch
  wait?: (milliseconds: number, signal?: AbortSignal) => Promise<void>
}

function defaultWait(milliseconds: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('GitHub connection cancelled', 'AbortError'))
    const onAbort = () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); reject(new DOMException('GitHub connection cancelled', 'AbortError')) }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, milliseconds)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

function safeError(message: string): never { throw new Error(message) }

export function createGitHubConnector(deps: GitHubConnectorDependencies) {
  const fetcher = deps.fetcher || fetch
  const wait = deps.wait || defaultWait
  const tokenKey = async () => {
    const accountId = await deps.accountId()
    if (!accountId) safeError('Sign in to JARVIS before connecting GitHub.')
    return `jarvis.connector.github.${accountId}`
  }
  const headers = (token: string) => ({ Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' })
  const verify = async (token: string): Promise<GitHubProfile> => {
    let response: Response
    try { response = await fetcher(`${API_ROOT}/user`, { headers: headers(token) }) }
    catch { return safeError('GitHub could not be reached to verify this connection. Check the network and retry.') }
    if (response.status === 401) return safeError('GitHub rejected the saved authorization. Reconnect GitHub to continue.')
    if (!response.ok) return safeError(`GitHub profile verification failed with HTTP ${response.status}.`)
    const profile = await response.json() as Partial<GitHubProfile>
    if (!Number.isInteger(profile.id) || !profile.login || !profile.html_url) return safeError('GitHub returned an invalid profile response.')
    return profile as GitHubProfile
  }
  return {
    async status(): Promise<GitHubConnectionStatus> {
      if (!deps.native) return { state: 'unavailable', detail: 'GitHub connection requires the native iPhone app so its token can be stored in Keychain.' }
      if (!deps.clientId) return { state: 'unavailable', detail: 'Add the public GitHub OAuth App client ID as VITE_GITHUB_CLIENT_ID and enable Device Flow for the app.' }
      let key: string
      try { key = await tokenKey() } catch { return { state: 'authentication-required', detail: 'Sign in to JARVIS before connecting a GitHub account.' } }
      let token: string | null = null
      try { token = (await deps.keychain.get({ key })).value || null } catch { return { state: 'needs-attention', detail: 'iOS Keychain could not read the GitHub connection. Try reconnecting.' } }
      if (!token) return { state: 'authentication-required', detail: 'GitHub is ready to connect using its read-only profile permission.' }
      try { const profile = await verify(token); return { state: 'connected', detail: 'GitHub profile API test succeeded · read-only profile scope.', login: profile.login, profileUrl: profile.html_url } }
      catch (cause) { return { state: 'needs-attention', detail: cause instanceof Error ? cause.message : 'GitHub connection needs attention.' } }
    },
    async connect(onDeviceCode: (code: GitHubDeviceCode) => void, signal?: AbortSignal): Promise<GitHubConnectionStatus> {
      if (!deps.native) safeError('Connect GitHub from the native JARVIS iPhone app.')
      if (!deps.clientId) safeError('GitHub OAuth App client ID is not configured in this build.')
      const key = await tokenKey()
      let deviceResponse: Response
      try { deviceResponse = await fetcher(`${DEVICE_ROOT}/device/code`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: deps.clientId, scope: 'read:user' }), signal }) }
      catch { if (signal?.aborted) safeError('GitHub connection cancelled. No connection was saved.'); safeError('GitHub could not start device authorization. Check the network and retry.') }
      if (!deviceResponse.ok) safeError(`GitHub device authorization could not start (HTTP ${deviceResponse.status}). Check the OAuth App client ID and Device Flow setting.`)
      const device = await deviceResponse.json() as { device_code?: string; user_code?: string; verification_uri?: string; expires_in?: number; interval?: number; error?: string }
      if (!device.device_code || !device.user_code || device.verification_uri !== 'https://github.com/login/device' || !device.expires_in) safeError('GitHub returned an invalid device authorization response.')
      onDeviceCode({ userCode: device.user_code, verificationUri: device.verification_uri })
      const deadline = Date.now() + device.expires_in * 1000
      let interval = Math.max(5, device.interval || 5)
      let token: string | undefined
      while (Date.now() < deadline) {
        await wait(interval * 1000, signal)
        if (signal?.aborted) safeError('GitHub connection cancelled.')
        let response: Response
        try { response = await fetcher(`${DEVICE_ROOT}/access_token`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: deps.clientId, device_code: device.device_code, grant_type: DEVICE_GRANT }), signal }) }
        catch { if (signal?.aborted) safeError('GitHub connection cancelled. No connection was saved.'); safeError('GitHub authorization could not be reached. Check the network and retry.') }
        const result = await response.json() as { access_token?: string; error?: string }
        if (result.access_token) { token = result.access_token; break }
        if (result.error === 'authorization_pending') continue
        if (result.error === 'slow_down') { interval += 5; continue }
        if (result.error === 'access_denied') safeError('GitHub authorization was denied. No connection was saved.')
        if (result.error === 'expired_token') safeError('GitHub authorization code expired. Start the connection again.')
        safeError('GitHub did not complete device authorization. No connection was saved.')
      }
      if (!token) safeError('GitHub device authorization timed out. Start the connection again.')
      const profile = await verify(token)
      await deps.keychain.set({ key, value: token })
      return { state: 'connected', detail: 'GitHub profile API test succeeded · read-only profile scope.', login: profile.login, profileUrl: profile.html_url }
    },
    async disconnect() {
      const key = await tokenKey()
      await deps.keychain.remove({ key })
    },
  }
}

async function authenticatedAccountId() {
  if (!authClient) return null
  const { data, error } = await authClient.auth.getUser()
  return error ? null : data.user?.id || null
}

const connector = createGitHubConnector({ clientId: configuredClientId, native: Capacitor.isNativePlatform(), accountId: authenticatedAccountId, keychain: Keychain })
export const getGitHubConnectionStatus = () => connector.status()
export const connectGitHub = (onDeviceCode: (code: GitHubDeviceCode) => void, signal?: AbortSignal) => connector.connect(onDeviceCode, signal)
export const disconnectGitHub = () => connector.disconnect()
