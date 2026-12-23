import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeCompanionAddress } from '../src/services/phone-control.ts'

test('Phone Control accepts the existing local Windows companion address', () => {
  assert.equal(normalizeCompanionAddress(' http://192.168.1.20:8765 '), 'http://192.168.1.20:8765/')
  assert.equal(normalizeCompanionAddress('https://jarvis-pc.local:8765/'), 'https://jarvis-pc.local:8765/')
})

test('Phone Control rejects public hosts and credential-bearing or routed URLs', () => {
  assert.throws(() => normalizeCompanionAddress('https://example.com/'), /local-network/)
  assert.throws(() => normalizeCompanionAddress('http://user:secret@192.168.1.20:8765/'), /origin/)
  assert.throws(() => normalizeCompanionAddress('http://192.168.1.20:8765/app'), /origin/)
  assert.throws(() => normalizeCompanionAddress('not an address'), /exact JARVIS/)
})
