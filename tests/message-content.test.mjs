import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { renderToStaticMarkup } from 'react-dom/server'

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [], entries: [] }, appType: 'custom' })
const { MessageContent } = await vite.ssrLoadModule('/src/screens/MessageContent.tsx')
test.after(async () => { await vite.close() })

test('mathematics messages render display equations and Armenian Unicode without raw LaTeX delimiters', () => {
  const html = renderToStaticMarkup(MessageContent({ text: '**Խնդիր 3**\n\nԼուծում\n\n\\[\\sin^2 75^\\circ+\\sin^2 195^\\circ=1\\]\n\n**Պատասխան:** 1' }))
  assert.match(html, /Խնդիր 3/)
  assert.match(html, /Պատասխան:/)
  assert.match(html, /class="katex-display"/)
  assert.doesNotMatch(html, /\\\[|\\\]|&amp;#/) 
})

test('message rendering escapes raw HTML from provider content', () => {
  const html = renderToStaticMarkup(MessageContent({ text: '<img src=x onerror=alert(1)>' }))
  assert.doesNotMatch(html, /<img/)
  assert.match(html, /&lt;img/)
})
