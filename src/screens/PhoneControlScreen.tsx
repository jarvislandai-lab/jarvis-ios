import { Capacitor } from '@capacitor/core'
import { Browser } from '@capacitor/browser'
import { useState } from 'react'
import { ExternalLink, LockKeyhole, Monitor, ShieldAlert, Wifi } from 'lucide-react'
import { normalizeCompanionAddress } from '../services/phone-control'

const KEY = 'jarvis.ios.phone-host.v1'

export function PhoneControlScreen() {
  const [host, setHost] = useState(() => {try{return localStorage.getItem(KEY)||''}catch{return ''}})
  const [message, setMessage] = useState('')

  const openCompanion = async () => {
    let value: string
    try { value = normalizeCompanionAddress(host) } catch (error) { setMessage(String(error).replace(/^Error: /, '')); return }
    try {
      if(Capacitor.isNativePlatform())await Browser.open({url:value})
      else window.open(value,'_blank','noopener,noreferrer')
      try{localStorage.setItem(KEY,value)}catch{setMessage('The companion address could not be saved on this device.');return}
      setMessage('Complete pairing on the companion page. This app has no authenticated remote session.')
    }catch{setMessage('Could not open the companion. Check the address and network.') }
  }

  return <section className="mobile-page phone-control-page">
    <div className="settings-page-head"><div><span className="mobile-eyebrow">DESKTOP COMPANION</span><h1>Phone Control</h1></div><span className="settings-device-mark"><Monitor size={17}/></span></div>
    <p className="mobile-lede">Connect to the JARVIS companion running on a Windows PC on the same private Wi-Fi network.</p>
    <div className="phone-companion-state"><span className="phone-companion-icon"><Wifi size={21}/></span><div><strong>Not connected</strong><small>No authenticated native phone session is active.</small></div><i/></div>
    <div className="mobile-settings-group phone-connect-group">
      <div className="mobile-settings-title">PAIR WITH YOUR WINDOWS PC</div>
      <label className="phone-host-field"><span>Companion address</span><input inputMode="url" autoCapitalize="none" autoCorrect="off" placeholder="http://192.168.1.20:8765/" value={host} onChange={event => setHost(event.target.value)}/></label>
      <button className="mobile-primary" onClick={openCompanion}><ExternalLink size={16}/> Open JARVIS companion</button>
      {message && <p className="phone-feedback">{message}</p>}
    </div>
    <div className="mobile-settings-group"><div className="mobile-settings-title">PAIRING STEPS</div><ol className="phone-steps"><li>On Windows, open JARVIS → Phone Control and start a new pairing.</li><li>Keep the PC awake and both devices on the same trusted Wi-Fi.</li><li>Enter the displayed address above, open the companion page, and enter its one-time PIN there.</li></ol></div>
    <div className="mobile-info-note phone-security-note"><ShieldAlert size={17}/><span>The existing desktop companion uses one-time PIN pairing over local-network HTTP. Traffic is not end-to-end encrypted by this iOS app. Use a trusted network only; do not expose the companion port to the internet. Native in-app authenticated remote control is not implemented.</span></div>
    <div className="phone-requirement"><LockKeyhole size={15}/><span>PC control requires the Windows JARVIS service to be running. Desktop consent remains controlled on the PC.</span></div>
  </section>
}
