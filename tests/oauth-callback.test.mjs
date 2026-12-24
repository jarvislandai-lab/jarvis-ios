import test from 'node:test'
import assert from 'node:assert/strict'
import { createOAuthCallbackProcessor } from '../src/services/oauth-callback.ts'

const callback = 'com.jarvisdots.mobile://auth/callback'

test('OAuth callback exchanges the PKCE code once and ignores duplicate warm delivery', async () => {
  const exchanged = []
  const events = []
  const process = createOAuthCallbackProcessor({
    redirectUrl: callback,
    exchangeCode: async code => { exchanged.push(code) },
    onResult: result => events.push(result),
  })
  const url = `${callback}?code=one-time-code`

  assert.deepEqual(await process(url), { status: 'success' })
  assert.deepEqual(await process(url), { status: 'ignored' })
  assert.deepEqual(exchanged, ['one-time-code'])
  assert.deepEqual(events, [{ status: 'success' }])
  assert.equal(JSON.stringify(events).includes('one-time-code'), false)
})

test('concurrent cold and warm callback deliveries share one PKCE exchange', async () => {
  let calls = 0
  let release
  let signalStarted
  const started = new Promise(resolve => { signalStarted = resolve })
  const process = createOAuthCallbackProcessor({
    redirectUrl: callback,
    exchangeCode: async () => { calls++; signalStarted(); await new Promise(resolve => { release = resolve }) },
  })
  const url = `${callback}?code=concurrent-code`
  const first = process(url)
  await started
  const second = process(url)
  release()
  const outcomes = [(await first).status, (await second).status]
  assert.ok(outcomes.every(status => status === 'success' || status === 'ignored'))
  assert.equal(calls, 1)
})

test('callback validation ignores unrelated links and handles provider cancellation without exchanging', async () => {
  const exchanged = []
  const events = []
  let browserCloses = 0
  const process = createOAuthCallbackProcessor({
    redirectUrl: callback,
    exchangeCode: async code => { exchanged.push(code) },
    closeBrowser: async () => { browserCloses++ },
    onResult: result => events.push(result),
  })

  assert.deepEqual(await process('com.jarvisdots.mobile://settings?code=wrong-route'), { status: 'ignored' })
  assert.deepEqual(await process(`${callback}?error=access_denied&error_description=User%20cancelled`), { status: 'cancelled', message: 'Sign-in was canceled.' })
  assert.deepEqual(await process(`${callback}?error=access_denied&error_description=User%20cancelled`), { status: 'ignored' })
  assert.deepEqual(exchanged, [])
  assert.equal(browserCloses, 1)
  assert.equal(JSON.stringify(events).includes('User cancelled'), false)
})

test('failed PKCE exchange returns a safe error and permits delivery retry', async () => {
  let attempts = 0
  const process = createOAuthCallbackProcessor({
    redirectUrl: callback,
    exchangeCode: async () => { if (++attempts === 1) throw new Error('secret provider detail') },
  })
  const url = `${callback}?code=retry-code`
  assert.deepEqual(await process(url), { status: 'error', message: 'Sign-in could not be completed. Check your connection and try again.' })
  assert.deepEqual(await process(url), { status: 'success' })
  assert.equal(attempts, 2)
})
