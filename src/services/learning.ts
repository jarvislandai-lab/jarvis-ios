import { authClient } from './auth'

// `language` is the general JARVIS Dot; the other six entries map directly to
// their named specialists. Video and image are shared capabilities.
export const LEARNING_SKILLS = ['video', 'image', 'research', 'coding', 'business', 'personal', 'computer-control', 'language', 'security'] as const
export type LearningSkill = typeof LEARNING_SKILLS[number]
export type LearningOutcome = { id: string; userId: string; skill: LearningSkill; success: boolean; durationMs?: number; feedback?: 'correction' | 'try_another_method' | 'better_previous' | 'positive'; strategyId: string; createdAt: number }
export type LearningStrategy = { id: string; userId: string; skill: LearningSkill; version: number; strategyId: 'verify_result' | 'ask_missing_details' | 'compare_alternatives' | 'concise_steps' | 'preserve_context'; state: 'proposed' | 'active' | 'rolled_back'; createdAt: number; source: 'feedback' | 'manual' }

const DB = 'jarvis-learning-v1'
const EVENTS = 'events'
const STRATEGIES = 'strategies'
const strategyText: Record<LearningStrategy['strategyId'], string> = {
  verify_result: 'Before answering, verify the result against the user request and report uncertainty clearly.',
  ask_missing_details: 'When essential task details are missing, ask one short clarification before proceeding.',
  compare_alternatives: 'When the first approach is rejected, propose and evaluate a materially different registered approach before retrying.',
  concise_steps: 'Keep explanations concise, use ordered steps for multi-step work, and give the result clearly.',
  preserve_context: 'For follow-up work, use the existing conversation and its selected attachments as context; do not replace them with unrelated inputs.',
}
export function learningSkillForDot(dot: string): LearningSkill {
  if (dot === 'code') return 'coding'
  if (dot === 'research') return 'research'
  if (dot === 'business') return 'business'
  if (dot === 'personal') return 'personal'
  if (dot === 'computer') return 'computer-control'
  if (dot === 'security') return 'security'
  return 'language'
}
export function detectLearningFeedback(text: string): LearningOutcome['feedback'] | undefined {
  if (/\b(?:you made a mistake|that is wrong|incorrect|you are wrong)\b|սխալ է|ты ошибся|это неверно/iu.test(text)) return 'correction'
  if (/\b(?:try another method|use another method|different approach)\b|այլ կերպ փորձիր|попробуй иначе/iu.test(text)) return 'try_another_method'
  if (/\b(?:previous result was better|your previous answer was better)\b|նախորդը ավելի լավ էր|предыдущий ответ лучше/iu.test(text)) return 'better_previous'
  if (/\b(?:that was helpful|good answer|well done)\b|լավ պատասխան|хороший ответ/iu.test(text)) return 'positive'
  return undefined
}
export function strategyForFeedback(feedback: NonNullable<LearningOutcome['feedback']>): LearningStrategy['strategyId'] | undefined {
  if (feedback === 'correction') return 'verify_result'
  if (feedback === 'try_another_method') return 'compare_alternatives'
  if (feedback === 'better_previous') return 'preserve_context'
  return undefined
}

function db() {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Local learning storage is unavailable on this platform.'))
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(EVENTS, { keyPath: 'id' })
      request.result.createObjectStore(STRATEGIES, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Could not open local learning storage.'))
  })
}
function request<T>(value: IDBRequest<T>) { return new Promise<T>((resolve, reject) => { value.onsuccess = () => resolve(value.result); value.onerror = () => reject(new Error('Local learning storage operation failed.')) }) }
async function all<T>(storeName: string) { const database = await db(); try { return await request(database.transaction(storeName, 'readonly').objectStore(storeName).getAll()) as T[] } finally { database.close() } }
async function put<T>(storeName: string, value: T) { const database = await db(); try { const tx = database.transaction(storeName, 'readwrite'); tx.objectStore(storeName).put(value); await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(new Error('Could not save learning data.')); tx.onabort = () => reject(new Error('Learning data save was cancelled.')) }) } finally { database.close() } }

export async function recordLearningOutcome(input: Omit<LearningOutcome, 'id' | 'createdAt'>) {
  if (!LEARNING_SKILLS.includes(input.skill) || !input.userId) throw new Error('A signed-in user and registered skill are required.')
  if (input.durationMs !== undefined && (!Number.isFinite(input.durationMs) || input.durationMs < 0)) throw new Error('Task duration is invalid.')
  const item: LearningOutcome = { ...input, id: crypto.randomUUID(), createdAt: Date.now() }
  await put(EVENTS, item)
  return item
}

export async function listLearningOutcomes(userId: string) { return (await all<LearningOutcome>(EVENTS)).filter(item => item.userId === userId).sort((a, b) => b.createdAt - a.createdAt) }
export async function listLearningStrategies(userId: string) { return (await all<LearningStrategy>(STRATEGIES)).filter(item => item.userId === userId).sort((a, b) => b.version - a.version) }

