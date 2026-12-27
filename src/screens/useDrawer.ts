import {useEffect, useRef, useState} from 'react'
import {drawerProgress, horizontal, shouldCloseDrawer, shouldOpenDrawer} from '../services/navigation'

export function useDrawer(open:boolean, setOpen:(next:boolean)=>void, snap:()=>void) {
  const [root,shell]=useState<HTMLDivElement|null>(null)
  const [preview,setPreview]=useState(false)
  const feedback=useRef(snap)
  feedback.current=snap
  useEffect(()=>{
    if(!root)return
    let start:Touch|undefined, time=0, last=0, x=0, velocity=0, dragging=false
    const blocked=()=>document.body.classList.contains('jarvis-keyboard-open') ||
      document.activeElement?.matches('input,textarea,select,[contenteditable=true]') ||
      root.querySelector('dialog[open]:not(.jarvis-drawer-backdrop),[role=dialog]:not(dialog),.jarvis-account-menu,.home-tools-menu,.home-attach-menu,.topbar-model-menu,.settings-page')
    function cancel(){
      start=undefined
      if(!dragging)return
      dragging=false
      root?.removeAttribute('data-drag')
      root?.style.removeProperty('--progress')
      setPreview(false)
    }
    function begin(e:TouchEvent){
      cancel()
      const t=e.touches[0]
      if(e.touches.length!==1 || blocked() || (!open && t.clientX>28))return
      start=t
      time=last=e.timeStamp
      x=t.clientX
      velocity=0
    }
    function move(e:TouchEvent){
      const t=e.touches[0]
      if(!start)return
      if(!root || !t || t.identifier!==start.identifier || blocked())return cancel()
      const dx=t.clientX-start.clientX, dy=t.clientY-start.clientY
      if(!dragging){
        if(Math.abs(dy)>9 && !horizontal(dx,dy))return cancel()
        if(!horizontal(dx,dy) || (open ? dx>0 : dx<0))return
        dragging=true
        root.dataset.drag='true'
        setPreview(true)
      }
      if(e.cancelable)e.preventDefault()
      velocity=(t.clientX-x)/Math.max(1,e.timeStamp-last)
      last=e.timeStamp
      x=t.clientX
      root.style.setProperty('--progress',String(drawerProgress(open,dx,Math.min(360,innerWidth*.88))))
    }
    function end(e:TouchEvent){
      const t=e.changedTouches[0]
      if(!dragging || !start || !t || blocked())return cancel()
      const g={startX:start.clientX,startTime:time,endX:t.clientX,endTime:e.timeStamp,
        width:Math.min(360,innerWidth*.88),dy:t.clientY-start.clientY,velocity:e.timeStamp-last>90?0:velocity}
      const change=open?shouldCloseDrawer(g):shouldOpenDrawer(g)
      cancel()
      if(change){feedback.current();setOpen(!open)}
    }
    root.addEventListener('touchstart',begin,{passive:true})
    root.addEventListener('touchmove',move,{passive:false})
    root.addEventListener('touchend',end)
    root.addEventListener('touchcancel',cancel)
    window.addEventListener('blur',cancel)
    return ()=>{
      cancel()
      root.removeEventListener('touchstart',begin)
      root.removeEventListener('touchmove',move)
      root.removeEventListener('touchend',end)
      root.removeEventListener('touchcancel',cancel)
      window.removeEventListener('blur',cancel)
    }
  },[root,open,setOpen])
  return {shell,preview}
}
