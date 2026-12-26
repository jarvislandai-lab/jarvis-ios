import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { isPresentationRequest, presentationRequest, presentationInstructions, presentationFilename } from '../src/services/presentation-request.ts'
import { assertSlideImageBudget } from '../src/services/presentation-media.ts'

test('presentation requests distinguish creation from questions and honor explicit output languages', () => {
  for (const input of ['Create a 15-slide presentation about AI', 'Turn my PDF into a professional presentation', 'Create an Armenian presentation about Armenia', 'Создай презентацию о технологиях', 'Ստեղծիր ներկայացում Հայաստանի մասին']) assert.ok(isPresentationRequest(input), input)
  for (const input of ['What is a presentation?', 'How do I edit a slide deck?', 'Explain the term PowerPoint']) assert.equal(isPresentationRequest(input), false, input)
  assert.deepEqual(presentationRequest('Create a professional 15-slide Armenian presentation'), { language: 'hy', count: 15 })
  assert.equal(presentationRequest('Создай презентацию на английском').language, 'en')
  assert.equal(presentationRequest('Create a Russian presentation').language, 'ru')
  assert.equal(presentationRequest('Make a 99 slide presentation').count, 30)
  assert.equal(presentationRequest('Make a 1 slide presentation').count, 2)
})

test('source constraints and language apply to notes and chart labels; image storage is bounded', () => {
  assert.match(presentationInstructions('hy', 8), /Armenian/)
  assert.match(presentationInstructions('ru', 8), /Russian/)
  assert.match(presentationInstructions('en', 8), /numeric data explicitly supplied/)
  assert.equal(presentationFilename('Հայաստան / Россия'), 'Հայաստան-Россия')
  assert.doesNotThrow(() => assertSlideImageBudget([{ imageDataUri: 'data:image/png;base64,test' }]))
  assert.throws(() => assertSlideImageBudget([{ imageDataUri: 'x'.repeat(2 * 1024 * 1024 + 1) }]), /limit/)
})

test('actual chat submission uses the shared presentation intent, language, count, and filename helpers', async () => {
  const app = await readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8')
  assert.match(app, /isPresentationRequest\(textPrompt\)/)
  assert.match(app, /presentationRequest\(textPrompt, prefs\.language\)/)
  assert.match(app, /presentationInstructions\(language, count\)/)
  assert.match(app, /presentationFilename\(spec\.title\)/)
})
