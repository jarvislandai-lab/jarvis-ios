import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = relative => readFile(new URL(`../${relative}`, import.meta.url), 'utf8')

test('native SwiftUI root does not construct CapacitorView while the native gate is locked', async () => {
  const app = await read('ios/App/App/App.swift')
  assert.match(app, /if ownerAuthentication\.mayMountPrivateWebView\s*\{\s*CapacitorView\(\)\s*\}\s*else\s*\{\s*OwnerLockScreen/)
  assert.match(app, /if phase == \.background \{ ownerAuthentication\.lock\(\) \}/)
  assert.match(app, /guard ownerAuthentication\.mayMountPrivateWebView else \{ return \}/)
})

test('native gate authorizes the WebView only in authenticated state and missing models deny access', async () => {
  const source = await read('ios/App/App/OwnerAuthentication.swift')
  assert.match(source, /var mayMountPrivateWebView: Bool \{ state == \.authenticated \}/)
  assert.match(source, /private var hasVerifiedRecognitionAndPADModels: Bool \{ false \}/)
  assert.match(source, /machine\.finishAuthentication\(nil\)/)
  assert.match(source, /Access denied; JARVIS remains locked/)
})

test('React has no native owner-auth plugin or authenticated-state setter', async () => {
  const sources = await Promise.all([
    read('src/IOSApp.tsx'),
    read('src/services/provider.ts'),
    read('src/services/storage.ts')
  ])
  const react = sources.join('\n')
  assert.doesNotMatch(react, /OwnerAuthentication|mayMountPrivateWebView|setAuthenticated/)
})

test('camera flow is native and biometric material is not saved as a camera image', async () => {
  const source = await read('ios/App/App/OwnerAuthentication.swift')
  const plist = await read('ios/App/App/Info.plist')
  assert.match(source, /AVCaptureVideoDataOutputSampleBufferDelegate/)
  assert.match(source, /VNDetectFaceLandmarksRequest/)
  assert.match(source, /kSecAttrAccessibleWhenUnlockedThisDeviceOnly/)
  assert.match(source, /AES\.GCM\.seal/)
  assert.match(plist, /<key>NSCameraUsageDescription<\/key>/)
  assert.doesNotMatch(source, /UIImageWriteToSavedPhotosAlbum|PHPhotoLibrary\.performChanges/)
})
