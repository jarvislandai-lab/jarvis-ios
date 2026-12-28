export type MemoryKind = 'preference' | 'fact' | 'instruction'
export type MemoryItem = { id: string; kind: MemoryKind; text: string; createdAt: number; updatedAt: number }
export type AssistantTask = { id: string; title: string; detail: string; category: string; priority: 'low' | 'normal' | 'high' | 'critical'; dueAt: string; completed: boolean; completedAt?:number; createdAt: number; notificationStatus?: 'pending' | 'scheduled' | 'failed' | 'none'; subtasks: { id: string; text: string; done: boolean }[] }
export type AssistantNote = { id: string; title: string; body: string; category: string; createdAt: number; updatedAt: number }
export type WorkflowAction = 'list-open-tasks' | 'search-notes'
export type Workflow = { id: string; name: string; description: string; trigger: 'manual' | 'daily' | 'weekly' | 'monthly' | 'once'; triggerAt: string; action: WorkflowAction; enabled: boolean; requiresApproval: boolean; createdAt: number; lastRunAt?: number; lastResult?: string }
export type KnowledgeDocument = { id: string; name: string; mimeType: string; bytes: number; importedAt: number; status: 'indexed' | 'failed'; error?: string; chunks: { text: string; page?: number }[] }

const KEYS = { memories: 'jarvis.assistant.memories.v1', tasks: 'jarvis.assistant.tasks.v1', notes: 'jarvis.assistant.notes.v1', workflows: 'jarvis.assistant.workflows.v1', documents: 'jarvis.assistant.documents.v1' } as const
function read<T>(key: string): T[] { try { const value = localStorage.getItem(key); const parsed = value ? JSON.parse(value) : []; return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.id==='string'
    && (!key.includes('.memories.') || typeof item.text==='string')
    && (!key.includes('.tasks.') || (typeof item.title==='string' && typeof item.completed==='boolean' && typeof item.detail==='string' && typeof item.dueAt==='string' && Array.isArray(item.subtasks) && item.subtasks.every((part:{text:string})=>typeof part?.text==='string')))
    && (!key.includes('.notes.') || (typeof item.title==='string' && typeof item.body==='string'))
    && (!key.includes('.workflows.') || (typeof item.name==='string'&&typeof item.description==='string'))
    && (!key.includes('.documents.') || (typeof item.name==='string' && Array.isArray(item.chunks) && item.chunks.every((part:{text:string})=>typeof part?.text==='string')))) as T[] : [] } catch { return [] } }
function write<T>(key: string, values: T[]) { try { localStorage.setItem(key, JSON.stringify(values)); return true } catch { return false } }
export const loadMemories = (id = '') => read<MemoryItem>(KEYS.memories + (id ? '.'+id : ''))
export const loadTasks = (id = '') => read<AssistantTask>(KEYS.tasks + (id ? '.'+id : ''))
export const loadNotes = (id = '') => read<AssistantNote>(KEYS.notes + (id ? '.'+id : ''))
export const loadWorkflows = (id = '') => read<Workflow>(KEYS.workflows + (id ? '.'+id : ''))
export const loadDocuments = (id = '') => read<KnowledgeDocument>(KEYS.documents + (id ? '.'+id : ''))
export const saveMemories = (v: MemoryItem[], id = '') => write(KEYS.memories + (id ? '.'+id : ''), v)
export const saveTasks = (v: AssistantTask[], id = '') => write(KEYS.tasks + (id ? '.'+id : ''), v)
export const saveNotes = (v: AssistantNote[], id = '') => write(KEYS.notes + (id ? '.'+id : ''), v)
export const saveWorkflows = (v: Workflow[], id = '') => write(KEYS.workflows + (id ? '.'+id : ''), v)
export const saveDocuments = (v: KnowledgeDocument[], id = '') => write(KEYS.documents + (id ? '.'+id : ''), v)
export const newId = () => crypto.randomUUID()

