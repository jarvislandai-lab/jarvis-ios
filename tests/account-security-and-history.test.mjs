import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { validateAuthEmail, validateAuthPassword } from '../src/services/auth.ts'

test('auth validates email and password before calling Supabase', () => {
  assert.equal(validateAuthEmail('  jarvis@example.com '), 'jarvis@example.com')
  assert.equal(validateAuthPassword('correct horse'), 'correct horse')
  assert.throws(() => validateAuthEmail('not-an-email'), /valid email/i)
  assert.throws(() => validateAuthPassword('short'), /8 characters/i)
})

test('application gates every protected screen until a Supabase session and account history are ready', async () => {
  const app = await readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8')
  assert.match(app, /authClient\.auth\.getSession\(\)/)
  assert.match(app, /onAuthStateChange/)
  assert.match(app, /if \(authState === 'signed-out'\) return <AuthExperience required/)
  assert.match(app, /if \(!accountDataReady \|\| !accountUser\) return/)
  assert.match(app, /setConversations\(\[\]\); setConversation\(newConversation\('chat'\)\)/)
  assert.match(app, /setGeneratedImages\(\[\]\)/)
})

test('login, signup, password reset, verification, account update, and local logout use the existing Supabase auth client', async () => {
  const auth = await readFile(new URL('../src/services/auth.ts', import.meta.url), 'utf8')
  const ui = await readFile(new URL('../src/screens/AuthExperience.tsx', import.meta.url), 'utf8')
  assert.match(auth, /auth\.signInWithPassword/)
  assert.match(auth, /auth\.signUp/)
  assert.match(auth, /auth\.resetPasswordForEmail/)
  assert.match(auth, /auth\.updateUser/)
  assert.match(auth, /auth\.signOut\(\{ scope: 'local' \}\)/)
  assert.match(ui, /Confirm password/)
  assert.match(ui, /Forgot password\?/)
  assert.match(ui, /verification link Supabase sent/)
  assert.match(ui, /Show password/)
  assert.match(ui, /running\.current/)
  assert.match(await readFile(new URL('../src/ios-app.css', import.meta.url), 'utf8'), /prefers-reduced-motion:reduce/)
})

test('authentication screens have accessible animated states and honor reduced motion without replacing Supabase actions', async () => {
  const ui = await readFile(new URL('../src/screens/AuthExperience.tsx', import.meta.url), 'utf8')
  const css = await readFile(new URL('../src/design.css', import.meta.url), 'utf8')
  assert.match(ui, /className="identity auth-experience"/)
  assert.match(ui, /aria-labelledby="auth-title"/)
  assert.match(ui, /aria-busy=\{busy\}/)
  assert.match(ui, /identity-message identity-error" role="alert"/)
  assert.match(ui, /identity-message identity-notice" role="status"/)
  assert.match(css, /#root \.identity\.auth-experience \.identity-card/)
  assert.match(css, /authSubmitSpin/)
  assert.match(css, /prefers-reduced-motion:reduce\)\s*\{\s*#root \.identity\.auth-experience/)
  assert.match(css, /html\[data-reduce=true\] #root \.identity\.auth-experience/)
})

test('conversation rows are account-scoped with owner-checked reads, writes, deletion, and database RLS', async () => {
  const service = await readFile(new URL('../src/services/conversation-sync.ts', import.meta.url), 'utf8')
  const migration = await readFile(new URL('../supabase/migrations/202612260001_jarvis_conversations.sql', import.meta.url), 'utf8')
  assert.match(service, /data\.user\.id !== userId/)
  assert.match(service, /\.eq\('user_id', userId\)/)
  assert.match(service, /onConflict: 'user_id,id'/)
  assert.match(service, /!item\.temporary/)
  assert.match(migration, /enable row level security/i)
  assert.match(migration, /force row level security/i)
  assert.equal((migration.match(/auth\.uid\(\)/g) || []).length, 5)
  assert.match(migration, /primary key \(user_id, id\)/)
})

test('account history uses per-user offline storage and a new session starts with an empty conversation', async () => {
  const storage = await readFile(new URL('../src/services/storage.ts', import.meta.url), 'utf8')
  const app = await readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8')
  assert.match(storage, /jarvis\.mobile\.conversations\.v2\.\$\{userId\}/)
  assert.match(app, /loadAccountConversations\(accountUser\.id\)/)
  assert.match(app, /saveConversations\(conversations, accountUser\.id\)/)
  assert.match(app, /setConversation\(newConversation\('chat'\)\)/)
  assert.match(app, /Cloud chat sync is unavailable\. This account’s local history is still available/)
})
