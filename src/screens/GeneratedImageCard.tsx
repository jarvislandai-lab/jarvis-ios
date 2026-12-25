import { useRef, useState } from 'react'
import { X, Download, Expand, Info, RotateCcw, Share2 } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import type { GeneratedImage } from '../services/generated-images'

export function GeneratedImageCard({ image, onRegenerate }: { image: GeneratedImage; onRegenerate?: (image: GeneratedImage) => void }) {
  const [status, setStatus] = useState('')
  const [showPrompt, setShowPrompt] = useState(false)
  const source = `data:${image.mimeType};base64,${image.dataBase64}`
  const viewer = useRef<HTMLDialogElement>(null)
  const [viewing,setViewing]=useState(false)
  const open = () => { setViewing(true);viewer.current?.showModal() }
  const save = async (share = true) => {
    try {
      if (!Capacitor.isNativePlatform()) {
        const link = document.createElement('a')
        link.href = source
        link.download = `jarvis-image-${image.createdAt}.${image.mimeType.split('/')[1] || 'png'}`
        link.click()
      } else {
        const path = `JARVIS/Generated Images/jarvis-image-${image.createdAt}.${image.mimeType.split('/')[1] || 'png'}`
        const directory=share?Directory.Cache:Directory.Documents
        const result = await Filesystem.writeFile({ path, data: image.dataBase64, directory, recursive: true })
        if (share) {
          try { await Share.share({ title: 'JARVIS generated image', url: result.uri, dialogTitle: 'Save or share image' }) }
          finally { await Filesystem.deleteFile({path,directory}) }
          setStatus('Share sheet closed.')
          return
        }
      }
      setStatus(Capacitor.isNativePlatform() ? 'Saved in JARVIS Documents.' : 'Download requested.')
    } catch (cause) { setStatus(cause instanceof Error ? `Could not save image: ${cause.message}` : 'Could not save image.') }
  }
  return <figure className="generated-image-card">
    <img src={source} alt="Image generated in this JARVIS conversation" loading="lazy" decoding="async" onClick={open}/>
    <figcaption><span>Generated with {image.model}</span><div>
      <button type="button" onClick={open} aria-label="Open generated image full size"><Expand size={14}/></button>
      <button type="button" onClick={() => void save()} aria-label="Save or share generated image"><Share2 size={14}/></button>
      {onRegenerate && <button type="button" onClick={() => onRegenerate(image)} aria-label="Generate a variation"><RotateCcw size={14}/></button>}
      <button type="button" onClick={() => setShowPrompt(value => !value)} aria-label="Show image prompt details" aria-expanded={showPrompt}><Info size={14}/></button>
      <button type="button" onClick={() => void save(false)} aria-label="Download generated image"><Download size={14}/></button>
    </div></figcaption>
    <dialog onClose={()=>setViewing(false)} ref={viewer} className="image-viewer" aria-label="Full size image">
      <button onClick={() => viewer.current?.close()} aria-label="Close full size image"><X size={22}/></button>
      {viewing&&<img src={source} decoding="async" alt={image.prompt}/>}
    </dialog>
    {showPrompt && <p className="generated-image-prompt">{image.prompt}
      {image.seed !== undefined && <><br/>{image.width} x {image.height} / {image.steps} steps / Seed {image.seed}</>}
      {image.durationMs !== undefined && <> / {(image.durationMs / 1000).toFixed(1)} s</>}
      {image.negativePrompt && <><br/>Negative prompt: {image.negativePrompt}</>}
    </p>}
    {status && <small className="generated-image-status" role="status">{status}</small>}
  </figure>
}