/** Explicitly saved memories only; messages are never automatically promoted. */
export function relevantMemories(memories: MemoryItem[], query: string, limit = 5): MemoryItem[] {
  const stem = (word: string) => {
    if (/^compar(?:e|ed|ing|ison|isons)$/u.test(word)) return 'compare'
    if (/^concise(?:ly)?$/u.test(word)) return 'concise'
    return word.length > 5 ? word.replace(/(ingly|edly|ments|ment|ations|ation|ly|ing|ers|ies|es|s)$/u, '') : word
  }
  const terms = new Set((query.toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).map(stem))
  return memories.map(item => {
    const words = (item.text.toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).map(stem)
    const overlap = words.reduce((score, word) => score + Number(terms.has(word)), 0)
    return { item, score: overlap + (item.kind === 'instruction' ? 0.25 : 0) }
  }).filter(row => row.score > 0).sort((a, b) => b.score - a.score || b.item.updatedAt - a.item.updatedAt).slice(0, limit).map(row => row.item)
}

const taskPattern=/^(?:please )?(?:(?:add|create) (?:a )?(?:task|to-?do)|to-?do(?=:))\b(?: to|:)?\s+(.+)$/i
const reminderPattern=/^(?:(?:can|could|would) you )?(?:please )?(?:remind me|(?:add|create|set|schedule) (?:me )?(?:a )?reminder|schedule (?:a )?(?:task|to-?do))\b[: ,]*/i
const day='(?:today|tomorrow|on \\d{4}-\\d{2}-\\d{2})'
const clock='(?:at \\d{1,2}(?::\\d{2})? *(?:am|pm)?|\\d{1,2}:\\d{2} *(?:am|pm)?|\\d{1,2} *(?:am|pm))'
const delay='(?:in|after) (\\d{1,4}|an?) *(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?)'
const time='(?:'+day+' '+clock+'|'+clock+'(?: '+day+')?|'+delay+')'
const firstTime=new RegExp('^('+time+')(?:,? |$)','i')
const lastTime=new RegExp('(?:^|,? )('+time+')$','i')
const datePart=new RegExp('\\b'+day+'\\b','i')
const recurring=/\b(?:every|daily|weekly|monthly|recurring|weekdays)\b/i
const unresolved=/\b(?:today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|on \d+|at \d+|in \d+)\b/i
export function reminderCommand(text:string){
  return reminderPattern.test(text)||taskPattern.test(text)&&(lastTime.test(text)||unresolved.test(text)||recurring.test(text))
}
export function parseReminder(text:string, now=new Date(), previous=''){
  let source=text.trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ')
  const follow=previous&&new RegExp('^'+time+'$','i').test(source)?source:''
  if(follow)source=previous.trim().replace(/[.!?]+$/,'')
  if(!reminderCommand(source)||recurring.test(source))return
  const body=(source.match(taskPattern)?.[1]||source.replace(reminderPattern,'')).replace(/^(to|for|about) /i,'')
  const first=body.match(firstTime), last=body.match(lastTime)
  let when=first?.[1]||last?.[1]||''
  let title=first?body.slice(first[0].length):last?body.slice(0,last.index):body
  if(follow){
    const d=source.match(datePart)?.[0]
    title=title.replace(datePart,'').trim()
    when=d&&!datePart.test(follow)&&!/^(in|after) /i.test(follow)?d+' '+follow:follow
  }
  title=title.trim().replace(/^(to|about|for)( |$)/i,'').trim()
  if(!title||!when||unresolved.test(title)||lastTime.test(title))return
  const relative=when.match(new RegExp('^'+delay+'$','i'))
  if(relative){
    const amount=/^a/i.test(relative[1])?1:Number(relative[1])
    if(!amount||amount>1000)return
    const unit=relative[2][0].toLowerCase()
    const date=new Date(now)
    if(unit==='d')date.setDate(date.getDate()+amount)
    else date.setTime(now.getTime()+amount*(unit==='h'?3600:unit==='m'?60:1)*1000)
    return {title,dueAt:date.toISOString()}
  }
  const d=when.match(datePart)?.[0]||'today'
  const stamp=when.replace(datePart,'').trim().replace(/^at /i,'')
  return parseClock('remind me to '+title+' '+d+' at '+stamp,now)
}

