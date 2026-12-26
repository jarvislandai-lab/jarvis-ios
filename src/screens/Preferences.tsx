import { useEffect, useRef, useState, type ReactNode } from 'react'
import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { Activity, AudioLines, Bell, Brain, ChevronDown, Cpu, HardDrive, Lock, Workflow as WorkflowIcon, type LucideIcon } from 'lucide-react'
import { authClient, updateAccount } from '../services/auth'
import { bounded, defaults, portablePreferences, conversationExport, type Preferences } from '../services/preferences'
import { cancelReminder, requestNotifications, downloadAlerts, permissionStatus, type PermissionStatus } from '../services/reminders'
import type { AssistantTask, Workflow } from '../services/assistant-data'
import type { Conversation } from '../services/types'
import type { MobileSettings, MobileTheme } from '../services/storage'
import './settings.css'

export type Change = (patch:Partial<Preferences>)=>void
type Props = { prefs:Preferences; change:Change; theme:MobileTheme; setTheme:(theme:MobileTheme)=>void }
type Speech = Pick<MobileSettings,'language'|'speechRate'|'speakReplies'|'voiceIdentifier'>
type PanelProps = Props & {
  owner:string
  items:Conversation[]
  tasks:AssistantTask[]
  onManage:()=>void
  onClear:()=>void
  onTasksOff:()=>void
  openAccount:()=>void
  onTemporary:()=>void
  onTasks:()=>void
  onAutomation:()=>void
  workflows:Workflow[]
  setWorkflows:(value:Workflow[])=>void
  providers:ReactNode
  downloads:ReactNode
  providerName:string
  providerReady:boolean
  voice:Speech
  setVoice:(patch:Partial<Speech>)=>void
  speaking:boolean
  onPreview:(text:string)=>void
  onStop:()=>void
  capabilities:{
    recognition:{language:string; available:boolean; supported:boolean; onDevice:boolean}[]
    voices:{identifier:string; name:string; language:string; quality:string}[]
  } | null
}

function Options({values}:{values:string[]}) {
  return values.map(value=><option key={value} value={value}>{value[0].toUpperCase()+value.slice(1)}</option>)
}

function ReplyChoices({prefs,change}:Props) {
  return <>
    <label>Interface and reply language<select value={prefs.language} onChange={e=>change({language:e.target.value})}>
      <option value="auto">Automatic</option><option value="en">English</option><option value="hy">Հայերեն</option><option value="ru">Русский</option>
    </select></label>
    <small>Home and navigation support three languages. Some screens use English.</small>
    <label>Response style<select value={prefs.style} onChange={e=>change({style:e.target.value})}>
      <Options values={['natural','formal','friendly','casual','technical']}/>
    </select></label>
  </>
}

// Also used during onboarding. Theme selection lives there and on Home.
export function Choices(props:Props) {
  return <>
    <ReplyChoices {...props}/>
    <label>Appearance<select value={props.theme} onChange={e=>props.setTheme(e.target.value as MobileTheme)}>
      <option value="system">System</option><option value="midnight">Dark</option><option value="light">Light</option>
      {['blue','violet','cyan','glass','minimal'].map(value=><option key={value}>{value}</option>)}
    </select></label>
  </>
}

type Section = 'personal'|'voice'|'models'|'tasks'|'alerts'|'privacy'|'storage'|'diagnostics'
type Result = {section:Section; message:string; error?:boolean}
function Group({id,icon:Icon,title,hint,result,children}:{id:Section;icon:LucideIcon;title:string;hint:string;result?:Result;children:ReactNode}) {
  return <details className="control-section" data-group={id} open={id==='personal'||undefined}>
    <summary>
      <span className="control-icon"><Icon size={21} aria-hidden/></span>
      <span><strong>{title}</strong><small>{hint}</small></span>
      <ChevronDown size={18} aria-hidden/>
    </summary>
    <div className="control-body">{children}
      {result?.section===id&&<p className="settings-result" role={result.error?'alert':'status'}>{result.message}</p>}
    </div>
  </details>
}

