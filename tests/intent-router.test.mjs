import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { naturalConversationFailure, routeConversationIntent, shouldRunVideoEditWorkflow, taskModeForIntent, transitionTaskMode } from '../src/services/intent-router.ts'

test('ordinary conversation stays in CHAT and never requests document retrieval', () => {
  for (const prompt of ['Hello', 'How are you?', 'Explain artificial intelligence', 'What do you think about this idea?', "Let's chat"]) {
    const route = routeConversationIntent(prompt, { hasDocumentLibrary: true })
    assert.equal(route.kind, 'CHAT', prompt)
    assert.equal(route.retrieveDocuments, false, prompt)
  }
})

test('document intents are explicit and separate from ordinary explanations', () => {
  assert.equal(routeConversationIntent('Create a PDF about artificial intelligence').kind, 'DOCUMENT_CREATE')
  assert.equal(routeConversationIntent('Summarize this PDF').kind, 'DOCUMENT_SUMMARIZE')
  assert.equal(routeConversationIntent('Read the attached document').kind, 'DOCUMENT_READ')
  assert.equal(routeConversationIntent('Search this report for the budget').kind, 'DOCUMENT_SEARCH')
  assert.equal(routeConversationIntent('what does it say?', { hasAttachedDocument: true }).kind, 'DOCUMENT_READ')
})

test('explicit research, code, business, security, computer, personal and media intents remain routable', () => {
  assert.equal(routeConversationIntent('Search the internet for the latest AI developments').kind, 'WEB_RESEARCH')
  assert.equal(routeConversationIntent('Debug this TypeScript function').kind, 'CODE_TASK')
  assert.equal(routeConversationIntent('Prepare a business plan').kind, 'BUSINESS_TASK')
  assert.equal(routeConversationIntent('Run a security scan').kind, 'SECURITY_TASK')
  assert.equal(routeConversationIntent('Open the Settings app').kind, 'COMPUTER_CONTROL')
  assert.equal(routeConversationIntent('Remind me tomorrow to study').kind, 'PERSONAL_ASSISTANT')
  assert.equal(routeConversationIntent('Make this video black and white', { hasVideo: true }).kind, 'VIDEO_EDIT')
  assert.equal(routeConversationIntent('Generate an image of a blue orb').kind, 'IMAGE_GENERATION')
  assert.equal(routeConversationIntent('Make it brighter', { hasImageContext: true }).kind, 'IMAGE_EDIT')
  assert.equal(routeConversationIntent('Open my Research Dot').kind, 'NAVIGATION')
})

test('a still-image request bypasses video import and edit approval even with attached video context', () => {
  const prompt = 'Create an image of a luxury Lamborghini parked outside a modern glass mansion at night, cinematic lighting, realistic reflections.'
  const route = routeConversationIntent(prompt, { hasVideo: true, hasImageContext: true })
  assert.equal(route.kind, 'IMAGE_GENERATION')
  assert.equal(shouldRunVideoEditWorkflow(route, true), false)
  const picture = routeConversationIntent('Generate a photo of a modern house', { hasVideo: true })
  assert.equal(picture.kind, 'IMAGE_GENERATION')
  assert.equal(shouldRunVideoEditWorkflow(picture, true), false)
  const importedVideo = routeConversationIntent('Import this video')
  assert.equal(importedVideo.kind, 'VIDEO_IMPORT')
  assert.equal(shouldRunVideoEditWorkflow(importedVideo, true), false)
  const edit = routeConversationIntent('Make it darker', { hasImageContext: true, hasVideo: true })
  assert.equal(edit.kind, 'IMAGE_EDIT')
  assert.equal(shouldRunVideoEditWorkflow(edit, true), false)
})

test('the Home composer forwards its selected local generation mode into chat submission', async () => {
  const [home, app] = await Promise.all([
    readFile(new URL('../src/screens/HomeScreen.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8'),
  ])
  assert.match(home, /onAsk\(text, dot, imageMode\)/)
  assert.match(app, /const askFromHome = \(text: string, dot: DotId \| 'chat', imageMode: LocalImageMode = 'balanced'\)/)
  assert.match(app, /send\(text, false, false, undefined, base, chatImages, chatFiles, undefined, imageMode\)/)
})

test('chat reset and task completion return the temporary state to NORMAL_CHAT', () => {
  const video = routeConversationIntent('Trim this clip', { hasVideo: true })
  assert.equal(taskModeForIntent(video), 'ACTIVE_VIDEO_TASK')
  assert.equal(transitionTaskMode('NORMAL_CHAT', video, 'start'), 'ACTIVE_VIDEO_TASK')
  assert.equal(transitionTaskMode('ACTIVE_VIDEO_TASK', video, 'complete'), 'NORMAL_CHAT')
  const reset = routeConversationIntent("Let's chat", { activeMode: 'ACTIVE_DOCUMENT_TASK' })
  assert.deepEqual(reset, { kind: 'CHAT', resetMode: true, retrieveDocuments: false })
  assert.equal(transitionTaskMode('ACTIVE_DOCUMENT_TASK', reset, 'cancel'), 'NORMAL_CHAT')
})

test('ordinary messages do not add document contents or source-only instructions to provider prompts', async () => {
  const app = await readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8')
  assert.match(app, /const sources = !base\.temporary && routedIntent\.retrieveDocuments \? searchKnowledge\(documents, prompt\) : \[\]/)
  assert.match(app, /const relevantDocuments = useDocumentContent \? requestDocuments : \[\]/)
  assert.match(app, /The user explicitly asked about a document/)
  assert.match(app, /Do not mention retrieval, sources, tools, or internal system state/)
  assert.doesNotMatch(app, /document source is currently available/i)
})

test('missing document and document-creation limitations are explained without raw retrieval errors', async () => {
  const app = await readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8')
  assert.match(app, /I don’t have an attached or imported document to read yet/)
  assert.match(app, /taskModes\.current\.set\(base\.id, transitionTaskMode/)
  assert.equal(naturalConversationFailure(new Error('network request failed')), 'I couldn’t reach the selected AI provider just now. Check your connection and try again.')
  assert.equal(naturalConversationFailure(new Error('opaque internal source-selection stack')), 'I couldn’t complete that request with the selected AI provider. Please try again or choose another provider in Settings.')
})

test('explicit studio actions take precedence over active tasks and conversational commands', () => {
  for (const prompt of ['yes','trim this video','Open settings','a copper teapot']) {
    assert.equal(routeConversationIntent(prompt, {imageAction:'generate',activeMode:'ACTIVE_VIDEO_TASK',hasVideo:true}).kind,'IMAGE_GENERATION')
    assert.equal(routeConversationIntent(prompt, {imageAction:'edit'}).kind,'IMAGE_EDIT')
  }
})
