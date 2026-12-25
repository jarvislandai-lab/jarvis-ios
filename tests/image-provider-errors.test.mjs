import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { mapNativeGeminiImageError } from '../src/services/image-provider-errors.ts'
import { generateImageForConversation } from '../src/services/image-generation.ts'

const map = (code, message = '') => mapNativeGeminiImageError({ code, message: `[${code}] ${message}` }, 'gemini-3.1-flash-image')

test('Google 429 rate limits preserve Retry-After and stay distinct from project quota exhaustion', () => {
  const rate = map('GOOGLE_RATE_LIMITED', 'HTTP 429; Google status: RESOURCE_EXHAUSTED; Google code: 429; Retry-After: 22 s. Google: rateLimitExceeded')
  assert.equal(rate.code, 'GOOGLE_RATE_LIMITED')
  assert.equal(rate.httpStatus, 429)
  assert.equal(rate.googleStatus, 'RESOURCE_EXHAUSTED')
  assert.equal(rate.googleCode, 429)
  assert.equal(rate.retryAfterSeconds, 22)
  assert.match(rate.message, /temporarily rate limited/i)
  const quota = map('GOOGLE_PROJECT_QUOTA_EXHAUSTED', 'HTTP 429; Google status: RESOURCE_EXHAUSTED; Google: Quota exceeded for project')
  assert.equal(quota.code, 'GOOGLE_PROJECT_QUOTA_EXHAUSTED')
  assert.match(quota.message, /project image-generation quota is exhausted/i)
})

test('permission, billing, key, model, request, server, network and invalid-image errors remain distinct', () => {
  const cases = [
    ['GOOGLE_BILLING_REQUIRED', 'HTTP 403 Google: billing account required'],
    ['GOOGLE_PERMISSION_DENIED', 'HTTP 403 Google: permission denied'],
    ['INVALID_API_KEY', 'HTTP 401 Google: API key invalid'],
    ['GOOGLE_MODEL_UNAVAILABLE', 'HTTP 404 model unavailable'],
    ['GOOGLE_INVALID_REQUEST', 'HTTP 400 invalid request'],
    ['UNKNOWN_PROVIDER_ERROR', 'HTTP 500 service error'],
    ['NETWORK_ERROR', 'network request failed'],
    ['IMAGE_RESPONSE_INVALID', 'response could not be decoded'],
    ['REQUEST_CANCELLED', 'cancelled by user'],
  ]
  for (const [code, detail] of cases) assert.equal(map(code, detail).code, code)
  assert.equal(map('INVALID_API_KEY', 'HTTP 401 key value [redacted]').modelId, 'gemini-3.1-flash-image')
})

test('every provider failure releases the reservation, never completes a credit, and is not retried', async () => {
  for (const code of ['GOOGLE_RATE_LIMITED', 'GOOGLE_PROJECT_QUOTA_EXHAUSTED', 'GOOGLE_BILLING_REQUIRED', 'GOOGLE_PERMISSION_DENIED', 'INVALID_API_KEY', 'GOOGLE_MODEL_UNAVAILABLE', 'GOOGLE_INVALID_REQUEST', 'NETWORK_ERROR', 'IMAGE_RESPONSE_INVALID', 'UNKNOWN_PROVIDER_ERROR']) {
    const calls = []
    await assert.rejects(generateImageForConversation({ prompt: 'test', references: [], conversationId: 'c', userId: 'u', messageId: 'm', model: 'gemini-3.1-flash-image' }, {
      reserve: async () => ({ allowed: true, reservationId: 'r', quota: { limit: 3, used: 0, remaining: 3 } }),
      generate: async () => { calls.push('request'); throw map(code, `${code} from mocked native provider`) },
      complete: async () => { calls.push('complete'); return { limit: 3, used: 1, remaining: 2 } },
      release: async () => { calls.push('release') },
      save: async () => { calls.push('save') },
    }), error => error.code === code)
    assert.deepEqual(calls, ['request', 'release'], code)
  }
})

test('native diagnostics never contain keys or image payloads and no retry loop exists', async () => {
  const swift = await readFile(new URL('../ios/App/App/CloudAIPlugin.swift', import.meta.url), 'utf8')
  const provider = await readFile(new URL('../src/services/provider.ts', import.meta.url), 'utf8')
  assert.match(swift, /image_request_start/)
  assert.match(swift, /image_request_end/)
  assert.match(swift, /google_status=/)
  assert.match(swift, /google_code=/)
  assert.match(swift, /duration_ms=/)
  assert.match(swift, /Retry-After/)
  assert.match(swift, /sanitizeProviderMessage\(_ message: String, key: String\)/)
  assert.doesNotMatch(swift, /print\(.*(?:key|dataBase64|prompt)/i)
  const generation = provider.slice(provider.indexOf('async generateImage(input:'), provider.indexOf('async cancel(conversationId:'))
  assert.equal((generation.match(/NativeCloudPlugin\.generateImage\(/g) || []).length, 1)
  assert.doesNotMatch(generation, /for\s*\(|while\s*\(/)
})
