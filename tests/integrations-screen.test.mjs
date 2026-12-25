import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('Connections remains a separate bottom tab, opens its dedicated screen, and Actions leaves top-level navigation', async () => {
  const app = await read('src/IOSApp.tsx')
  assert.match(app, /id: 'integrations'.*label: 'Connections'/)
  assert.match(app, /tab === 'integrations'.*<IntegrationsScreen/s)
  assert.match(await read('src/ios-app.css'), /grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/)
  assert.match(app, /id: 'home'.*label: 'Chat'/)
  assert.doesNotMatch(app, /label: 'Actions'/)
})

test('provider badges use real checks and workspace limitations are explicit', async () => {
  const screen = await read('src/screens/IntegrationsScreen.tsx')
  assert.match(screen, /props\.providerStatus\.available/)
  assert.match(screen, /props\.cloudVerified === item\.id/)
  assert.match(screen, /props\.ollamaVerified/)
  assert.match(screen, /EventKit calendar integration is not implemented/)
  assert.match(screen, /No MCP client transport or server is configured/)
  assert.match(screen, /No CapCut MCP endpoint or supported editing connection is configured/)
  assert.match(await read('src/services/storage.ts'), /name: 'Claude · Anthropic'/)
})

test('integration actions route to existing provider and workspace screens', async () => {
  const screen = await read('src/screens/IntegrationsScreen.tsx')
  const app = await read('src/IOSApp.tsx')
  assert.match(screen, /props\.onModels\(\)/)
  assert.match(screen, /props\.onKnowledge\(\)/)
  assert.match(screen, /props\.onPhone\(\)/)
  assert.match(app, /onModels=\{\(\) => setTab\('settings'\)\}/)
  assert.match(app, /onPhone=\{\(\) => setTab\('phone'\)\}/)
})

test('GitHub connection status refreshes on authentication changes and app resume', async () => {
  const screen = await read('src/screens/IntegrationsScreen.tsx')
  assert.match(screen, /authClient\?\.auth\.onAuthStateChange/)
  assert.match(screen, /authSubscription\?\.unsubscribe\(\)/)
  assert.match(screen, /addEventListener\('focus',\s*onFocus\)/)
  assert.match(screen, /addEventListener\('visibilitychange',\s*onVisibility\)/)
  assert.match(screen, /removeEventListener\('visibilitychange',\s*onVisibility\)/)
})
