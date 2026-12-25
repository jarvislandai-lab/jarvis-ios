import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { GEMINI_IMAGE_MODEL_ID } from '../src/services/image-model.ts'

const provider = await readFile(new URL('../src/services/provider.ts', import.meta.url), 'utf8')
const swift = await readFile(new URL('../ios/App/App/CloudAIPlugin.swift', import.meta.url), 'utf8')
const app = await readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8')
const home = await readFile(new URL('../src/screens/HomeScreen.tsx', import.meta.url), 'utf8')

test('TypeScript passes the selected image model explicitly to the native plugin', () => {
  assert.match(provider, /model: typeof GEMINI_IMAGE_MODEL_ID/)
  assert.match(provider, /requireGeminiImageModel\(input\.model\)/)
  assert.match(provider, /generateImage\(\{ provider: 'gemini', conversationId: input\.conversationId, prompt: input\.prompt, model: input\.model/)
  assert.match(swift, /guard let requestedModel = call\.getString\("model"\)/)
  assert.doesNotMatch(swift, /call\.getString\("model"\)\s*\?\?\s*"gemini-/)
  assert.match(swift, new RegExp(`supportedGeminiImageModel = "${GEMINI_IMAGE_MODEL_ID}"`))
})

test('native Gemini image request uses the documented Interactions API payload and response structures', () => {
  assert.match(swift, /https:\/\/generativelanguage\.googleapis\.com\/v1beta\/interactions/)
  assert.match(swift, /method: "POST", body: body/)
  assert.match(swift, /"type": "text", "text": prompt/)
  assert.match(swift, /"type": "image", "mime_type": mimeType, "data": data/)
  assert.match(swift, /"response_format": \["type": "image", "mime_type": "image\/png", "aspect_ratio": "1:1", "image_size": "1K"\]/)
  assert.match(swift, /result\["output_image"\]/)
  assert.match(swift, /step\["type"\] as\? String == "model_output"/)
  assert.match(swift, /\$0\["type"\].*== "image"/)
  assert.match(swift, /CGImageSourceCreateWithData/)
})

test('native reference images are bounded, MIME checked, and invalid Base64 is rejected', () => {
  assert.match(swift, /imageInputs\.count <= 4/)
  assert.match(swift, /\["image\/jpeg", "image\/png", "image\/webp"\]/)
  assert.match(swift, /Data\(base64Encoded: data\) != nil/)
  assert.match(swift, /totalImagePayloadBytes <= 18_000_000/)
})

test('native API errors are mapped without exposing the provider key', () => {
  assert.match(swift, /x-goog-api-key/)
  assert.match(swift, /case 401: return "Gemini rejected the saved API key/)
  assert.match(swift, /case 403: return .*permission or billing access/)
  assert.match(swift, /case 404: return .*No substitute model was used/)
  assert.match(swift, /case 429: return .*rate limited/)
  assert.match(swift, /Task\.isCancelled \|\| error is CancellationError/)
  assert.match(swift, /requestTokens\[conversationId\] == token/)
  assert.doesNotMatch(swift, /print\(.*key|NSLog\(.*key/i)
})

test('chat keeps generated images in the current conversation and attaches prior images to edit follow-ups', () => {
  assert.match(app, /referenceFollowup = imageIntent === 'edit'/)
  assert.match(app, /sourceGenerated\.slice\(-1\)\.map\(\(\{ mimeType, dataBase64 \}\)/)
  assert.match(app, /generateImageForConversation\(/)
  assert.match(app, /persistImageAnswer\(result\.image/)
  assert.match(home, /generated\.map\(image => <GeneratedImageCard/)
})
