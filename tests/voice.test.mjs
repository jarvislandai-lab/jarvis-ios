import test from 'node:test'
import assert from 'node:assert/strict'
import { createVad, endpointDelay, isBargeIn, nextPhase, retryDelay, takeSentences } from '../src/services/voice.ts'

test('state machine: turn, interruption, mute and pause', () => {
  assert.equal(nextPhase('listening', 'endpoint'), 'thinking')
  assert.equal(nextPhase('thinking', 'chunk'), 'speaking')
  assert.equal(nextPhase('speaking', 'bargeIn'), 'listening')
  assert.equal(nextPhase('muted', 'chunk'), 'muted')
  assert.equal(nextPhase('paused', 'done'), 'paused')
})
test('barge-in ignores own speech and noise', () => {
  const reply = 'Armenia has a long history.'
  assert.equal(isBargeIn('a long history', reply, 0), false)
  assert.equal(isBargeIn('tell me something else', reply, 0), true)
  assert.equal(isBargeIn('tell me something else', reply, 5000), false)
  assert.equal(isBargeIn('stop', reply, 0), true)
})
test('VAD needs sustained sound above the noise floor', () => {
  const vad = createVad()
  assert.equal(vad(0.5, 1000).sustained, -Infinity)
  vad(0.5, 1100)
  assert.equal(vad(0.5, 1250).sustained, 1250)
})
test('endpoint, sentence chunks and retries', () => {
  assert.ok(endpointDelay('I want to go and', 'fast') > endpointDelay('I want to go', 'fast'))
  assert.equal(endpointDelay('I want to go and.', 'fast'), endpointDelay('I want to go and', 'fast'))
  assert.deepEqual(takeSentences('One. Two', 0), { chunk: 'One.', next: 4 })
  assert.equal(takeSentences('One. Two', 4, true).chunk, 'Two')
  assert.equal(takeSentences('It costs 3.5', 0).chunk, '')
  assert.deepEqual([0, 1, 2, 3].map(retryDelay), [1000, 2000, 4000, null])
})
