import { Capacitor, registerPlugin } from '@capacitor/core'

export type PermissionStatus = { microphone:string; speech:string; notifications:string }
type ReminderPlugin = {
  appIcon(input:{light?:boolean}):Promise<{available:boolean;light:boolean}>
  permissionStatus():Promise<PermissionStatus>
  responseCache(input:{clear:boolean}):Promise<{bytes:number}>
  openSettings():Promise<void>
  downloadAlerts(input:{enabled?:boolean}):Promise<{enabled:boolean}>
  taskCompleted(input:{id:string}):Promise<{submitted:boolean}>
  requestPermission(): Promise<{ granted: boolean }>
  schedule(input: { id: string; title: string; dueAt: number }): Promise<{ scheduled: boolean }>
  cancel(input: { id: string }): Promise<{ cancelled: boolean }>
}
const NativeReminders = registerPlugin<ReminderPlugin>('JarvisNotifications')

export const appIcon = (light?:boolean) => NativeReminders.appIcon({light})

export function permissionStatus() {
  return NativeReminders.permissionStatus()
}

export function openAppSettings() {
  return NativeReminders.openSettings()
}

export async function scheduleReminder(id: string, title: string, dueAt: string): Promise<'scheduled' | 'not-native' | 'no-time'> {
  if (!Capacitor.isNativePlatform()) return 'not-native'
  const timestamp = new Date(dueAt).getTime()
  if (!Number.isFinite(timestamp) || timestamp <= Date.now()) return 'no-time'
  const permission = await NativeReminders.requestPermission()
  if (!permission.granted) throw new Error('Notifications are disabled. Enable them in iPhone Settings to receive reminders.')
  const scheduled = await NativeReminders.schedule({ id, title, dueAt: timestamp })
  if (!scheduled.scheduled) throw new Error('iOS did not confirm that this reminder was scheduled.')
  return 'scheduled'
}

export async function cancelReminder(id: string) {
  if (Capacitor.isNativePlatform() && !(await NativeReminders.cancel({ id })).cancelled) {
    throw new Error('iOS could not confirm cancellation.')
  }
}

export async function requestNotifications(){
  if(!Capacitor.isNativePlatform()||!(await NativeReminders.requestPermission()).granted)throw new Error('Allow notifications in iPhone Settings.')
}

export async function downloadAlerts(enabled?:boolean){
  if(enabled)await requestNotifications()
  const value=await NativeReminders.downloadAlerts(enabled===undefined?{}:{enabled})
  return value.enabled
}

export async function notifyCompleted(id:string){
  if(!Capacitor.isNativePlatform())return
  if (!(await NativeReminders.taskCompleted({id})).submitted) throw new Error('iOS did not accept the completion alert.')
}

export async function responseCache(clear=false){
  if(!Capacitor.isNativePlatform())return 0
  return (await NativeReminders.responseCache({clear})).bytes
}