export async function proposeLearningStrategy(userId: string, skill: LearningSkill, strategyId: LearningStrategy['strategyId'], source: LearningStrategy['source'] = 'feedback') {
  if (!LEARNING_SKILLS.includes(skill) || !strategyText[strategyId]) throw new Error('This skill strategy is not registered.')
  const history = await listLearningStrategies(userId)
  const version = Math.max(0, ...history.filter(item => item.skill === skill).map(item => item.version)) + 1
  const item: LearningStrategy = { id: crypto.randomUUID(), userId, skill, strategyId, version, state: 'proposed', createdAt: Date.now(), source }
  await put(STRATEGIES, item)
  return item
}

async function setStrategyState(item: LearningStrategy, state: LearningStrategy['state']) { await put(STRATEGIES, { ...item, state }) }
export async function approveLearningStrategy(userId: string, strategyId: string) {
  const strategies = await listLearningStrategies(userId)
  const selected = strategies.find(item => item.id === strategyId)
  if (!selected) throw new Error('That strategy version does not belong to this account.')
  for (const item of strategies.filter(entry => entry.skill === selected.skill && entry.state === 'active')) await setStrategyState(item, 'rolled_back')
  await setStrategyState(selected, 'active')
  return { ...selected, state: 'active' as const }
}
export async function rollbackLearningStrategy(userId: string, skill: LearningSkill) {
  const strategies = await listLearningStrategies(userId)
  const current = strategies.find(item => item.skill === skill && item.state === 'active')
  if (current) await setStrategyState(current, 'rolled_back')
  const prior = current ? strategies.find(item => item.skill === skill && item.state === 'rolled_back' && item.version < current.version) : undefined
  if (prior) { await setStrategyState(prior, 'active'); return { ...prior, state: 'active' as const } }
  return undefined
}

export async function approvedLearningInstruction(userId: string, skill: LearningSkill) {
  const active = (await listLearningStrategies(userId)).find(item => item.skill === skill && item.state === 'active')
  return active ? strategyText[active.strategyId] : ''
}

export function summarizeLearning(events: LearningOutcome[], strategies: LearningStrategy[]) {
  return LEARNING_SKILLS.map(skill => {
    const samples = events.filter(item => item.skill === skill)
    return { skill, measuredTasks: samples.length, successfulTasks: samples.filter(item => item.success).length, failedTasks: samples.filter(item => !item.success).length, feedbackCount: samples.filter(item => !!item.feedback).length, active: strategies.find(item => item.skill === skill && item.state === 'active'), proposed: strategies.filter(item => item.skill === skill && item.state === 'proposed') }
  })
}

export async function syncLearningWithSupabase(userId: string) {
  if (!authClient) return { synced: false, reason: 'Supabase is not configured.' }
  const { data, error } = await authClient.auth.getUser()
  if (error || data.user?.id !== userId) throw new Error('Learning sync requires the currently authenticated account.')
  const outcomes = await listLearningOutcomes(userId)
  const strategies = await listLearningStrategies(userId)
  const { error: syncError } = await authClient.rpc('jarvis_learning_sync', { p_events: outcomes, p_strategies: strategies })
  if (syncError) throw new Error('Supabase learning sync is unavailable. Apply the learning migration before syncing.')
  return { synced: true, outcomes: outcomes.length, strategies: strategies.length }
}

export async function importLearningFromSupabase(userId: string) {
  if (!authClient) return { events: 0, strategies: 0 }
  const { data, error } = await authClient.auth.getUser()
  if (error || data.user?.id !== userId) throw new Error('Learning sync requires the currently authenticated account.')
  const { data: remote, error: readError } = await authClient.rpc('jarvis_learning_read')
  if (readError) throw new Error('Could not read this account’s synchronized learning records.')
  const payload = remote as { events?: LearningOutcome[]; strategies?: LearningStrategy[] } | null
  for (const event of payload?.events || []) if (event.userId === userId && LEARNING_SKILLS.includes(event.skill)) await put(EVENTS, event)
  for (const strategy of payload?.strategies || []) if (strategy.userId === userId && LEARNING_SKILLS.includes(strategy.skill)) await put(STRATEGIES, strategy)
  return { events: payload?.events?.length || 0, strategies: payload?.strategies?.length || 0 }
}

export async function getLearningActorId() {
  if (authClient) {
    // Local strategies must stay tied to the same account even offline.
    // Remote reads and writes still validate against getUser above.
    const {data,error}=await authClient.auth.getSession()
    if(error||!data.session?.user.id)throw new Error('Sign in to load personal learning.')
    return data.session.user.id
  }
  const key = 'jarvis.learning.device-id.v1'
  let id = localStorage.getItem(key)
  if (!id) { id = `device-${crypto.randomUUID()}`; localStorage.setItem(key, id) }
  return id
}

export async function clearAccountLearning(owner:string){
  const database=await db()
  try{
    const tx=database.transaction([EVENTS,STRATEGIES],'readwrite')
    await new Promise<void>((resolve,reject)=>{
      tx.oncomplete=()=>resolve()
      tx.onabort=()=>reject(new Error('Could not clear account learning.'))
      for(const store of [EVENTS,STRATEGIES]){
        const request=tx.objectStore(store).openCursor()
        request.onsuccess=()=>{
          const cursor=request.result
          if(!cursor)return
          if(cursor.value.userId===owner)cursor.delete()
          cursor.continue()
        }
      }
    })
  }finally{database.close()}
}
