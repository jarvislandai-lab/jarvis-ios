import type {Conversation} from './types'

// Only send changed rows. Serialize deletes with queued writes so an old
// request cannot re-create a conversation after the user deletes it.
export class HistoryQueue {
  private saved = new Map<string,number>()
  private removed = new Set<string>()
  private tail:Promise<void>=Promise.resolve()
  constructor(remote:Conversation[]=[]){
    this.acknowledge(remote)
  }
  private acknowledge(rows:Conversation[]){
    for(const item of rows)this.saved.set(item.id,item.updatedAt)
  }
  private enqueue(action:()=>Promise<void>){
    const next=this.tail.then(action)
    this.tail=next.catch(()=>undefined)
    return next
  }
  sync(rows:Conversation[],save:(rows:Conversation[])=>Promise<void>){
    return this.enqueue(async()=>{
      const dirty=rows.filter(item=>!item.temporary && !this.removed.has(item.id)
        && item.messages.length && item.updatedAt>(this.saved.get(item.id)??-1))
      if(!dirty.length)return
      await save(dirty)
      this.acknowledge(dirty)
    })
  }
  delete(ids:string[],remove:()=>Promise<void>){
    return this.enqueue(async()=>{
      await remove()
      for(const id of ids)this.removed.add(id)
    })
  }
}

export function restorable(item:Conversation) {
  const last=item.messages.at(-1)
  return last?.role==='assistant' && !last.text && !last.generatedImageIds?.length
    ? {...item,messages:item.messages.slice(0,-1)}
    : item
}
