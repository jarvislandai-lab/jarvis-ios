import test from 'node:test'
import assert from 'node:assert/strict'
import { executeLocalWorkflow, loadMemories, loadTasks, newId, parseReminder, relevantMemories, saveMemories, saveTasks, searchKnowledge, splitDocumentText } from '../src/services/assistant-data.ts'

const values = new Map()
globalThis.localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) }

test('explicit long-term memory persists and retrieves only relevant items', () => {
  const memories = [
    { id: newId(), kind: 'preference', text: 'Prefer concise laptop comparisons', createdAt: 1, updatedAt: 1 },
    { id: newId(), kind: 'fact', text: 'Works in healthcare', createdAt: 2, updatedAt: 2 },
  ]
  assert.equal(saveMemories(memories), true)
  assert.equal(loadMemories().length, 2)
  assert.deepEqual(relevantMemories(loadMemories(), 'Compare these laptops concisely').map(item => item.kind), ['preference'])
})

test('reminder parser handles tomorrow with AM and PM without inventing notification support', () => {
  const now = new Date('2026-05-04T14:00:00')
  const result = parseReminder('Remind me tomorrow at 9 AM to call the bank', now)
  assert.ok(result)
  assert.equal(result.title, 'call the bank')
  const date = new Date(result.dueAt)
  assert.equal(date.getDate(), 5)
  assert.equal(date.getHours(), 9)
  assert.equal(parseReminder('Remind me tomorrow to pay a bill', now), undefined)
  assert.equal(parseReminder('Remind me tomorrow at 27:90 to call someone', now), undefined)
  const orderedTime = parseReminder('Remind me at 22:44 today to call my mom', now)
  assert.equal(orderedTime?.title, 'call my mom')
  assert.equal(new Date(orderedTime.dueAt).getHours(), 22)
  assert.equal(new Date(orderedTime.dueAt).getMinutes(), 44)
  const trailingTime = parseReminder('Remind me to call my mom at 22:44.', now)
  assert.equal(trailingTime?.title, 'call my mom')
  assert.equal(new Date(trailingTime.dueAt).getHours(), 22)
  const relative = parseReminder('Remind me in 30 minutes to check my email', now)
  assert.equal(relative?.title, 'check my email')
  assert.equal(new Date(relative.dueAt).getTime(), now.getTime() + 30 * 60 * 1000)
})

test('document search returns exact source and page references for keyword matches', () => {
  const documents = [{ id: 'doc1', name: 'Plan.pdf', mimeType: 'application/pdf', bytes: 30, importedAt: 1, status: 'indexed', chunks: [{ text: 'The project budget is 120000 dollars.', page: 4 }, { text: 'The launch is planned for June.', page: 6 }] }]
  const hits = searchKnowledge(documents, 'What is the project budget?')
  assert.equal(hits.length, 1)
  assert.equal(hits[0].documentName, 'Plan.pdf')
  assert.equal(hits[0].page, 4)
  assert.match(hits[0].text, /120000/)
  assert.deepEqual(searchKnowledge(documents, 'unknown phrase'), [])
})

test('document chunks are bounded, and local workflow execution uses saved data', () => {
  const chunks = splitDocumentText('x'.repeat(3201), 3)
  assert.deepEqual(chunks.map(item => item.text.length), [1500, 1500, 201])
  assert.ok(chunks.every(item => item.page === 3))
  const tasks = [{ id: '1', title: 'Call bank', detail: '', category: 'Personal', priority: 'high', dueAt: '', completed: false, createdAt: 1, subtasks: [] }]
  saveTasks(tasks)
  assert.match(executeLocalWorkflow({ id: 'w', name: 'Tasks', description: '', trigger: 'manual', triggerAt: '', action: 'list-open-tasks', enabled: true, requiresApproval: false, createdAt: 1 }, loadTasks(), []), /Call bank/)
  assert.throws(() => executeLocalWorkflow({ id: 'w', name: 'Tasks', description: '', trigger: 'manual', triggerAt: '', action: 'list-open-tasks', enabled: false, requiresApproval: false, createdAt: 1 }, tasks, []), /disabled/)
  assert.throws(() => executeLocalWorkflow({ id: 'w', name: 'Tasks', description: '', trigger: 'manual', triggerAt: '', action: 'list-open-tasks', enabled: true, requiresApproval: true, createdAt: 1 }, tasks, []), /Approval/)
})
