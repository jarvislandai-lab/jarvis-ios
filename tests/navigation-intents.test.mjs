import test from 'node:test'
import assert from 'node:assert/strict'
import { parseNavigationIntent } from '../src/services/navigation-intents.ts'

test('spoken and typed navigation opens each of the seven Dot workspaces', () => {
  const requests = [
    ['Open JARVIS Dot', 'jarvis'],
    ['Show me the Code Dot', 'code'],
    ['Switch to Research Dot', 'research'],
    ['Open Business', 'business'],
    ['Show Security Dot', 'security'],
    ['Go to Computer Control Dot', 'computer'],
    ['Open Personal Assistant', 'assistant'],
  ]
  for (const [text, target] of requests) assert.deepEqual(parseNavigationIntent(text), target === 'assistant' ? { kind: 'assistant' } : { kind: 'dot', dot: target })
})

test('chat, actions, and connection requests map to real application routes', () => {
  assert.deepEqual(parseNavigationIntent('Go back to chat'), { kind: 'chat' })
  assert.deepEqual(parseNavigationIntent('Show available actions'), { kind: 'actions' })
  assert.deepEqual(parseNavigationIntent('Show connected applications'), { kind: 'connections', view: 'overview' })
  assert.deepEqual(parseNavigationIntent('Connect Gmail'), { kind: 'connections', query: 'Gmail' })
  assert.equal(parseNavigationIntent('Tell me about the code dot'), undefined)
})
