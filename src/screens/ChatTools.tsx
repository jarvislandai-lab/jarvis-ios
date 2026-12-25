import {lazy,memo,Suspense,useState} from 'react'
import {Clipboard,Share2,GitBranch,Pencil,RotateCcw,ThumbsUp,ThumbsDown} from 'lucide-react'
import {Share} from '@capacitor/share'
import { Capacitor } from '@capacitor/core'
import type { ChatMessage } from '../services/types'

const Render=lazy(()=>import('./MessageContent').then(module=>({default:module.MessageContent})))
export const Answer=memo(function Answer({text,streaming=false}:{text:string;streaming?:boolean}){
  const fallback=<div className="plain-message" dir="auto">{text}</div>
  return streaming?fallback:<Suspense fallback={fallback}><Render text={text}/></Suspense>
})

export type Action='edit'|'retry'|'branch'|'positive'|'negative'
export type Act=(message:ChatMessage,action:Action)=>void
export function ChatTools({message,act,latest,temporary}:{message:ChatMessage;act:Act;latest:boolean;temporary:boolean}){
  const [notice,setNotice]=useState('')
  const share=async(copy:boolean)=>{
    try{
      if(copy){await navigator.clipboard.writeText(message.text);setNotice('Copied')}
      else if(Capacitor.isNativePlatform())await Share.share({text:message.text})
      else if(navigator.share)await navigator.share({text:message.text})
    }catch{setNotice(copy?'Select the message to copy manually.':'Sharing cancelled or unavailable.')}
  }
  const user=message.role==='user'
  return <div className="chat-tools">
    <button aria-label="Copy message" onClick={()=>void share(true)}><Clipboard/></button>
    {(Capacitor.isNativePlatform()||typeof navigator.share==='function')&&<button aria-label="Share message" onClick={()=>void share(false)}><Share2/></button>}
    {!temporary&&<button aria-label="Branch text conversation" onClick={()=>act(message,'branch')}><GitBranch/></button>}
    {user&&!temporary&&<button aria-label="Edit in a new chat" onClick={()=>act(message,'edit')}><Pencil/></button>}
    {latest&&!message.generatedImageIds?.length&&<button aria-label="Retry last message" onClick={()=>act(message,'retry')}><RotateCcw/></button>}
    {!user&&!temporary&&<>
      <button aria-label="Helpful" onClick={()=>act(message,'positive')}><ThumbsUp/></button>
      <button aria-label="Not helpful" onClick={()=>act(message,'negative')}><ThumbsDown/></button>
    </>}
    {notice&&<small role="status">{notice}</small>}
  </div>
}