function Switch({checked,disabled,onChange,children}:{checked:boolean;disabled?:boolean;onChange:()=>void;children:ReactNode}) {
  return <label className="switch-line">{children}<input type="checkbox" checked={checked} disabled={disabled} onChange={onChange}/></label>
}

async function exportData(items:Conversation[]) {
  const data=conversationExport(items)
  if(Capacitor.isNativePlatform()) {
    const path='chats-'+crypto.randomUUID()+'.json'
    const {uri}=await Filesystem.writeFile({directory:Directory.Cache,path,data,encoding:Encoding.UTF8})
    try{await Share.share({url:uri,title:'JARVIS chat export'})}
    finally{await Filesystem.deleteFile({directory:Directory.Cache,path})}
  } else {
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}))
    link.download='JARVIS-chats.json';link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),5000)
  }
  return 'Export prepared. Check your selected destination.'
}

async function clearExports() {
  const files=await Filesystem.readdir({directory:Directory.Cache,path:''})
  const exports=files.files.filter(file=>file.type==='file'&&/^chats-[a-f0-9-]{36}\.json$/i.test(file.name)&&file.mtime<Date.now()-3600000)
  for(const file of exports)await Filesystem.deleteFile({directory:Directory.Cache,path:file.name})
  return exports.length?'Removed '+exports.length+' temporary exports.':'No stale exports found.'
}

const speechLanguages:Record<string,string>={'en-US':'English','ru-RU':'Русский','hy-AM':'Հայերեն'}
function SpeechControls({panel,permissions}:{panel:PanelProps;permissions?:PermissionStatus}) {
  const {voice,capabilities,prefs,change,setVoice}=panel
  const native=Capacitor.isNativePlatform()
  const voices=capabilities?.voices??[]
  const selected=voices.find(v=>v.identifier===voice.voiceIdentifier)
  const language=(selected?.language||voice.language).slice(0,2)
  const sample=language==='ru'?'Здравствуйте! Я Джарвис. Чем могу помочь?':language==='hy'?'Բարև։ Ես Ջարվիսն եմ։ Ինչո՞վ կարող եմ օգնել։':'Hello, I’m JARVIS. How can I help?'
  return <>
    {native?<p>Microphone · {permissions?.microphone??'Unknown'}<br/>Speech recognition · {permissions?.speech??'Unknown'}</p>:<p>Speech recognition and playback require the iPhone app. You can save your playback preferences here.</p>}
    <small>Start listening from the microphone in Chat. iOS will request access the first time.</small>
    <label>Recognition language<select disabled={!native||!capabilities} value={voice.language} onChange={e=>setVoice({language:e.target.value})}>
      <option value="auto">Use iPhone language</option>
      {Object.entries(speechLanguages).map(([code,name])=>{
        const info=capabilities?.recognition.find(r=>r.language===code)
        const ready=info?.onDevice&&info.available&&info.supported
        return <option key={code} value={code} disabled={!ready}>{name}{!ready?' · Unavailable':''}</option>
      })}
    </select></label>
    <label>Speaking voice<select value={voice.voiceIdentifier} disabled={!native||!capabilities} onChange={e=>setVoice({voiceIdentifier:e.target.value})}>
      <option value="">System voice</option>
      {voice.voiceIdentifier&&!selected&&<option value={voice.voiceIdentifier} disabled>Previous voice unavailable</option>}
      {voices.map(v=><option key={v.identifier} value={v.identifier}>{v.name} · {v.language} · {v.quality}</option>)}
    </select></label>
    <label>Speaking speed · {voice.speechRate.toFixed(2)}<input type="range" min=".38" max=".58" step=".01" value={voice.speechRate} onChange={e=>setVoice({speechRate:e.target.valueAsNumber})}/></label>
    <label>Pitch · {prefs.pitch.toFixed(2)}×<input type="range" min=".8" max="1.2" step=".05" value={prefs.pitch} onChange={e=>change({pitch:e.target.valueAsNumber})}/></label>
    {native&&<button onClick={()=>panel.speaking?panel.onStop():panel.onPreview(sample)}>{panel.speaking?'Stop playback':'Preview voice'}</button>}
    <Switch checked={voice.speakReplies} onChange={()=>setVoice({speakReplies:!voice.speakReplies})}>Read chat replies aloud</Switch>
    <Switch checked={prefs.interruptible} onChange={()=>change({interruptible:!prefs.interruptible})}>Interrupt by speaking</Switch>
    <small>During voice conversations you can always interrupt manually.</small>
  </>
}

