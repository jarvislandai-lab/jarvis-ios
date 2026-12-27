import {useLayoutEffect,useRef,type ReactNode} from 'react'
import {X} from 'lucide-react'
export function SettingsSheet({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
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
      {children}
    </section>
  </dialog>
}
