import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const nativePath = new URL('../ios/App/App/LocalImageGenerationPlugin.swift', import.meta.url)
const projectPath = new URL('../ios/App/App.xcodeproj/project.pbxproj', import.meta.url)
const bridgePath = new URL('../ios/App/App/CapacitorView.swift', import.meta.url)
const appPath = new URL('../src/IOSApp.tsx', import.meta.url)
const providerPath = new URL('../src/services/provider.ts', import.meta.url)
const videoPath = new URL('../ios/App/App/JarvisVideoPlugin.swift', import.meta.url)

test('native local image engine is target-registered and uses Apple Core ML SDXL', async () => {
  const [native, project, bridge] = await Promise.all([readFile(nativePath, 'utf8'), readFile(projectPath, 'utf8'), readFile(bridgePath, 'utf8')])
  assert.match(project, /https:\/\/github\.com\/apple\/ml-stable-diffusion/)
  assert.match(project, /kind = exactVersion;\s*version = 1\.1\.1/)
  assert.match(project, /productName = StableDiffusion/)
  assert.match(project, /LocalImageGenerationPlugin\.swift in Sources/)
  assert.match(project, /IPHONEOS_DEPLOYMENT_TARGET = 16\.2/)
  assert.match(bridge, /registerPluginInstance\(LocalImageGenerationPlugin\(\)\)/)
  assert.match(native, /import StableDiffusion/)
  assert.match(native, /StableDiffusionXLPipeline\(resourcesAt: modelDirectory/)
  assert.match(native, /StableDiffusionXLPipeline\(resourcesAt: directory, configuration:/)
  assert.match(native, /generateImages\(configuration: settings\)/)
  assert.match(native, /\.cpuAndNeuralEngine/)
})

test('model install is on demand, pinned, size checked, checksums verified and atomically persisted', async () => {
  const native = await readFile(nativePath, 'utf8')
  assert.match(native, /f455dd090821ee8419a502343c5644f822f104d0/)
  assert.match(native, /LocalMuseAI\/coreml-dreamshaper-xl-lightning-6bit-v2/)
  assert.match(native, /URLQueryItem\(name: "limit", value: "100"\)/)
  assert.match(native, /3_280_000_000/)
  assert.match(native, /acceptModelLicense/)
  assert.match(native, /SHA256\(\)/)
  assert.match(native, /Insecure\.SHA1\(\)/)
  assert.match(native, /hasher\.update\(data: chunk\)/)
  assert.match(native, /actual == item\.sha256/)
  assert.match(native, /unique\.count == 32, expectedComponentsPresent/)
  assert.match(native, /five files for each of six model components/)
  assert.match(native, /item\.lfs\?\.oid \?\? item\.oid/)
  assert.match(native, /files\.allSatisfy\(\{ \$0\.size > 0/)
  assert.match(native, /item\.size/)
  assert.match(native, /Models\/\\\(modelID\)/)
  assert.match(native, /moveItem\(at: staging, to: modelDirectory\)/)
  assert.match(native, /moveItem\(at: modelDirectory, to: previous\)/)
  assert.match(native, /PersistedModelInstall\(revision:/)
  assert.match(native, /JSONEncoder\(\)\.encode\(state\)\.write\(to: stateURL, options: \.atomic\)/)
  assert.match(native, /UnetChunk1\.mlmodelc/)
  assert.match(native, /UnetChunk2\.mlmodelc/)
  assert.match(native, /TextEncoder2\.mlmodelc/)
  assert.match(native, /VAEEncoder\.mlmodelc/)
  assert.match(native, /vocab\.json/)
  assert.match(native, /merges\.txt/)
  assert.doesNotMatch(native, /\.mlmodelc.*Resources|Bundle\.main.*model/i)
})

test('background model downloads restore after relaunch, reconcile tasks and retry expired signed URLs', async () => {
  const native = await readFile(nativePath, 'utf8')
  const appDelegate = await readFile(new URL('../ios/App/App/AppDelegate.swift', import.meta.url), 'utf8')
  assert.match(native, /URLSessionConfiguration\.background\(withIdentifier: Self\.sessionIdentifier\)/)
  assert.match(native, /sessionSendsLaunchEvents = true/)
  assert.match(native, /func restore\(completionHandler:/)
  assert.match(native, /session\.getAllTasks \{ tasks in self\.reconcile\(tasks\) \}/)
  assert.match(native, /func reconcile\(_ tasks: \[URLSessionTask\]\)/)
  assert.match(native, /retryExpired\(_ item:/)
  assert.match(native, /\[403, 404, 410\]/)
  assert.match(native, /urlSessionDidFinishEvents\(forBackgroundURLSession/)
  assert.match(appDelegate, /BackgroundModelDownloads\.shared\.restore\(\)/)
  assert.match(appDelegate, /handleEventsForBackgroundURLSession/)
})

test('model-install cancellation cancels active downloads and discards only the incomplete staging install', async () => {
  const native = await readFile(nativePath, 'utf8')
  assert.match(native, /private var activeDownload: URLSessionDownloadTask\?/)
  assert.match(native, /task\?\.cancel\(\)/)
  assert.match(native, /cancellation\.bind\(task\)/)
  assert.match(native, /cancelFlag\?\.cancel\(\)/)
  assert.match(native, /private func checkInstallCancellation/)
  assert.match(native, /discardCancelledInstall\(\)/)
  assert.match(native, /Model download was cancelled\. The installed model was preserved\./)
})

test('video exporter dictionary synchronization stays in synchronous helpers', async () => {
  const video = await readFile(videoPath, 'utf8')
  for (const helper of ['register(_ exporter:', 'removeExporter(for:', 'exporter(for:']) assert.ok(video.includes(helper))
  assert.match(video, /self\.register\(exporter, for: conversationId\)/)
  assert.match(video, /self\.removeExporter\(for: conversationId\)/)
  assert.match(video, /let activeExporter = self\.exporter\(for: conversationId\)/)
  assert.equal((video.match(/stateLock\.lock\(\)/g) || []).length, 3)
  assert.equal((video.match(/stateLock\.unlock\(\)/g) || []).length, 3)
})

test('local image operation registration is nonblocking, cancellation-safe, and token guarded', async () => {
  const native = await readFile(nativePath, 'utf8')
  assert.match(native, /private actor OperationStartGate/)
  assert.doesNotMatch(native, /DispatchSemaphore|startGate\.wait\(\)/)
  assert.match(native, /private var operationTokens: \[String: UUID\]/)
  assert.match(native, /prepareOperation\(token, token: operationToken, cancellation: cancelFlag\)/)
  assert.match(native, /registerOperation\(token, token: operationToken, task: task, cancellation: cancelFlag\)[\s\S]*?Task \{ await startGate\.open\(\) \}/)
  assert.match(native, /registerOperation\(conversationId, token: operationToken, task: task, cancellation: cancelFlag\)[\s\S]*?Task \{ await startGate\.open\(\) \}/)
  assert.match(native, /guard operationTokens\[id\] == token else/)
  assert.match(native, /let isCurrent = operationTokens\[id\] == token/)
  assert.match(native, /return task != nil \|\| cancelFlag != nil/)
})

test('download success verifies and moves the temporary file, records completion and starts the next file', async () => {
  const native = await readFile(nativePath, 'utf8')
  assert.match(native, /try verifyDownloadedFile\(location, item: item\)/)
  assert.match(native, /moveItem\(at: location, to: destination\)/)
  assert.match(native, /next\.completedFiles\.insert\(item\.source\)/)
  assert.match(native, /scheduleNextPendingDownload\(revision: state\.revision\)/)
  assert.match(native, /cancellation\?\.unbind\(downloadTask\)/)
  assert.match(native, /complete\(item\.source, with: \.success\(destination\)\)/)
})

test('download cancellation cancels the active task and completion reports the error path', async () => {
  const native = await readFile(nativePath, 'utf8')
  assert.match(native, /func cancel\(\)[\s\S]*?task\?\.cancel\(\)/)
  assert.match(native, /func bind\(_ task: URLSessionDownloadTask\)[\s\S]*?if shouldCancel \{ task\.cancel\(\) \}/)
  assert.match(native, /func urlSession\(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error\?\)/)
  assert.match(native, /guard let error, let key = task\.taskDescription else \{ return \}/)
  assert.match(native, /cancellation\?\.unbind\(downloadTask\)/)
  assert.match(native, /complete\(source, with: \.failure\(error\)\)/)
})

test('background completion delivers the iOS relaunch callback once', async () => {
  const native = await readFile(nativePath, 'utf8')
  const callback = native.slice(native.indexOf('func urlSessionDidFinishEvents'), native.indexOf('private func retryExpired'))
  assert.match(callback, /backgroundCompletionHandler = nil/)
  assert.match(callback, /DispatchQueue\.main\.async \{ handler\(\) \}/)
})

test('native inference has real cancellation, step progress, memory guard and verified PNG output without orphan file copies', async () => {
  const native = await readFile(nativePath, 'utf8')
  assert.match(native, /os_proc_available_memory\(\)/)
  assert.match(native, /CancellationError\(\)/)
  assert.match(native, /progressHandler|generateImages\(configuration: settings\)/)
  assert.match(native, /"stage": "inference"/)
  assert.match(native, /pngData\(\)/)
  assert.match(native, /GeneratedImages/)
  assert.match(native, /options: \.atomic/)
  assert.match(native, /saved\.starts\(with: Data\(\[0x89, 0x50, 0x4e, 0x47\]\)\)/)
  assert.match(native, /if !temporary \{[\s\S]*temporaryDirectory[\s\S]*defer \{ try\? FileManager.default.removeItem\(at: destination\)/)
  assert.match(native, /pipeline\.unloadResources\(\)/)
  assert.match(native, /StableDiffusionXLPipeline/)
  assert.match(native, /physicalMemory >= 8_000_000_000/)
})

test('chat uses native generation for the default on-device provider and keeps Gemini explicit', async () => {
  const [app, provider] = await Promise.all([readFile(appPath, 'utf8'), readFile(providerPath, 'utf8')])
  assert.match(app, /generateLocalImage\(/)
  assert.match(app, /const useGemini = requestedImageProvider === 'gemini'/)
  assert.match(app, /Local image-to-image editing is not available yet/)
  assert.match(app, /generateImageForConversation\(/)
  assert.match(app, /image\.model === 'dreamshaper-xl-lightning-6bit' \|\| image\.model === 'sd15-coreml-split-einsum' \? 'local' : 'gemini'/)
  assert.match(provider, /registerPlugin<NativeLocalImage>\('LocalImageGeneration'\)/)
  assert.match(provider, /cancelLocalImage/)
  assert.match(provider, /localImageModelStatus/)
})

test('chat composer exposes image studio with local default and explicit Gemini selection', async () => {
  const [home, app] = await Promise.all([readFile(new URL('../src/screens/HomeScreen.tsx', import.meta.url), 'utf8'), readFile(appPath, 'utf8')])
  assert.match(home, /aria-label="Open image generation"/)
  assert.match(home, /JARVIS IMAGE STUDIO/)
  assert.match(home, /value=\{imageProvider\}/)
  assert.match(home, /value="local">Local On-Device/)
  assert.match(home, /value="gemini">Gemini/)
  assert.match(home, /Generate Image/)
  assert.match(home, /Cancel image generation/)
  assert.match(app, /onGenerateImage=\{\(prompt, provider, mode, options\) => \{ void send\(prompt, false, false, undefined, conversation, options\?\.edit\?chatImages:\[\], \[\], provider, mode, options\) \}\}/)
  assert.match(app, /const useGemini = requestedImageProvider === 'gemini'/)
})

test('SDXL-Lightning uses its four-step profile and preserves seed and prompt controls', async () => {
  const [home, app, provider, native] = await Promise.all([
    readFile(new URL('../src/screens/HomeScreen.tsx', import.meta.url), 'utf8'),
    readFile(appPath, 'utf8'),
    readFile(providerPath, 'utf8'),
    readFile(nativePath, 'utf8')
  ])
  const {validSeed} = await import('../src/services/local-image-prompt.ts')
  for (const seed of ['', '0', '4294967295']) assert.ok(validSeed(seed))
  for (const seed of ['-1','4294967296','1.25','2e3']) assert.equal(validSeed(seed),false)
  assert.match(home, /Fast SDXL Lightning profile: 4 inference steps at 1024/)
  assert.match(app, /requestedImageMode: LocalImageMode = prefs.quality/)
  assert.match(app, /mode: requestedImageMode/)
  assert.match(provider, /seed: input.seed, negativePrompt: input.negativePrompt/)
  assert.match(native, /let stepCount = 4/)
  assert.match(native, /settings\.guidanceScale = 2\.0/)
  assert.match(native, /settings.schedulerType = .dpmSolverMultistepScheduler/)
  assert.match(native, /UIImage\(cgImage: image\).pngData\(\)/)
  assert.doesNotMatch(native, /maximumOutputDimension|jpegData/)
})

test('Capacitor bridge registers the exact plugin name and methods used by TypeScript', async () => {
  const [native, bridge, provider] = await Promise.all([readFile(nativePath, 'utf8'), readFile(bridgePath, 'utf8'), readFile(providerPath, 'utf8')])
  assert.match(native, /jsName = "LocalImageGeneration"/)
  assert.match(bridge, /registerPluginInstance\(LocalImageGenerationPlugin\(\)\)/)
  for (const method of ['status', 'installModel', 'deleteModel', 'generate', 'cancel']) {
    assert.match(native, new RegExp(`name: "${method}"`))
    assert.match(provider, new RegExp(`\\.${method}\\(`))
  }
  assert.match(native, /"localImageProgress"/)
  assert.match(provider, /addListener\('localImageProgress'/)
})

test('mock quota/provider orchestration is isolated from native inference and leaves production quota unchanged', async () => {
  const [app, quota, native] = await Promise.all([
    readFile(appPath, 'utf8'),
    readFile(new URL('../src/services/image-quota.ts', import.meta.url), 'utf8'),
    readFile(nativePath, 'utf8')
  ])
  assert.match(app, /reserve: async \(\) => \{\s*const reserved = await reserveImageGeneration\(\)/)
  assert.match(app, /complete: async id => \{ const quota = await completeImageGeneration\(id\)/)
  assert.match(quota, /jarvis_reserve_image_generation/)
  assert.match(quota, /jarvis_complete_image_generation/)
  assert.doesNotMatch(native, /jarvis_reserve_image_generation|service_role|VITE_SUPABASE/)
})