export function PreferencesPanel(props:PanelProps) {
  const {prefs:p,change}=props
  const native=Capacitor.isNativePlatform()
  const [network,setNetwork]=useState(navigator.onLine)
  const [version,setVersion]=useState(native?'Checking…':'Web preview')
  const [downloads,setDownloads]=useState<boolean>()
  const [permissions,setPermissions]=useState<PermissionStatus>()
  const [storage,setStorage]=useState('Unavailable')
  const [status,setStatus]=useState<Result>()
  const [working,setWorking]=useState(false)
  const [diagnosis,setDiagnosis]=useState('Not checked')
  const busy=useRef(false)
  const mounted=useRef(false)
  const readId=useRef(0)
  const refreshPermissions=async()=>{
    if(!native)return
    const id=++readId.current
    const [result,alerts]=await Promise.allSettled([bounded(permissionStatus()),bounded(downloadAlerts())])
    if(id!==readId.current||!mounted.current)return
    setPermissions(result.status==='fulfilled'?result.value:undefined)
    setDownloads(alerts.status==='fulfilled'?alerts.value:undefined)
  }
  useEffect(()=>{
    mounted.current=true
    const update=()=>setNetwork(navigator.onLine)
    const refresh=()=>{if(!document.hidden)void refreshPermissions()}
    addEventListener('online',update); addEventListener('offline',update)
    document.addEventListener('visibilitychange',refresh)
    refresh()
    if(native)void bounded(App.getInfo()).then(info=>setVersion(info.version+' ('+info.build+')')).catch(()=>setVersion('Unavailable'))
    void navigator.storage?.estimate?.().then(info=>{if(info.usage!==undefined)setStorage((info.usage/1048576).toFixed(1)+' MB')}).catch(()=>setStorage('Unavailable'))
    return ()=>{
      mounted.current=false
      readId.current++
      removeEventListener('online',update);removeEventListener('offline',update)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[])
  const run=async(section:Section,fn:()=>Promise<string>)=>{
    if(busy.current)return
    busy.current=true
    setWorking(true);setStatus({section,message:'Working…'})
    try {
      const message=await fn()
      if(mounted.current)setStatus({section,message})
    } catch (e) {
      if(mounted.current)setStatus({section,error:true,message:e instanceof Error?e.message:'Operation failed. Please try again.'})
    } finally {
      busy.current=false
      if(mounted.current)setWorking(false)
      if(section==='alerts')void refreshPermissions()
    }
  }
  const currentUser=async()=>{
    if(!authClient)throw new Error('Account service unavailable.')
    const {data,error}=await bounded(authClient.auth.getUser())
    if(error||!mounted.current||data.user?.id!==props.owner)throw new Error('Could not verify this session. Check your connection or sign in again.')
    return data.user
  }
  const notifications=async()=>{
    if(p.reminders){
      for(const task of props.tasks.filter(t=>!t.completed&&t.dueAt))await cancelReminder(task.id)
      if(mounted.current){change({reminders:false});props.onTasksOff()}
      return 'Scheduled alerts cancelled. Tasks are unchanged.'
    }
    await requestNotifications()
    if(mounted.current)change({reminders:true})
    return 'Notifications enabled for new scheduled tasks.'
  }
  const reset=()=>{
    if(!confirm('Reset response preferences and custom instructions on this device? Saved memories will stay unchanged.'))return
    const {language,style,detail,format,personality,instructions}=defaults
    change({language,style,detail,format,personality,instructions})
    setStatus({section:'personal',message:'Default response preferences restored.'})
  }
  const ready=props.providerReady?'Ready':'Not verified'
  const report=['JARVIS '+version,Capacitor.getPlatform(),network?'Network detected':'Offline','Web storage '+storage,'Supabase '+diagnosis,props.providerName+' · '+ready]
  const active=props.tasks.filter(t=>!t.completed).length

  return <section className="preferences">
    <Group id="personal" icon={Brain} title="Personalize JARVIS" hint="Language, tone, instructions and memory" result={status}>
      <ReplyChoices {...props}/>
      <label>Dashboard theme<select value={props.theme} onChange={e=>props.setTheme(e.target.value as MobileTheme)}>
        <option value="system">System</option><option value="midnight">Dark</option><option value="light">Light</option>
        {['blue','violet','cyan','glass','minimal'].map(value=><option key={value} value={value}>{value[0].toUpperCase()+value.slice(1)}</option>)}
      </select></label>
      <label>Assistant personality<select value={p.personality} onChange={e=>change({personality:e.target.value})}>
        <Options values={['balanced','coach','analyst','creative']}/>
      </select></label>
      <label>Response detail<select value={p.detail} onChange={e=>change({detail:e.target.value})}>
        <Options values={['adaptive','concise','detailed']}/>
      </select></label>
      <label>Preferred format<select value={p.format} onChange={e=>change({format:e.target.value})}>
        <Options values={['adaptive','paragraphs','bullets','steps']}/>
      </select></label>
      <label>Custom instructions<textarea maxLength={1500} rows={4} value={p.instructions} onChange={e=>change({instructions:e.target.value})}/></label>
      <small>Included in regular chats with your selected provider. Avoid entering secrets.</small>
      <Switch checked={p.memory} onChange={()=>change({memory:!p.memory})}>Use saved memory</Switch>
      <button onClick={props.onManage}>Manage remembered information</button>
      <button className="control-danger" onClick={props.onClear}>Clear memories and instructions</button>
      <button disabled={working} onClick={reset}>Reset personalization</button>
      <details><summary>Sync response preferences</summary>
        <p>Save or restore language, tone and detail level. Other preferences, custom instructions and memories stay on this device.</p>
        <button disabled={working} onClick={()=>void run('personal',async()=>{
          await currentUser()
          await bounded(updateAccount({data:{jarvis_replies:portablePreferences(p)}}))
          return 'Response preferences saved to your account.'
        })}>Save to account</button>
        <button disabled={working} onClick={()=>void run('personal',async()=>{
          const profile=(await currentUser()).user_metadata?.jarvis_replies
          if(!profile||typeof profile!=='object'||Array.isArray(profile))return 'No saved response preferences were found.'
          change(portablePreferences(profile))
          return 'Response preferences restored.'
        })}>Restore from account</button>
      </details>
    </Group>
    <Group id="voice" icon={AudioLines} title="Voice & Speech" hint="Recognition, playback and interruption">
      <SpeechControls panel={props} permissions={permissions}/>
    </Group>
    <Group id="models" icon={Cpu} title="AI & Models" hint={props.providerName+' · '+ready}>
      <p>Choose the provider and model for your next request. Changes apply until you choose again.</p>
      {props.providers}
    </Group>
    <Group id="tasks" icon={WorkflowIcon} title="Automation & Tasks" hint={active+' open · '+props.workflows.length+' saved workflows'}>
      <Switch checked={p.confirmWorkflows} onChange={()=>change({confirmWorkflows:!p.confirmWorkflows})}>Confirm each manual run</Switch>
      <small>Only approved, read-only workflows can run. Background automation is unavailable.</small>
      {props.workflows.filter(w=>w.trigger==='manual'&&!w.requiresApproval).map(w=>
        <Switch key={w.id} checked={w.enabled} onChange={()=>props.setWorkflows(props.workflows.map(item=>item.id===w.id?{...item,enabled:!item.enabled}:item))}>{w.name}</Switch>)}
      <button onClick={props.onAutomation}>Manage workflows and run history</button>
      <button onClick={props.onTasks}>Manage tasks and due dates</button>
    </Group>
    <Group id="alerts" icon={Bell} title="Notifications" hint={native?permissions?.notifications??'Checking permission…':'Requires iPhone'} result={status}>
      {native?<><p>iOS permission · {permissions?.notifications??'Unavailable'}</p>
        <small>Change denied permissions in iPhone Settings. Turning off scheduled alerts cancels pending alerts for this profile. Re-enabling applies to future schedules.</small>
        {permissions?.notifications!=='Allowed'&&permissions?.notifications!=='Denied'&&<button disabled={working} onClick={()=>void run('alerts',async()=>{await requestNotifications();return 'Notification permission granted.'})}>Request permission</button>}
        <Switch disabled={working} checked={p.reminders} onChange={()=>void run('alerts',notifications)}>Scheduled task alerts</Switch>
        <Switch disabled={working} checked={p.completionAlerts} onChange={()=>void run('alerts',async()=>{
          if(!p.completionAlerts)await requestNotifications()
          if(mounted.current)change({completionAlerts:!p.completionAlerts})
          return p.completionAlerts?'Completion alerts disabled.':'Completion alerts enabled.'
        })}>Task completion alerts</Switch>
        {downloads===undefined?<p>Download alert status unavailable.</p>:<Switch disabled={working} checked={downloads} onChange={()=>void run('alerts',async()=>{
          const enabled=await downloadAlerts(!downloads)
          if(enabled===downloads)throw new Error('The download alert setting did not change.')
          setDownloads(enabled)
          return enabled?'Download alerts enabled.':'Download alerts disabled.'
        })}>Model download alerts on this device</Switch>}
        <button disabled={working} onClick={()=>void refreshPermissions()}>Refresh permissions</button>
      </>:<p>The iPhone app can deliver scheduled task, completion and download alerts. This preview cannot request iOS permissions.</p>}
    </Group>
    <Group id="privacy" icon={Lock} title="Privacy & Security" hint="Temporary chat, sessions and export" result={status}>
      <p>Temporary chats skip saved history, drafts, memory and custom instructions. Your provider still processes requests.</p>
      <button onClick={props.onTemporary}>Start temporary chat</button>
      <button disabled={working} onClick={()=>void run('privacy',()=>exportData(props.items))}>Export loaded chats as JSON</button>
      <p>Includes message text and image IDs. Attachments and temporary conversations are excluded.</p>
      <button onClick={props.openAccount}>Manage sessions and security</button>
      <small>Change your password, sign out other sessions or manage conversation history from your profile. Provider keys use the iOS Keychain.</small>
    </Group>
    <Group id="storage" icon={HardDrive} title="Storage & Downloads" hint={'Web storage · '+storage} result={status}>
      <p>This estimate covers web storage only. iOS manages system models separately.</p>
      {props.downloads}
      {native&&<button disabled={working} onClick={()=>void run('storage',clearExports)}>Clear temporary chat exports older than one hour</button>}
    </Group>
    <Group id="diagnostics" icon={Activity} title="Diagnostics & Advanced" hint={(network?'Network detected':'Offline')+' · '+version} result={status}>
      <p>Supabase · {diagnosis}<br/>{props.providerName} · {ready}</p>
      <small>Test inference with your selected provider in AI & Models. The connection check below verifies your current session.</small>
      <button disabled={working} onClick={()=>void run('diagnostics',async()=>{
        const started=performance.now()
        try { await currentUser() } catch(e){setDiagnosis('Unverified');throw e}
        setDiagnosis('Verified in '+Math.round(performance.now()-started)+' ms')
        return 'Supabase verified this session.'
      })}>Check Supabase connection</button>
      <button disabled={working} onClick={()=>void run('diagnostics',async()=>{
        await navigator.clipboard.writeText(report.join(' / '))
        return 'Diagnostics copied without account or chat content. Paste into your support request.'
      })}>Copy diagnostic report</button>
    </Group>
  </section>
}
