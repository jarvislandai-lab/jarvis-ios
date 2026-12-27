import {defaults,profileKey,type Preferences} from './preferences.ts'
import {DEFAULT_SETTINGS,saveSettings,type MobileSettings} from './storage.ts'

export function resetPreferences(settings:MobileSettings,prefs:Preferences) {
  // Account identity, connection details and consent choices survive a preference reset.
  const {avatar,onboarded,reminders,memory}=prefs
  const {userName,ollamaEndpoint}=settings
  return {settings:{...DEFAULT_SETTINGS,userName,ollamaEndpoint},
    prefs:{...defaults,avatar,onboarded,reminders,memory}}
}

export function persistPreferences(owner:string,settings:MobileSettings,prefs:Preferences) {
  if(!owner)throw new Error('Missing account')
  saveSettings(settings,owner)
  localStorage.setItem(profileKey(owner),JSON.stringify(prefs))
}
