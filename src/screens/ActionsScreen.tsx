import { PhoneControlScreen } from './PhoneControlScreen'

const EXAMPLES = [
  ['Look at my screen', 'Reads your latest screenshot'],
  ['Check my new photos', 'Reads text in recent images and picks out what matters'],
  ['Open YouTube', 'Opens an app'],
  ['Write to Anna with Gmail saying I will be late', 'Prepares a draft for you to send'],
  ['Send a WhatsApp to Anna saying hello', 'Prepares a WhatsApp message'],
  ['Call Anna', 'Starts a call after you confirm'],
]
export function ActionsScreen({ run, busy }: { run: (text: string) => void; busy: boolean }) {
  return <>
    <section className="mobile-page">
      <h1>Actions</h1>
      <p className="mobile-lede">Say or type these in English. Tap one to try it.</p>
      <div className="action-list">{EXAMPLES.map(([text, note]) => <button key={text} disabled={busy} onClick={() => run(text)}><strong>{text}</strong><small>{note}</small></button>)}</div>
      <p className="mobile-info-note">For an app JARVIS does not know, make a Shortcut named “Open” plus the app name, such as “Open Bank”. iOS does not let any app watch your screen through this build, read other apps’ inboxes or press Send for you.</p>
    </section>
    <PhoneControlScreen />
  </>
}
