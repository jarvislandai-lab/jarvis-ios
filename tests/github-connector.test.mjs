import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const browserStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
globalThis.sessionStorage ||= browserStorage
globalThis.localStorage ||= browserStorage
const vite = await createServer({ server: { middlewareMode: true, hmr: { port: 24679 } }, optimizeDeps: { noDiscovery: true, include: [], entries: [] }, appType: 'custom' })
const { createGitHubConnector } = await vite.ssrLoadModule('/src/services/github-connector.ts')
const { authClient } = await vite.ssrLoadModule('/src/services/auth.ts')
test.after(async () => { await authClient?.auth.stopAutoRefresh(); await vite.close() })

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const device = () => json({ device_code: 'device-secret-test', user_code: 'ABCD-EFGH', verification_uri: 'https://github.com/login/device', expires_in: 600, interval: 1 })
const profile = () => json({ id: 42, login: 'jarvis-test-user', html_url: 'https://github.com/jarvis-test-user' })
const dependencies = (accountId, keychain, fetcher, wait = async () => {}) => ({ clientId: 'public-client-id-for-test', native: true, accountId: async () => accountId, keychain, fetcher, wait })

test('GitHub connection performs device authorization, requests read:user, verifies the live profile, and saves in Keychain', async () => {
  const stored = new Map()
  const keychain = { get: async ({ key }) => ({ value: stored.get(key) ?? null }), set: async ({ key, value }) => stored.set(key, value), remove: async ({ key }) => stored.delete(key) }
  const requests = []
  const fetcher = async (url, options = {}) => {
    requests.push({ url, options })
    if (url.endsWith('/device/code')) return device()
    if (url.endsWith('/access_token')) return json({ access_token: 'test-token' })
    if (url.endsWith('/user')) return profile()
    throw new Error('Unexpected URL')
  }
  const connector = createGitHubConnector(dependencies('account-a', keychain, fetcher))
  let code
  const result = await connector.connect(value => { code = value })
  assert.equal(code.userCode, 'ABCD-EFGH')
  assert.equal(code.verificationUri, 'https://github.com/login/device')
  assert.equal(result.state, 'connected')
  assert.equal(result.login, 'jarvis-test-user')
  assert.match(requests[0].options.body.toString(), /scope=read%3Auser/)
  assert.equal(requests.filter(item => item.url.endsWith('/user')).length, 1)
  assert.equal(stored.get('jarvis.connector.github.account-a'), 'test-token')
  assert.equal((await connector.status()).state, 'connected')
  await connector.disconnect()
  assert.equal(stored.size, 0)
})

test('GitHub tokens remain isolated by authenticated JARVIS account', async () => {
  const stored = new Map([['jarvis.connector.github.account-a', 'token-a'], ['jarvis.connector.github.account-b', 'token-b']])
  const keychain = { get: async ({ key }) => ({ value: stored.get(key) ?? null }), set: async ({ key, value }) => stored.set(key, value), remove: async ({ key }) => stored.delete(key) }
  const fetcher = async () => profile()
  const a = createGitHubConnector(dependencies('account-a', keychain, fetcher))
  const b = createGitHubConnector(dependencies('account-b', keychain, fetcher))
  const signedOut = createGitHubConnector(dependencies(null, keychain, fetcher))
  assert.equal((await a.status()).state, 'connected')
  assert.equal((await b.status()).state, 'connected')
  assert.equal((await signedOut.status()).state, 'authentication-required')
  await b.disconnect()
  assert.equal((await b.status()).state, 'authentication-required')
  assert.equal((await a.status()).state, 'connected')
})

test('GitHub is not saved as connected when its real profile test fails', async () => {
  const stored = new Map()
  const keychain = { get: async ({ key }) => ({ value: stored.get(key) ?? null }), set: async ({ key, value }) => stored.set(key, value), remove: async ({ key }) => stored.delete(key) }
  let accessTokenReturned = false
  const fetcher = async url => {
    if (url.endsWith('/device/code')) return device()
    if (url.endsWith('/access_token')) { accessTokenReturned = true; return json({ access_token: 'test-token' }) }
    if (url.endsWith('/user')) return json({ message: 'bad credentials' }, 401)
    throw new Error('Unexpected URL')
  }
  const connector = createGitHubConnector(dependencies('account-a', keychain, fetcher))
  await assert.rejects(connector.connect(() => {}), /Reconnect GitHub/)
  assert.equal(accessTokenReturned, true)
  assert.equal(stored.size, 0)
})

test('unconfigured and non-native connection states never request credentials or claim success', async () => {
  const noRequest = async () => assert.fail('No request should be made')
  const keychain = { get: async () => ({ value: null }), set: async () => {}, remove: async () => {} }
  assert.equal((await createGitHubConnector({ ...dependencies('account-a', keychain, noRequest), clientId: '' }).status()).state, 'unavailable')
  assert.equal((await createGitHubConnector({ ...dependencies('account-a', keychain, noRequest), native: false }).status()).state, 'unavailable')
})
