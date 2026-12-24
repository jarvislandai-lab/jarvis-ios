import { useState } from 'react'
import { Download, FileText, Languages, WandSparkles } from 'lucide-react'
import { exportResumePdf, type ResumeDraft, type ResumeFormat, type ResumeLanguage } from '../services/resume'

export function ResumeExportCard({ draft, onLanguageChange }: { draft: ResumeDraft; onLanguageChange: (language: ResumeLanguage) => Promise<void> }) {
  const [format, setFormat] = useState<ResumeFormat>('modern')
  const [language, setLanguage] = useState<ResumeLanguage>(draft.language || 'en')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  if (!draft.content) return null
  const reExport = async () => {
    setBusy(true); setNotice('')
    try { await exportResumePdf(draft.content!, language, format, `${draft.data.firstName || ''}-${draft.data.lastName || ''}`) }
    catch (cause) { setNotice(cause instanceof Error ? cause.message : String(cause)) }
    finally { setBusy(false) }
  }
  const switchLanguage = async (next: ResumeLanguage) => {
    setBusy(true); setNotice('')
    try { await onLanguageChange(next); setLanguage(next) } catch (cause) { setNotice(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) }
  }
  return <section className="resume-export-card" aria-label="Resume PDF export">
    <div className="resume-export-head"><span><FileText size={17}/></span><div><strong>Resume ready</strong><small>Professional PDF · Unicode font support</small></div></div>
    <label><span>Formatting</span><select value={format} onChange={event => setFormat(event.target.value as ResumeFormat)}><option value="modern">Modern</option><option value="classic">Classic</option><option value="compact">Compact</option></select></label>
    <label><span><Languages size={14}/> Resume language</span><select value={language} onChange={event => void switchLanguage(event.target.value as ResumeLanguage)} disabled={busy}><option value="en">English</option><option value="ru">Русский</option><option value="hy">Հայերեն</option></select></label>
    <button className="resume-export-button" disabled={busy} onClick={() => void reExport()}>{busy ? <WandSparkles size={16}/> : <Download size={16}/>} {busy ? 'Preparing…' : 'Download / re-export PDF'}</button>
    {notice && <small className="resume-export-notice">{notice}</small>}
  </section>
}
