import { useEffect, useState } from 'react'
import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { presets, type LocalImageMode } from '../services/local-image-prompt'
import {authClient,updateAccount} from '../services/auth'
import { bounded,portablePreferences,conversationExport, type Preferences } from '../services/preferences'
import { cancelReminder, requestNotifications, downloadAlerts } from '../services/reminders'
import type { AssistantTask } from '../services/assistant-data'
import type { Conversation } from '../services/types'
import type { MobileTheme } from '../services/storage'

export type Change=(patch:Partial<Preferences>)=>void
type Props={prefs:Preferences; change:Change; theme:MobileTheme; setTheme:(theme:MobileTheme)=>void}
export function Choices({prefs,change,theme,setTheme}:Props){
  return <>
    <label>Interface and reply language<select value={prefs.language} onChange={e=>change({language:e.target.value})}>
      <option value="auto">Automatic</option><option value="en">English</option><option value="hy">Հայերեն</option><option value="ru">Русский</option>
    </select></label>
    <small>Home and navigation support three languages. Some screens use English.</small>
    <label>Appearance<select value={theme} onChange={e=>setTheme(e.target.value as MobileTheme)}>
      <option value="system">System</option><option value="midnight">Dark</option><option value="light">Light</option>
      {['blue','violet','cyan','glass','minimal'].map(value=><option key={value}>{value}</option>)}
    </select></label>
    <label>Response style<select value={prefs.style} onChange={e=>change({style:e.target.value})}>
      {['natural','formal','friendly','technical'].map(v=><option key={v} value={v}>{v[0].toUpperCase()+v.slice(1)}</option>)}
    </select></label>
  </>
}
export function PreferencesPanel(props:Props & {items:Conversation[]; tasks:AssistantTask[]; onManage:()=>void; onClear:()=>void; onTasksOff:()=>void; openAccount:()=>void; onTemporary:()=>void}){
  const {prefs:p,change}=props
  const [network,setNetwork]=useState(navigator.onLine)
  const [version,setVersion]=useState('Web preview')
  const [downloads,setDownloads]=useState<boolean>()
  const [storage,setStorage]=useState('Unavailable')
  const [status,setStatus]=useState('')
  const [working,setWorking]=useState(false)
  useEffect(()=>{
    const update=()=>setNetwork(navigator.onLine)
    addEventListener('online',update); addEventListener('offline',update)
    if(Capacitor.isNativePlatform()) void downloadAlerts().then(setDownloads).catch(()=>setDownloads(undefined))
    if(Capacitor.isNativePlatform()) void App.getInfo().then(info=>setVersion(info.version+' ('+info.build+')')).catch(()=>setVersion('Unavailable'))
    void navigator.storage?.estimate?.().then(info=>{if(info.usage!==undefined)setStorage((info.usage/1048576).toFixed(1)+' MB')}).catch(()=>setStorage('Unavailable'))
    return ()=>{removeEventListener('online',update);removeEventListener('offline',update)}
  },[])
  const run=async(fn:()=>Promise<string>)=>{
    if(working)return
    setWorking(true);setStatus('')
    try{setStatus(await bounded(fn(),30000))}catch(e){setStatus(e instanceof Error?e.message:'Operation failed. Please try again.')}finally{setWorking(false)}
  }
  const exportData=async()=>{
    const data=conversationExport(props.items)
    if(Capacitor.isNativePlatform()){
      const path='chats-'+crypto.randomUUID()+'.json'
      const {uri}=await Filesystem.writeFile({directory:Directory.Cache,path,data,encoding:Encoding.UTF8})
      try{await Share.share({url:uri,title:'JARVIS chat export'})}
      finally{await Filesystem.deleteFile({directory:Directory.Cache,path})}
    }else{
      const link=document.createElement('a')
      link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}))
      link.download='JARVIS-chats.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
    }
    return 'Export prepared. Check your selected destination.'
  }
  const notifications=async()=>{
    if(p.reminders){
      await Promise.all(props.tasks.filter(t=>!t.completed&&t.dueAt).map(t=>cancelReminder(t.id)))
      change({reminders:false});props.onTasksOff();return 'Scheduled reminders cancelled. Tasks are unchanged.'
    }
    await requestNotifications();change({reminders:true});return 'Notifications enabled for new reminders.'
  }
  const toggle=(key:'memory'|'reduced'|'contrast'|'haptics',text:string)=><label className="switch-line">{text}<input type="checkbox" checked={p[key]} onChange={()=>change({[key]:!p[key]})}/></label>
  return <section className="preferences">
    <button className="primary-action" onClick={props.openAccount}>Profile and activity</button>
    <details open><summary>Personalize JARVIS</summary>
      <Choices {...props}/>
      <label>Response detail<select value={p.detail} onChange={e=>change({detail:e.target.value})}>{['adaptive','concise','detailed'].map(v=><option key={v} value={v}>{v[0].toUpperCase()+v.slice(1)}</option>)}</select></label>
      <details><summary>Sync response preferences</summary>
        <small>Save or restore the language, tone and detail level on your account. Instructions, memories and device settings stay here.</small>
        <button disabled={working} onClick={()=>void run(async()=>{
          await updateAccount({data:{jarvis_replies:portablePreferences(p)}})
          return 'Response preferences saved to your account.'
        })}>Save to account</button>
        <button disabled={working} onClick={()=>void run(async()=>{
          if(!authClient)throw new Error('Account service unavailable.')
          const {data,error}=await authClient.auth.getUser()
          if(error)throw error
          const profile=data.user?.user_metadata?.jarvis_replies
          if(!profile)return 'No saved response preferences were found.'
          change(portablePreferences(profile))
          return 'Response preferences restored.'
        })}>Restore from account</button>
      </details>
      <label>Custom instructions<textarea maxLength={1500} value={p.instructions} onChange={e=>change({instructions:e.target.value})}/></label>
      <small>Included in regular chats with your selected provider. Avoid entering secrets.</small>
      {toggle('memory','Use saved memory')}
      <button onClick={props.onManage}>Manage remembered information</button>
      <button onClick={props.onClear}>Clear memories and instructions</button>
    </details>
    <details><summary>Display and accessibility</summary>
      <label>Text size · {Math.round(p.scale*100)}%<input type="range" min="1" max="1.6" step="0.1" value={p.scale} onChange={e=>change({scale:Number(e.target.value)})}/></label>
      {toggle('reduced','Reduce motion')}{toggle('contrast','Increase contrast')}{Capacitor.isNativePlatform()&&toggle('haptics','Selection feedback')}
    </details>
    <details><summary>Images and reminders</summary>
      <label>Default local image quality<select value={p.quality} onChange={e=>change({quality:e.target.value as LocalImageMode})}>{Object.entries(presets).map(([v,title])=><option key={v} value={v}>{title}</option>)}</select></label>
      {Capacitor.isNativePlatform()?<>
        <button disabled={working} onClick={()=>void run(async()=>{await requestNotifications();return 'iOS notification permission granted.'})}>Request notification permission</button>
        <button disabled={working} aria-pressed={p.completionAlerts} onClick={()=>void run(async()=>{
          if(!p.completionAlerts)await requestNotifications()
          change({completionAlerts:!p.completionAlerts})
          return p.completionAlerts?'Task completion alerts off.':'Task completion alerts on.'
        })}>{p.completionAlerts?'Disable':'Enable'} task completion alerts</button>
        {downloads===undefined?<small>Model download alerts unavailable.</small>:<button disabled={working} aria-pressed={downloads} onClick={()=>void run(async()=>{
          const enabled=await downloadAlerts(!downloads)
          setDownloads(enabled)
          return enabled?'Model download alerts on.':'Model download alerts off.'
        })}>{downloads?'Disable':'Enable'} model download alerts on this device</button>}
        <small>iOS may suppress alerts while JARVIS is open. Download alerts apply to this device across accounts.</small>
        <button disabled={working} onClick={()=>void run(notifications)}>{p.reminders?'Disable and cancel task reminders':'Enable future task reminders'}</button>
      </>:<small>Task notifications require the iPhone app.</small>}
    </details>
    <details><summary>Privacy and diagnostics</summary>
      <button onClick={props.onTemporary}>Start temporary chat</button>
      <button disabled={working} onClick={()=>void run(exportData)}>Export loaded chats as JSON</button>
      <small>Includes message text and image IDs. Attachments and temporary conversations are excluded.</small>
      {Capacitor.isNativePlatform()&&<button disabled={working} onClick={()=>void run(async()=>{
        const files=await Filesystem.readdir({directory:Directory.Cache,path:''})
        const exports=files.files.filter(file=>file.type==='file'&&/^chats-[a-f0-9-]{36}\.json$/i.test(file.name)&&file.mtime<Date.now()-3600000)
        for(const file of exports)await Filesystem.deleteFile({directory:Directory.Cache,path:file.name})
        return exports.length?'Removed '+exports.length+' temporary exports.':'No stale exports found.'
      })}>Clear temporary chat exports older than one hour</button>}
      <p>Version {version} · {network?'Network detected':'Offline'} · Web storage {storage}</p>
      <button onClick={()=>void run(async()=>{await navigator.clipboard.writeText(['JARVIS',version,Capacitor.getPlatform(),network?'network detected':'offline',storage].join(' / '));return 'Diagnostics copied without account or chat content. Paste into your support request.'})}>Copy diagnostic report</button>
    </details>
    {(status||working)&&<p className="settings-result" role="status">{working?'Working…':status}</p>}
  </section>
}