function parseClock(text:string,now:Date): { title: string; dueAt: string } | undefined {
  const source = text.trim().replace(/[.!?]+$/u, '')
  const trailingTime = source.match(/^remind me to (.+?)\s+(?:(today|tomorrow|on \d{4}-\d{2}-\d{2})\s+)?at (\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i)
  if (trailingTime) {
    const day = (trailingTime[2] || 'today').toLowerCase()
    const date = new Date(now)
    if (day === 'tomorrow') date.setDate(date.getDate() + 1)
    else if (day.startsWith('on ')) { const parsed = new Date(`${day.slice(3)}T00:00:00`); if (Number.isNaN(parsed.getTime()) || parsed.getDate()!==Number(day.slice(-2))) return undefined; date.setFullYear(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()) }
    let hour = Number(trailingTime[3]), minute = Number(trailingTime[4] || 0)
    if(trailingTime[5]&&(hour<1||hour>12))return undefined
    if (trailingTime[5]?.toLowerCase() === 'pm' && hour < 12) hour += 12
    if (trailingTime[5]?.toLowerCase() === 'am' && hour === 12) hour = 0
    if (hour > 23 || minute > 59) return undefined
    date.setHours(hour, minute, 0, 0)
    if (date.getTime() <= now.getTime()) return undefined
    return { title: trailingTime[1].trim(), dueAt: date.toISOString() }
  }
}

export function searchKnowledge(documents: KnowledgeDocument[], query: string, limit = 6) {
  const terms = (query.toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []).filter(term => !['what', 'this', 'that', 'with', 'from', 'about', 'which', 'the', 'and', 'for', 'are', 'is', 'was', 'were', 'have', 'has', 'does', 'did', 'you', 'your'].includes(term))
  if (!terms.length) return []
  return documents.filter(doc => doc.status === 'indexed').flatMap(doc => doc.chunks.map((chunk, index) => {
    const normalized = chunk.text.toLocaleLowerCase()
    const score = terms.reduce((n, term) => n + (normalized.includes(term) ? 1 : 0), 0)
    return { documentId: doc.id, documentName: doc.name, chunkIndex: index, page: chunk.page, text: chunk.text, score }
  })).filter(hit => hit.score > 0).sort((a, b) => b.score - a.score).slice(0, limit)
}

export function executeLocalWorkflow(workflow: Workflow, tasks: AssistantTask[], notes: AssistantNote[]) {
  if (!workflow.enabled) throw new Error('This workflow is disabled.')
  if (workflow.requiresApproval) throw new Error('Approval is required before running this workflow.')
  if (workflow.action === 'list-open-tasks') return tasks.filter(task => !task.completed).map(task => `${task.priority.toUpperCase()}: ${task.title}${task.dueAt ? ` · due ${new Date(task.dueAt).toLocaleString()}` : ''}`).join('\n') || 'There are no open tasks.'
  return notes.map(note => `${note.title}: ${note.body}`).join('\n') || 'There are no notes to search.'
}

export function splitDocumentText(text: string, page?: number) {
  const cleaned = text.replace(/\r/g, '').trim()
  if (!cleaned) return []
  const chunks: { text: string; page?: number }[] = []
  for (let start = 0; start < cleaned.length; start += 1500) chunks.push({ text: cleaned.slice(start, start + 1500), page })
  return chunks
}

export function parseTaskRequest(input:string){
  const text=input.trim()
  if(/^(?:(?:show|list|view) )?(?:my )?(?:open )?(?:tasks|reminders)[.!?]*$/i.test(text))
    return {kind:'list' as const,reminders:/reminders/i.test(text)}
  const title=text.match(taskPattern)?.[1]?.trim()
  if(title)return {kind:'create' as const,title}
}
