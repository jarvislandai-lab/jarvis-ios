import { Capacitor, registerPlugin } from '@capacitor/core'

type ReminderPlugin = {
  requestPermission(): Promise<{ granted: boolean }>
  schedule(input: { id: string; title: string; dueAt: number }): Promise<{ scheduled: boolean }>
  cancel(input: { id: string }): Promise<{ cancelled: boolean }>
}
const NativeReminders = registerPlugin<ReminderPlugin>('JarvisNotifications')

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
  if (Capacitor.isNativePlatform()) await NativeReminders.cancel({ id })
}
