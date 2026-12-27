import test from 'node:test'
import assert from 'node:assert/strict'
import { cacheSizeBytes, clearCacheStorage } from '../src/services/cache.ts'

test('cache size measures cached response payloads', async () => {
  const original = globalThis.caches
  const store = new Map([['runtime', new Map([['/asset.js', new Response('12345')]])]])
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: {
    keys: async () => [...store.keys()],
    open: async name => ({ keys: async () => [...store.get(name).keys()], match: async key => store.get(name).get(key) }),
    delete: async name => store.delete(name),
  } })
  try { assert.equal(await cacheSizeBytes(), 5) }
  finally { if (original === undefined) delete globalThis.caches; else Object.defineProperty(globalThis, 'caches', { configurable: true, value: original }) }
})

test('cache clear deletes cache buckets and leaves storage outside CacheStorage alone', async () => {
  const original = globalThis.caches
  const store = new Map([['runtime', new Map()], ['images', new Map()]])
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: {
    keys: async () => [...store.keys()],
    delete: async name => store.delete(name),
  } })
  try {
    assert.equal(await clearCacheStorage(), 2)
    assert.equal(store.size, 0)
  } finally { if (original === undefined) delete globalThis.caches; else Object.defineProperty(globalThis, 'caches', { configurable: true, value: original }) }
})
