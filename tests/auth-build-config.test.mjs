import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')

test('iOS Actions build passes Supabase configuration without exposing values', () => {
  const workflow = read('.github/workflows/ios-unsigned.yml')
  assert.match(workflow, /VITE_SUPABASE_URL:\s*\$\{\{\s*vars\.VITE_SUPABASE_URL\s*\}\}/)
  assert.match(workflow, /VITE_SUPABASE_ANON_KEY:\s*\$\{\{\s*secrets\.VITE_SUPABASE_ANON_KEY\s*\}\}/)
  assert.match(workflow, /VITE_GITHUB_CLIENT_ID:\s*\$\{\{\s*vars\.VITE_GITHUB_CLIENT_ID\s*\}\}/)
  assert.doesNotMatch(workflow, /VITE_SUPABASE_(?:URL|ANON_KEY):\s*https?:\/\/|VITE_SUPABASE_ANON_KEY:\s*sb_/)
})

test('iOS build validates mode-specific Supabase config and syncs the latest dist', () => {
  const packageJson = JSON.parse(read('package.json'))
  const build = packageJson.scripts['build:ios']
  assert.ok(build.indexOf('vite build --mode ios') >= 0)
  assert.ok(build.indexOf('node scripts/assert-build.mjs') > build.indexOf('vite build --mode ios'))
  assert.ok(build.indexOf('npx cap sync ios') > build.indexOf('node scripts/assert-build.mjs'))

  const assertion = read('scripts/assert-build.mjs')
  assert.match(assertion, /loadEnv\('ios', root, 'VITE_'\)/)
  assert.match(assertion, /env\.VITE_SUPABASE_URL/)
  assert.match(assertion, /env\.VITE_SUPABASE_ANON_KEY/)
  assert.match(assertion, /js\.includes\(supabaseUrl\)/)
  assert.match(assertion, /js\.includes\(supabaseAnonKey\)/)
})
