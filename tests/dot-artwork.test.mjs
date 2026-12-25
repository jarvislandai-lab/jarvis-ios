import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const ids = ['jarvis', 'code', 'research', 'business', 'security', 'computer', 'personal']

test('all seven Dot artworks are bundled local SVG assets with distinct accessible identities', () => {
  const component = readFileSync(resolve(root, 'src/screens/DotArtwork.tsx'), 'utf8')
  for (const id of ids) {
    const path = resolve(root, 'public/dots', `${id}.svg`)
    assert.ok(existsSync(path), `missing local artwork for ${id}`)
    assert.match(readFileSync(path, 'utf8'), /<svg[\s>]/)
    assert.match(component, new RegExp(`${id}: '/dots/${id}\\.svg'`))
  }
  assert.match(component, /aria-label=\{`\$\{label\} holographic artwork`\}/)
  assert.match(component, /onError=\{\(\) => setMissing\(true\)\}/)
  assert.match(component, /dot-artwork-fallback/)
})

test('the chat Dot selector and existing workflow use the shared artwork component', () => {
  const app = readFileSync(resolve(root, 'src/IOSApp.tsx'), 'utf8')
  const home = readFileSync(resolve(root, 'src/screens/HomeScreen.tsx'), 'utf8')
  assert.match(app, /<DotArtwork dot=\{dot\.id\}/)
  assert.match(app, /<DotArtwork dot=\{activeDot\.id\}/)
  assert.match(app, /<DotArtwork dot=\{dot\.id\} label=\{dot\.name\}/)
  assert.match(home, /DOTS\.filter\(item => item\.id !== 'jarvis'\)\.map\(item =>/)
  assert.match(home, /<DotArtwork dot=\{item\.id\} label=\{item\.name\}/)
  assert.match(home, /className="chat-dot-selector"/)
})
