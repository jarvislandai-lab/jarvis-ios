import {Design} from './Design'
import type {Preferences} from '../services/preferences'
import {useState,useLayoutEffect,useRef,type ReactNode} from 'react'
import {X} from 'lucide-react'
export function SettingsSheet({title,close,children,prefs,change}:{prefs:Preferences;change:(patch:Partial<Preferences>)=>void;title:string;close:()=>void;children:ReactNode}){
  const [design,setDesign]=useState(false)
  const ref=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const node=ref.current
    if(!node)return
    node.showModal()
    return ()=>node.close()
  },[])
  return <dialog ref={ref} className="settings-sheet" aria-label={title} onCancel={close}>
    <section className="mobile-page settings-page">
      <header><h1>{title}</h1><button data-variant="icon" aria-label="Close" onClick={close}><X/></button></header>
      <div className="duo design-tabs"><button aria-pressed={!design} onClick={()=>setDesign(false)}>General</button><button aria-pressed={design} onClick={()=>setDesign(true)}>Orb &amp; Design</button></div>
      <div hidden={design}>{children}</div>
      {design&&<Design prefs={prefs} change={change}/>}
    </section>
  </dialog>
}
