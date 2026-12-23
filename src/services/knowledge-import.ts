import { splitDocumentText, type KnowledgeDocument } from './assistant-data'
const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024
const CHUNK = 1500

export async function importKnowledgeFile(file: File): Promise<KnowledgeDocument> {
  const base = { id: crypto.randomUUID(), name: file.name, mimeType: file.type || 'application/octet-stream', bytes: file.size, importedAt: Date.now() }
  try {
    if (file.size > MAX_DOCUMENT_BYTES) throw new Error('File exceeds the 20 MB local import limit.')
    const extension = file.name.toLocaleLowerCase().split('.').pop()
    if (!['txt', 'md', 'markdown', 'pdf', 'docx'].includes(extension || '')) throw new Error('Supported formats are PDF, DOCX, TXT, and Markdown.')
    const pages: { text: string; page?: number }[] = []
    if (extension === 'pdf') {
      const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.mjs?url')])
      GlobalWorkerOptions.workerSrc = worker.default
      const data = await file.arrayBuffer()
      const pdf = await getDocument({ data }).promise
      try {
        for (let page = 1; page <= pdf.numPages; page++) {
          const content = await (await pdf.getPage(page)).getTextContent()
          const text = content.items.map(item => 'str' in item ? item.str : '').join(' ').trim()
          if (text) pages.push({ text, page })
        }
      } finally { await pdf.cleanup() }
      if (!pages.length) throw new Error('This PDF contains no selectable text. Scanned-page OCR is not available yet.')
    } else if (extension === 'docx') {
      const { default: mammoth } = await import('mammoth')
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
      pages.push({ text: result.value })
    } else pages.push({ text: await file.text() })
    const chunks = pages.flatMap(page => {
      const split = splitDocumentText(page.text, page.page)
      if (!page.page) return split
      return split.map(chunk => ({ ...chunk, page: page.page }))
    })
    if (!chunks.length) throw new Error('No readable text was found in this document.')
    return { ...base, status: 'indexed', chunks }
  } catch (error) { return { ...base, status: 'failed', error: error instanceof Error ? error.message : String(error), chunks: [] } }
}

export const knowledgeDocumentSizeLimit = MAX_DOCUMENT_BYTES
