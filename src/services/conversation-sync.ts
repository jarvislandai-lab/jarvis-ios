import { validHistory } from './storage.ts'
import type { Conversation } from './types.ts'
import { authClient } from './auth.ts'

type ConversationRow = { user_id: string; id: string; title: string; dot: Conversation['dot']; messages: Conversation['messages']; updated_at: string; pinned: boolean; created_at?: string }

function clientFor(userId: string) {
  if (!authClient) throw new Error('Conversation sync requires the configured Supabase account service.')
  return { client: authClient as any, userId }
}

async function verifyOwner(userId: string) {
  if (!authClient) throw new Error('Conversation sync requires the configured Supabase account service.')
  const { data, error } = await authClient.auth.getUser()
  if (error) throw error
  if (!data.user || data.user.id !== userId) throw new Error('The active account changed. Conversation sync was stopped.')
}

export async function loadAccountConversations(userId: string): Promise<Conversation[]> {
  await verifyOwner(userId)
  const { client } = clientFor(userId)
  const { data, error } = await client.from('jarvis_conversations').select('user_id,id,title,dot,messages,updated_at,pinned,created_at').eq('user_id', userId).order('updated_at', { ascending: false }).limit(100)
  if (error) throw error
  return validHistory((data as ConversationRow[] || []).filter(row => row.user_id === userId && Array.isArray(row.messages)).map(row => ({ id: row.id, title: row.title, dot: row.dot, messages: row.messages, updatedAt: Date.parse(row.updated_at) || Date.now(), pinned: row.pinned === true, temporary: false })))
}

export async function saveAccountConversations(userId: string, conversations: Conversation[]): Promise<void> {
  await verifyOwner(userId)
  const persistent = conversations.filter(item => !item.temporary && item.messages.length > 0)
  if (!persistent.length) return
  const { client } = clientFor(userId)
  const rows: ConversationRow[] = persistent.map(item => ({ user_id: userId, id: item.id, title: item.title, dot: item.dot, messages: item.messages, updated_at: new Date(item.updatedAt).toISOString(), pinned: item.pinned === true }))
  const { error } = await client.from('jarvis_conversations').upsert(rows, { onConflict: 'user_id,id' })
  if (error) throw error
}

export async function deleteAccountConversation(userId: string, conversationId: string): Promise<void> {
  await verifyOwner(userId)
  const { client } = clientFor(userId)
  const { error } = await client.from('jarvis_conversations').delete().eq('user_id', userId).eq('id', conversationId)
  if (error) throw error
}

export async function deleteLoadedConversations(userId:string,ids:string[]){
  if(!ids.length)return
  await verifyOwner(userId)
  const {client}=clientFor(userId)
  const {error}=await client.from('jarvis_conversations').delete().eq('user_id',userId).in('id',ids)
  if(error)throw error
}
