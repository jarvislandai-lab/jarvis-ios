import test from 'node:test'
import assert from 'node:assert/strict'
import { runSkydive } from '../src/services/skydive.ts'
import { DEFAULT_SETTINGS, loadConversations, loadSettings, loadSkydiveHistory, newConversation, saveConversations, saveSettings, saveSkydiveHistory } from '../src/services/storage.ts'
import { providers } from '../src/services/provider.ts'
import { recommendModels } from '../src/services/model-manager.ts'
import { buildConversationContext, cleanTextForSpeech, conversationRouteFor, LANGUAGE_DIRECTIVE, transitionVoiceState } from '../src/services/conversation.ts'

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

test('cloud providers require native iOS Keychain setup and never report a browser API key', async () => {
  for (const id of ['openai', 'gemini', 'claude', 'deepseek', 'grok']) {
    const status = await providers[id].status()
    assert.equal(status.available, false)
    assert.equal(status.onDevice, false)
    assert.match(status.detail, /native iOS app/)
    assert.equal(await providers[id].hasKey(), false)
    await assert.rejects(providers[id].storeKey('not-a-real-key'), /native iOS Keychain/)
  }
})

test('Ollama is an optional server provider, not falsely presented as on-device iPhone inference', async () => {
  const status = await providers.ollama.status()
  assert.equal(status.onDevice, false)
  assert.equal(status.available, false)
  assert.match(status.detail, /runs on that server, not on this iPhone/)
  await assert.rejects(providers.ollama.configure('http://192.168.1.20:11434'), /native iOS app/)
  await assert.rejects(providers.ollama.generate({ model: 'qwen3:1.7b', prompt: 'test', system: '', conversationId: 'test' }), /native iOS app/)
})

test('automatic model recommendation never invents a downloadable or incompatible model', () => {
  const compatible = recommendModels({ nativeApp: true, foundationCompatible: true, foundationSystemAvailable: false, foundationReady: false, foundationReason: 'Apple Intelligence is not enabled.', downloadedModels: [] })
  assert.equal(compatible.length, 1)
  assert.equal(compatible[0].recommended, true)
  assert.equal(compatible[0].downloadRequired, false)
  assert.match(compatible[0].reason, /Apple Intelligence is not enabled/)
  const unsupported = recommendModels({ nativeApp: true, foundationCompatible: false, foundationSystemAvailable: false, foundationReady: false, downloadedModels: [] })
  assert.equal(unsupported[0].recommended, false)
  assert.equal(unsupported[0].compatible, false)
})

test('model selection is manual by default and migrates saved automatic mode to manual', () => {
  const data = new Map()
  globalThis.localStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
  assert.equal(DEFAULT_SETTINGS.selectionMode, 'manual')
  saveSettings({ ...DEFAULT_SETTINGS, selectionMode: 'manual' })
  assert.equal(loadSettings().selectionMode, 'manual')
  data.set('jarvis.mobile.settings.v1', JSON.stringify({ ...DEFAULT_SETTINGS, selectionMode: 'automatic' }))
  assert.equal(loadSettings().selectionMode, 'manual')
})

test('Conversation navigation is distinct from Dot specialist routing', () => {
  assert.equal(conversationRouteFor('chat'), 'conversation')
  assert.equal(conversationRouteFor('code'), 'dot-chat')
  assert.equal(conversationRouteFor('personal'), 'dot-chat')
})

test('general conversation context retains user and assistant turns', () => {
  const turns = [
    { id: '1', role: 'user', text: 'Explain orbital resonance', createdAt: 1 },
    { id: '2', role: 'assistant', text: 'It is a gravitational relationship.', createdAt: 2 },
    { id: '3', role: 'user', text: 'Give an example', createdAt: 3 },
  ]
  const prompt = buildConversationContext(turns)
  assert.match(prompt, /User: Explain orbital resonance/)
  assert.match(prompt, /JARVIS: It is a gravitational relationship/)
  assert.match(prompt, /User: Give an example/)
})

test('voice UI state handles listening, review, playback controls, and errors', () => {
  assert.equal(transitionVoiceState('off', 'listen'), 'listening')
  assert.equal(transitionVoiceState('listening', 'final'), 'off')
  assert.equal(transitionVoiceState('off', 'speak'), 'speaking')
  assert.equal(transitionVoiceState('speaking', 'pause'), 'paused')
  assert.equal(transitionVoiceState('paused', 'resume'), 'speaking')
  assert.equal(transitionVoiceState('speaking', 'stop'), 'off')
  assert.equal(transitionVoiceState('listening', 'error'), 'off')
})

test('spoken text omits fenced code and formatting syntax', () => {
  assert.equal(cleanTextForSpeech('## Answer **hello** `name`\n```js\nsecret()\n```'), 'Answer hello name Code block omitted.')
})

test('assistant language instruction follows Armenian, Russian, English and natural language switching', () => {
  assert.match(LANGUAGE_DIRECTIVE, /Armenian, Russian, or English/)
  assert.match(LANGUAGE_DIRECTIVE, /language switch mid-conversation/)
  assert.match(LANGUAGE_DIRECTIVE, /Do not translate/)
})

test('automatic recognition language and voice controls persist without claiming device support', () => {
  const data = new Map()
  globalThis.localStorage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
  saveSettings({ ...DEFAULT_SETTINGS, language: 'auto', voiceIdentifier: 'system.voice.id', speechRate: 0.52 })
  assert.equal(loadSettings().language, 'auto')
  assert.equal(loadSettings().voiceIdentifier, 'system.voice.id')
  assert.equal(loadSettings().speechRate, 0.52)
})
