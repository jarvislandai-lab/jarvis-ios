import { LockKeyhole, LogOut, Settings, ShieldCheck, Sparkles, UserRound, X } from 'lucide-react'

type Props = { name: string; email: string; usage: string; locale:'en'|'hy'|'ru'; onClose: () => void; onManage: () => void; onSettings: () => void; onSignOut: () => void }
const copy={
  en:{menu:'Account menu',close:'Close account menu',account:'JARVIS account',usage:'Usage limits',manage:'Manage account',settings:'Settings',upgrade:'Upgrade to JARVIS Plus',unavailable:'Unavailable',security:'Account and conversation access are protected by Supabase.',logout:'Log out'},
  hy:{menu:'Հաշվի ընտրացանկ',close:'Փակել հաշվի ընտրացանկը',account:'JARVIS հաշիվ',usage:'Օգտագործման սահմանաչափեր',manage:'Կառավարել հաշիվը',settings:'Կարգավորումներ',upgrade:'Անցնել JARVIS Plus-ին',unavailable:'Հասանելի չէ',security:'Հաշվի և զրույցների հասանելիությունը պաշտպանվում է Supabase-ով։',logout:'Դուրս գալ'},
  ru:{menu:'Меню аккаунта',close:'Закрыть меню аккаунта',account:'Аккаунт JARVIS',usage:'Лимиты использования',manage:'Управление аккаунтом',settings:'Настройки',upgrade:'Перейти на JARVIS Plus',unavailable:'Недоступно',security:'Доступ к аккаунту и чатам защищён Supabase.',logout:'Выйти'}
} as const

export function AccountMenu({ name, email, usage, locale, onClose, onManage, onSettings, onSignOut }: Props) {
  const text=copy[locale]
  return <><button className="account-menu-dismiss" onClick={onClose} aria-label={text.close}><X size={1}/></button><section className="jarvis-account-menu" aria-label={text.menu}><div className="account-menu-user"><span className="account-avatar-large">{name.trim().slice(0, 1).toUpperCase() || <UserRound size={19}/>}</span><div><strong>{name || text.account}</strong><small>{email}</small></div><button onClick={onClose} aria-label={text.close}><X size={17}/></button></div><div className="account-menu-usage"><span><ShieldCheck size={16}/>{text.usage}</span><strong>{usage}</strong></div><button onClick={onManage}><UserRound size={17}/>{text.manage}</button><button onClick={onSettings}><Settings size={17}/>{text.settings}</button><button className="account-upgrade-disabled" disabled title="No upgrade service is configured"><Sparkles size={17}/>{text.upgrade}<small>{text.unavailable}</small></button><div className="account-menu-security"><LockKeyhole size={15}/><span>{text.security}</span></div><button className="account-sign-out" onClick={onSignOut}><LogOut size={17}/>{text.logout}</button></section></>
}
