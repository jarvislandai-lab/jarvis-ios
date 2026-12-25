import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'vite'

const browserStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
globalThis.sessionStorage ||= browserStorage
globalThis.localStorage ||= browserStorage
const vite = await createServer({ server: { middlewareMode: true, hmr: { port: 24680 } }, optimizeDeps: { noDiscovery: true, include: [], entries: [] }, appType: 'custom' })
const { quotaRpcErrorMessage } = await vite.ssrLoadModule('/src/services/image-quota.ts')
const { authClient } = await vite.ssrLoadModule('/src/services/auth.ts')
test.after(async () => { await authClient?.auth.stopAutoRefresh(); await vite.close() })

test('missing deployed RPCs give deployment guidance and never downgrade to local quota', () => {
  const message = quotaRpcErrorMessage('PGRST202')
  assert.match(message, /202612250001_image_generation_quota\.sql/)
  assert.match(message, /schema cache/)
  assert.doesNotMatch(message, /generate locally|offline quota/i)
})

test('quota errors are safe and distinguish authorization failures', () => {
  assert.match(quotaRpcErrorMessage('42501'), /authenticated image-quota request/)
  assert.match(quotaRpcErrorMessage('XX000'), /No image was requested/)
  assert.doesNotMatch(quotaRpcErrorMessage('XX000'), /token|secret|key=/i)
})

test('migration fixes the lifetime limit at three by default and serializes authenticated account requests', async () => {
  const sql = await readFile(new URL('../supabase/migrations/202612250001_image_generation_quota.sql', import.meta.url), 'utf8')
  assert.match(sql, /max_images integer not null default 3/)
  assert.match(sql, /v_user uuid := auth\.uid\(\)/)
  assert.match(sql, /from public\.jarvis_image_quota q where q\.user_id = v_user for update/i)
  assert.match(sql, /v_used \+ v_reserved >= v_max/)
  assert.match(sql, /grant execute on function public\.jarvis_reserve_image_generation\(uuid\) to authenticated/i)
  assert.doesNotMatch(sql, /grant .*service_role/i)
})
