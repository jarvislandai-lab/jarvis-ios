import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { ChevronDown, ChevronUp, Film, FolderOpen, Play, Scissors, Sparkles, Upload } from 'lucide-react'
import type { StoredConversationVideo } from '../services/conversation-attachments'
import { inspectNativeVideo, type NativeVideoInfo } from '../services/native-video'

type Props = { videos: StoredConversationVideo[]; onChoosePhotos: () => void; onChooseFiles: () => void; onReorder: (id: string, direction: -1 | 1) => void; onEdit: (request: string) => void }
const requests = [
  ['Black and white', 'Make it black and white.'],
  ['Cinematic grade', 'Make it cinematic.'],
  ['Sepia', 'Apply a sepia filter.'],
  ['Trim first 5 seconds', 'Remove the first 5 seconds.'],
  ['Faster', 'Make the video faster.'],
  ['Slower', 'Make the video slower.'],
] as const

export function VideoStudioScreen({ videos, onChoosePhotos, onChooseFiles, onReorder, onEdit }: Props) {
  const [selected, setSelected] = useState(videos.at(-1)?.id || '')
  const [info, setInfo] = useState<NativeVideoInfo | null>(null)
  const [inspection, setInspection] = useState('')
  const video = videos.find(item => item.id === selected) || videos.at(-1)
  useEffect(() => {
    setInfo(null)
    if (!video?.path || !Capacitor.isNativePlatform()) { setInspection('Open this workspace on iPhone to inspect and render videos with AVFoundation.'); return }
    let active = true
    setInspection('Reading local video metadata…')
    void inspectNativeVideo(video.path).then(result => { if (active) { setInfo(result); setInspection('') } }).catch(error => { if (active) setInspection(error instanceof Error ? error.message : 'Could not inspect this video.') })
    return () => { active = false }
  }, [video?.id, video?.path])
  const source = video?.path ? Capacitor.convertFileSrc(video.path) : video?.dataBase64 ? `data:${video.mimeType};base64,${video.dataBase64}` : undefined
  return <section className="mobile-page video-studio-page">
    <header className="video-studio-heading"><div><span className="mobile-eyebrow">LOCAL AVFOUNDATION WORKSPACE</span><h1>Video Studio</h1><p>Make approved edits on this iPhone. Source clips remain unchanged.</p></div><Film size={26}/></header>
    <div className="video-studio-import"><button className="mobile-secondary-action" onClick={onChoosePhotos}><Play size={16}/> Choose videos from Photos</button><button className="mobile-secondary-action" onClick={onChooseFiles}><FolderOpen size={16}/> Import from Files</button></div>
    {video ? <>
      <article className="video-studio-preview"><video src={source} poster={video.thumbnail} controls playsInline preload="metadata"/><div><strong>{video.name}</strong><span>{video.mimeType} · {(video.bytes / 1024 / 1024).toFixed(1)} MB{video.duration ? ` · ${video.duration.toFixed(1)} s` : ''}</span>{info && <span>{Math.round(info.width)} × {Math.round(info.height)} · {info.hasAudio ? 'audio' : 'no audio track'}</span>}{inspection && <small role="status">{inspection}</small>}</div></article>
      {videos.length > 1 && <div className="video-studio-clip-list" aria-label="Conversation timeline clips">{videos.map((item, index) => <div key={item.id} className={`video-studio-timeline-clip ${item.id === video.id ? 'selected' : ''}`}><button className="video-studio-clip-select" onClick={() => setSelected(item.id)}><span>{String(index + 1).padStart(2, '0')}</span>{item.name}</button><span className="video-studio-order-controls"><button aria-label={`Move ${item.name} earlier`} disabled={index === 0} onClick={() => onReorder(item.id, -1)}><ChevronUp size={15}/></button><button aria-label={`Move ${item.name} later`} disabled={index === videos.length - 1} onClick={() => onReorder(item.id, 1)}><ChevronDown size={15}/></button></span></div>)}</div>}
      <div className="video-studio-section-title"><div><Sparkles size={16}/><strong>REGISTERED EDITS</strong></div><span>Plan then approve</span></div>
      {videos.length > 1 && <button className="video-studio-merge" onClick={() => onEdit('Merge these videos in timeline order into one MP4.')}>Merge clips in timeline order</button>}
      <div className="video-studio-operations">{requests.map(([label, request]) => <button key={label} onClick={() => onEdit(request)}><Scissors size={15}/>{label}</button>)}</div>
      <p className="mobile-info-note">Exports are separate MP4 files. Rendering progress is reported as status only; this version does not expose a native percentage or a multi-track timeline.</p>
    </> : <div className="video-studio-empty"><Film size={30}/><strong>No video in this conversation</strong><span>Import a local MP4 or MOV to start. It will appear only in this conversation.</span><button className="mobile-secondary-action" onClick={onChooseFiles}><Upload size={16}/> Select a video</button></div>}
  </section>
}
