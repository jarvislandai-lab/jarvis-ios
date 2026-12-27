import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Check,LoaderCircle} from 'lucide-react'
import {Capacitor} from '@capacitor/core'
import {Haptics,NotificationType} from '@capacitor/haptics'

type Props={children:ReactNode; disabled?:boolean; confirmText?:string; haptics:boolean
  variant?:'primary'|'secondary'|'icon'|'glass'|'destructive'; action:()=>Promise<boolean>}
export function ActionButton({children,disabled,confirmText,haptics,variant='secondary',action}:Props){
  const [state,set]=useState<'idle'|'busy'|'done'>('idle')
  const timer=useRef<number>(0)
  const mounted=useRef(false)
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;clearTimeout(timer.current)}},[])
  async function perform(){
    if(confirmText&&!confirm(confirmText))return
    set('busy')
    const ok=await action()
    if(!mounted.current)return
    if(!ok)return set('idle')
    set('done')
    if(haptics&&Capacitor.isNativePlatform())
      void Haptics.notification({type:NotificationType.Success}).catch(()=>console.warn('Success feedback unavailable'))
    timer.current=window.setTimeout(()=>set('idle'),1100)
  }
  return <button type="button" data-variant={variant} disabled={disabled||state!=='idle'} aria-busy={state==='busy'} onClick={()=>void perform()}>
    <span>{children}</span>
    {state==='busy'?<LoaderCircle className="working-symbol" aria-hidden/>:state==='done'?<Check className="done-symbol" aria-hidden/>:null}
  </button>
}
