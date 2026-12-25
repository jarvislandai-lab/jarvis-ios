export type LocalImageMode = 'fast' | 'quality'

/** Expand a user's brief visual idea without changing its requested subject. */
export function professionalizeLocalImagePrompt(prompt: string): string {
  const clean = prompt.trim().replace(/\s+/g, ' ')
  if (!clean) return ''
  if (/^tonight[.!]?$/i.test(clean)) return 'Tonight: a cinematic city skyline after dusk, warm windows against a deep blue night sky, realistic reflections, balanced professional composition, and atmospheric lighting.'
  return `${clean}. Professional composition, deliberate camera framing, controlled subject-appropriate lighting, believable materials and surface detail, balanced color grading, and a polished high-detail finish. Preserve the requested subject and scene; do not introduce unrelated subjects.`
}
