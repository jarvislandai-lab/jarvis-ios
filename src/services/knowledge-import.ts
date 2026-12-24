import { splitDocumentText, type KnowledgeDocument } from './assistant-data'
import { strFromU8, unzipSync } from 'fflate'
import { Capacitor, registerPlugin } from '@capacitor/core'
const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024
const NativeVision = registerPlugin<{ recognizeText(input: { imageBase64: string }): Promise<{ text: string }> }>('JarvisVoice')

const bytesToBase64 = (bytes: Uint8Array) => {
  let binary = ''
  for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000))
  return btoa(binary)
}
async function recognizeText(imageBase64: string) {
  if (!Capacitor.isNativePlatform()) throw new Error('Scanned-page OCR requires the native iOS app and its on-device Vision engine.')
  return (await NativeVision.recognizeText({ imageBase64 })).text.trim()
}
export const recognizeImageText = recognizeText

export async function importKnowledgeFile(file: File): Promise<KnowledgeDocument> {
  const base = { id: crypto.randomUUID(), name: file.name, mimeType: file.type || 'application/octet-stream', bytes: file.size, importedAt: Date.now() }
  try {
    if (file.size > MAX_DOCUMENT_BYTES) throw new Error('File exceeds the 20 MB local import limit.')
    const extension = file.name.toLocaleLowerCase().split('.').pop()
    if (!['txt', 'md', 'markdown', 'pdf', 'docx', 'csv', 'json', 'xlsx', 'xls', 'pptx'].includes(extension || '')) throw new Error('Supported formats are PDF, DOCX, XLSX, XLS, PPTX, CSV, JSON, TXT, and Markdown. Legacy DOC and PPT files are not supported.')
    const pages: { text: string; page?: number }[] = []
    if (extension === 'pdf') {
      const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.mjs?url')])
      GlobalWorkerOptions.workerSrc = worker.default
      const data = await file.arrayBuffer()
      const pdf = await getDocument({ data }).promise
      try {
        for (let page = 1; page <= pdf.numPages; page++) {
          const content = await (await pdf.getPage(page)).getTextContent()
          let text = content.items.map(item => 'str' in item ? item.str : '').join(' ').trim()
          if (!text && Capacitor.isNativePlatform()) {
            const viewport = (await pdf.getPage(page)).getViewport({ scale: 1.6 })
            const canvas = document.createElement('canvas')
            canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height)
            const context = canvas.getContext('2d')
            if (!context) throw new Error(`Could not render PDF page ${page} for on-device OCR.`)
            await (await pdf.getPage(page)).render({ canvas, canvasContext: context, viewport }).promise
            text = await recognizeText(canvas.toDataURL('image/jpeg', 0.88).split(',')[1] || '')
            canvas.width = 0; canvas.height = 0
          }
          if (text) pages.push({ text, page })
        }
      } finally { await pdf.cleanup() }
      if (!pages.length) throw new Error(Capacitor.isNativePlatform() ? 'This PDF contains no readable text, even after on-device OCR.' : 'This PDF is scanned. Open it in the native iOS app to run on-device OCR.')
    } else if (extension === 'docx') {
      const { default: mammoth } = await import('mammoth')
      const data = await file.arrayBuffer()
      const result = await mammoth.extractRawText({ arrayBuffer: data })
      const html = await mammoth.convertToHtml({ arrayBuffer: data })
      const structured = document.createElement('div')
      structured.innerHTML = html.value.replace(/<\/(?:td|th)>/gi, '\t').replace(/<\/tr>/gi, '\n').replace(/<\/p>/gi, '\n')
      pages.push({ text: structured.textContent?.trim() || result.value })
      if (Capacitor.isNativePlatform()) {
        const archive = unzipSync(new Uint8Array(data))
        const media = Object.keys(archive).filter(name => /^word\/media\/[^/]+\.(?:png|jpe?g|tiff?)$/i.test(name)).sort()
        for (const name of media) {
          const text = await recognizeText(bytesToBase64(archive[name]))
          if (text) pages.push({ text: `Text from embedded document image (${name.split('/').pop()}): ${text}` })
        }
      }
    } else if (extension === 'xlsx' || extension === 'xls') {
      const XLSX = await import('xlsx')
      const book = XLSX.read(await file.arrayBuffer(), { type: 'array' })
      for (const name of book.SheetNames) {
        const csv = XLSX.utils.sheet_to_csv(book.Sheets[name])
        if (csv.trim()) pages.push({ text: `Sheet: ${name}\n${csv}` })
      }
    } else if (extension === 'pptx') {
      const archive = unzipSync(new Uint8Array(await file.arrayBuffer()))
      const slides = Object.keys(archive).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort((a, b) => Number(a.match(/slide(\d+)/)?.[1]) - Number(b.match(/slide(\d+)/)?.[1]))
      for (const [index, name] of slides.entries()) {
        const xml = strFromU8(archive[name])
        const text = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map(match => match[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")).join(' ')
        if (text.trim()) pages.push({ text: `Slide ${index + 1}: ${text}` })
      }
      const charts = Object.keys(archive).filter(name => /^ppt\/charts\/chart\d+\.xml$/.test(name)).sort()
      for (const name of charts) {
        const xml = strFromU8(archive[name])
        const values = [...xml.matchAll(/<c:v>([\s\S]*?)<\/c:v>/g)].map(match => match[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))
        if (values.length) pages.push({ text: `Chart data (${name.split('/').pop()}): ${values.join(', ')}` })
      }
      const media = Object.keys(archive).filter(name => /^ppt\/media\/[^/]+\.(?:png|jpe?g|tiff?)$/i.test(name)).sort()
      for (const name of media) {
        if (!Capacitor.isNativePlatform()) continue
        const text = await recognizeText(bytesToBase64(archive[name]))
        if (text) pages.push({ text: `Text from embedded presentation image (${name.split('/').pop()}): ${text}` })
      }
    } else if (extension === 'json') {
      const raw = await file.text()
      pages.push({ text: JSON.stringify(JSON.parse(raw), null, 2) })
    } else if (extension === 'csv') pages.push({ text: await file.text() })
    else pages.push({ text: await file.text() })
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
