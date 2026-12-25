import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import 'fake-indexeddb/auto'
import { createServer } from 'vite'

const browserStore = new Map()
globalThis.localStorage = globalThis.sessionStorage = { getItem: key => browserStore.get(key) || null, setItem: (key, value) => browserStore.set(key, value), removeItem: key => browserStore.delete(key) }
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [], entries: [] }, appType: 'custom' })
const { editNativeVideo, parseNativeVideoEditRequest, planNativeVideoEdit, validateAIEditPlan } = await vite.ssrLoadModule('/src/services/native-video.ts')
const { approveLearningStrategy, detectLearningFeedback, getLearningActorId, learningSkillForDot, listLearningOutcomes, listLearningStrategies, proposeLearningStrategy, recordLearningOutcome, rollbackLearningStrategy } = await vite.ssrLoadModule('/src/services/learning.ts')
const { parseNavigationIntent } = await vite.ssrLoadModule('/src/services/navigation-intents.ts')
test.after(async () => { await vite.close() })

test('native chat edit routing creates strict registered plans and requires attached video rendering on iOS', async () => {
  assert.equal(parseNativeVideoEditRequest('Make it black and white.').operation, 'grayscale')
  assert.deepEqual(parseNativeVideoEditRequest('Remove the first 5 seconds.'), { operation: 'trim', startSeconds: 5, summary: 'Remove the first 5 seconds.' })
  assert.equal(parseNativeVideoEditRequest('Make the video faster.').speed, 1.5)
  assert.equal(parseNativeVideoEditRequest('Create a professional semantic highlight montage.'), undefined)
  assert.deepEqual(parseNavigationIntent('Open Video Studio'), { kind: 'video-studio' })
  await assert.rejects(editNativeVideo('/tmp/source.mov', 'conversation', { operation: 'grayscale', summary: 'filter' }), /native iOS app/)
})

test('AI video plans use inspected metadata, allow only registered operations, and reject unsafe or invalid ranges', async () => {
  assert.deepEqual(validateAIEditPlan('```json\n{"operation":"brightness","amount":0.2,"summary":"Brighten"}\n```'), { operation: 'brightness', amount: 0.2, summary: 'Brighten' })
  assert.throws(() => validateAIEditPlan('{"operation":"merge","command":"rm -rf /"}'), /registered|unsupported fields/)
  assert.throws(() => validateAIEditPlan('{"operation":"contrast","amount":900}'), /between 0.1 and 3/)
  let received = ''
  const plan = await planNativeVideoEdit({
    userRequest: 'make it cinematic', metadata: { duration: 12, width: 1080, height: 1920, hasAudio: true }, context: 'The source clip was selected in this conversation.',
    generate: async request => { received = request.prompt; return '{"operation":"cinematic","summary":"Apply cinematic color grading."}' },
  })
  assert.equal(plan.operation, 'cinematic')
  assert.match(received, /"duration":12/)
  assert.match(received, /The source clip was selected/)
  await assert.rejects(planNativeVideoEdit({ userRequest: 'trim', metadata: { duration: 12, width: 1080, height: 1920, hasAudio: false }, context: '', generate: async () => '{"operation":"trim","startSeconds":8,"durationSeconds":8}' }), /exceeds the actual video duration/)
  await assert.rejects(planNativeVideoEdit({ userRequest: 'merge', metadata: { duration: 12, width: 1080, height: 1920, hasAudio: false }, context: '', generate: async () => '{"operation":"merge"}' }), /at least two video clips/)
  const merge = await planNativeVideoEdit({ userRequest: 'merge these clips', metadata: [{ duration: 12, width: 1080, height: 1920, hasAudio: true }, { duration: 8, width: 720, height: 1280, hasAudio: false }], context: '', generate: async () => '{"operation":"merge","summary":"Join the clips in order."}' })
  assert.equal(merge.operation, 'merge')
})

test('learning records are persistent, per actor, measurable and feedback creates reversible proposals', async () => {
  const userId = `learning-test-${crypto.randomUUID()}`
  const other = `learning-test-${crypto.randomUUID()}`
  assert.equal(learningSkillForDot('computer'), 'computer-control')
  assert.equal(learningSkillForDot('security'), 'security')
  assert.equal(detectLearningFeedback('Your previous result was better.'), 'better_previous')
  await recordLearningOutcome({ userId, skill: 'video', success: true, durationMs: 1200, strategyId: 'baseline' })
  await recordLearningOutcome({ userId: other, skill: 'video', success: false, strategyId: 'baseline' })
  assert.equal((await listLearningOutcomes(userId)).length, 1)
  const proposal = await proposeLearningStrategy(userId, 'video', 'verify_result')
  assert.equal(proposal.version, 1)
  assert.equal((await approveLearningStrategy(userId, proposal.id)).state, 'active')
  const second = await proposeLearningStrategy(userId, 'video', 'concise_steps')
  assert.equal(second.version, 2)
  await approveLearningStrategy(userId, second.id)
  assert.equal((await rollbackLearningStrategy(userId, 'video')).version, 1)
  assert.deepEqual((await listLearningStrategies(userId)).map(item => item.state), ['rolled_back', 'active'])
  const {authClient}=await vite.ssrLoadModule('/src/services/auth.ts')
  if(authClient)await assert.rejects(getLearningActorId(),/Sign in/)
  else assert.equal(typeof await getLearningActorId(),'string')
})

test('learning synchronization SQL enforces authenticated per-user ownership and registered fields', async () => {
  const migration = await readFile(new URL('../supabase/migrations/202612250002_jarvis_learning.sql', import.meta.url), 'utf8')
  assert.match(migration, /auth\.uid\(\)/)
  assert.match(migration, /item->>'userId' <> v_user::text/)
  assert.match(migration, /enable row level security/i)
  assert.match(migration, /pg_advisory_xact_lock/)
  assert.match(migration, /version > \(item->>'version'\)::integer/)
  assert.match(migration, /'security'/)
  assert.match(migration, /grant execute on function public\.jarvis_learning_read\(\) to authenticated/i)
  assert.doesNotMatch(migration, /service_role/i)
})

test('native iOS edit plugin is target-registered and never writes over its source', async () => {
  const [plugin, bridge, project] = await Promise.all([
    readFile(new URL('../ios/App/App/JarvisVideoPlugin.swift', import.meta.url), 'utf8'),
    readFile(new URL('../ios/App/App/CapacitorView.swift', import.meta.url), 'utf8'),
    readFile(new URL('../ios/App/App.xcodeproj/project.pbxproj', import.meta.url), 'utf8'),
  ])
  assert.match(plugin, /AVAssetExportSession/)
  assert.match(plugin, /operation == "merge"/)
  assert.match(plugin, /insertTimeRange\(sourceRange, of: sourceVideo, at: cursor\)/)
  assert.match(plugin, /AVMutableVideoCompositionInstruction/)
  assert.match(plugin, /Portrait and landscape clips cannot be mixed/)
  assert.match(plugin, /CIContext/)
  assert.ok(plugin.includes('jarvis-edit-\\(UUID().uuidString).mp4'))
  assert.match(plugin, /FileManager\.default\.fileExists/)
  assert.match(plugin, /cancelExport\(\)/)
  assert.match(plugin, /notifyListeners\("renderProgress"/)
  assert.match(bridge, /registerPluginInstance\(JarvisVideoPlugin\(\)\)/)
  assert.match(project, /JarvisVideoPlugin\.swift in Sources/)
  assert.match(plugin, /exportedBytes <= 40 \* 1024 \* 1024/)
})
