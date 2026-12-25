import { useState } from 'react'
import { Download, Expand, Info, RotateCcw, Share2 } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import type { GeneratedImage } from '../services/generated-images'

export function GeneratedImageCard({ image, onRegenerate }: { image: GeneratedImage; onRegenerate?: (image: GeneratedImage) => void }) {
  const [status, setStatus] = useState('')
  const [showPrompt, setShowPrompt] = useState(false)
  const source = `data:${image.mimeType};base64,${image.dataBase64}`
  const open = () => window.open(source, '_blank', 'noopener,noreferrer')
  const save = async () => {
    try {
      if (!Capacitor.isNativePlatform()) {
        const link = document.createElement('a')
        link.href = source
        link.download = `jarvis-image-${image.createdAt}.${image.mimeType.split('/')[1] || 'png'}`
        link.click()
      } else {
        const path = `JARVIS/Generated Images/jarvis-image-${image.createdAt}.${image.mimeType.split('/')[1] || 'png'}`
        const result = await Filesystem.writeFile({ path, data: image.dataBase64, directory: Directory.Documents, recursive: true })
        await Share.share({ title: 'JARVIS generated image', url: result.uri, dialogTitle: 'Save or share image' })
      }
      setStatus('Image saved or shared.')
    } catch (cause) { setStatus(cause instanceof Error ? `Could not save image: ${cause.message}` : 'Could not save image.') }
  }
  return <figure className="generated-image-card">
    <img src={source} alt="Image generated in this JARVIS conversation" loading="lazy" onClick={open}/>
    <figcaption><span>Generated with {image.model}</span><div>
      <button type="button" onClick={open} aria-label="Open generated image full size"><Expand size={14}/></button>
      <button type="button" onClick={() => void save()} aria-label="Save or share generated image"><Share2 size={14}/></button>
      {onRegenerate && <button type="button" onClick={() => onRegenerate(image)} aria-label="Generate a variation"><RotateCcw size={14}/></button>}
      <button type="button" onClick={() => setShowPrompt(value => !value)} aria-label="Show image prompt details" aria-expanded={showPrompt}><Info size={14}/></button>
      <a href={source} download={`jarvis-image-${image.createdAt}.${image.mimeType.split('/')[1] || 'png'}`} aria-label="Download generated image"><Download size={14}/></a>
    </div></figcaption>
    {showPrompt && <p className="generated-image-prompt">Prompt: {image.prompt}</p>}
    {status && <small className="generated-image-status" role="status">{status}</small>}
  </figure>
}
