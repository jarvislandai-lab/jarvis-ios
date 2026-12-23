import { DOTS, type DotId, type InferenceProvider } from './types.ts'

export type SkydiveStep = { dot: DotId; state: 'queued' | 'running' | 'done' | 'error'; result?: string; error?: string }
export type SkydiveUpdate = (steps: SkydiveStep[], finalText?: string) => void

export async function runSkydive(task: string, provider: InferenceProvider, signal: AbortSignal, update: SkydiveUpdate, model?: string) {
  const wants = {
    research: /research|compare|sources|investigate|latest|market/i.test(task),
    business: /business|startup|launch|revenue|cost|strategy|market/i.test(task),
    security: /security|secure|privacy|threat|vulnerab/i.test(task),
    code: /code|software|app|application|debug|program|build|implement/i.test(task),
  }
  const preferredOrder = ['research', 'business', 'security', 'code'] as const
  const selected = preferredOrder.filter(id => wants[id]).map(id => DOTS.find(dot => dot.id === id)!)
  if (selected.length === 0) selected.push(DOTS.find(dot => dot.id === 'personal')!)
  const steps: SkydiveStep[] = selected.map(dot => ({ dot: dot.id, state: 'queued' }))
  const results: string[] = []
  update([...steps])
  for (let index = 0; index < selected.length; index++) {
    if (signal.aborted) throw new DOMException('Skydive task cancelled', 'AbortError')
    const dot = selected[index]
    steps[index] = { dot: dot.id, state: 'running' }; update([...steps])
    try {
      const result = await provider.generate({
        conversationId: `skydive-${crypto.randomUUID()}`,
        model,
        system: `${dot.system}\nYou are working as one specialist in a sequential local multi-agent task. Do not claim external research or actions you did not perform.`,
        prompt: `User task: ${task}\n\nPrior specialist handoff notes:\n${results.join('\n\n') || '(none)'}\n\nProvide your actual contribution and note any limits.`,
        signal,
      })
      results.push(`${dot.name}: ${result}`)
      steps[index] = { dot: dot.id, state: 'done', result }; update([...steps])
    } catch (error) {
      steps[index] = { dot: dot.id, state: 'error', error: String(error) }; update([...steps]); throw error
    }
  }
  const finalDot = DOTS.find(dot => dot.id === 'personal')!
  const finalText = selected.length === 1 ? results[0].replace(/^Personal Assistant Dot: /, '') : await provider.generate({
    conversationId: `skydive-final-${crypto.randomUUID()}`,
    model,
    system: `${finalDot.system}\nCombine only the supplied specialist results. Identify gaps and do not invent execution.`,
    prompt: `Original task: ${task}\n\nSpecialist results:\n${results.join('\n\n')}\n\nSynthesize a clear final answer.`, signal,
  })
  update([...steps], finalText)
  return { steps, finalText }
}
