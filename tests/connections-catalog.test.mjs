import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const catalog = JSON.parse(readFileSync(resolve(root, 'src/services/connections-catalog.generated.json'), 'utf8'))

test('connection catalog contains distinct applications with matching local logo assets', () => {
  assert.ok(catalog.length >= 100)
  assert.equal(new Set(catalog.map(item => item.id)).size, catalog.length)
  for (const item of catalog) {
    assert.ok(item.id && item.name && item.category)
    assert.equal(item.status, 'unsupported')
    assert.deepEqual(item.capabilities, [])
    assert.equal(item.authentication, 'No JARVIS connector implemented')
    assert.equal(item.officialWebsite, null)
    assert.equal(item.developerDocsUrl, null)
    assert.ok(existsSync(resolve(root, 'public', item.logo.slice(1))))
  }
})

test('catalog UI reports missing connectors honestly and keeps working provider management separate', () => {
  const source = readFileSync(resolve(root, 'src/screens/IntegrationsScreen.tsx'), 'utf8')
  assert.match(source, /No JARVIS connector is implemented for this application/)
  assert.match(source, /Official API docs are not linked until a real connector is implemented/)
  assert.match(source, /props\.onModels\(\)/)
  assert.match(source, /const \[category, setCategory\]/)
  assert.match(source, /All categories/)
  assert.match(source, /item\.logo \? <img src=\{item\.logo\}/)
})
