import test from 'node:test'
import assert from 'node:assert/strict'
import { runSkydive } from '../src/services/skydive.ts'
import { DEFAULT_SETTINGS, loadConversations, loadSettings, loadSkydiveHistory, newConversation, saveConversations, saveSettings, saveSkydiveHistory } from '../src/services/storage.ts'
import { providers } from '../src/services/provider.ts'

test('Skydive runs selected local agents sequentially and hands prior output forward', async () => {
  const calls = []
  let active = 0
  let maximumActive = 0
  const provider = {
    async generate(input) {
      active++
      maximumActive = Math.max(maximumActive, active)
      calls.push(input)
      await new Promise(resolve => setTimeout(resolve, 2))
      active--
      return `actual model output ${calls.length}`
    },
  }
  const states = []
  const result = await runSkydive('Research a business launch plan and review security and code', provider, new AbortController().signal, (steps, final) => states.push({ steps, final }))
  assert.deepEqual(result.steps.map(step => step.dot), ['research', 'business', 'security', 'code'])
  assert.equal(maximumActive, 1)
  assert.match(calls[1].prompt, /actual model output 1/)
  assert.match(calls[2].prompt, /actual model output 2/)
  assert.ok(states.some(state => state.steps.some(step => step.state === 'running')))
  assert.match(result.finalText, /actual model output 5/)
})

test('Skydive reports real provider errors and stops before assigning later agents', async () => {
  let count = 0
  const provider = { async generate() { count++; throw new Error('local model unavailable') } }
  const states = []
  await assert.rejects(runSkydive('Research a business plan', provider, new AbortController().signal, steps => states.push(steps)), /local model unavailable/)
  assert.equal(count, 1)
  assert.equal(states.at(-1)[0].state, 'error')
  assert.equal(states.at(-1)[1].state, 'queued')
})

test('Skydive cancellation does not proceed to another agent', async () => {
  const controller = new AbortController()
  let count = 0
  const provider = { async generate() { count++; controller.abort(); return 'one handoff' } }
  await assert.rejects(runSkydive('Research a business plan', provider, controller.signal, () => {}), { name: 'AbortError' })
  assert.equal(count, 1)
})

test('mobile settings and conversations persist locally with safe defaults', () => {
  const data = new Map()
  globalThis.localStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
  assert.deepEqual(loadSettings(), DEFAULT_SETTINGS)
  const conversation = newConversation('code')
  saveSettings({ ...DEFAULT_SETTINGS, selectedDot: 'code' })
  saveConversations([conversation])
  assert.equal(loadSettings().selectedDot, 'code')
  assert.deepEqual(loadConversations(), [conversation])
  saveSkydiveHistory([{ id: 'task-1', task: 'test', result: 'local result', createdAt: 1, steps: [] }])
  assert.equal(loadSkydiveHistory()[0].result, 'local result')
})

test('desktop browser never reports a native provider or remote model as local inference', async () => {
  assert.equal((await providers.foundation.status()).available, false)
  assert.equal((await providers.llama.status()).available, false)
  await assert.rejects(providers.foundation.generate({ prompt: 'test', system: '', conversationId: 'test' }), /native iOS application/)
})
