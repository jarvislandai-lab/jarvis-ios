import {ActionButton} from './ActionButton'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { UserRound, Palette, Activity, AudioLines, Bell, Brain, ChevronDown, Cpu, HardDrive, Info, LifeBuoy, Lock, MessageSquareWarning, Workflow as WorkflowIcon, type LucideIcon } from 'lucide-react'
import { authClient, updateAccount } from '../services/auth'
import { bounded, defaults, portablePreferences, conversationExport, localeFor, type Preferences } from '../services/preferences'
import { responseCache, cancelReminder, requestNotifications, downloadAlerts, permissionStatus, openAppSettings, type PermissionStatus } from '../services/reminders'
import { cacheSizeBytes, clearCacheStorage } from '../services/cache'
import type { AssistantTask, Workflow } from '../services/assistant-data'
import type { Conversation } from '../services/types'
import type { MobileSettings, MobileTheme } from '../services/storage'
import './settings.css'

export type Change = (patch:Partial<Preferences>)=>void
type Props = { prefs:Preferences; change:Change; theme:MobileTheme; setTheme:(theme:MobileTheme)=>void }
type Speech = Pick<MobileSettings,'language'|'speechRate'|'speakReplies'|'voiceIdentifier'>
type PanelProps = Props & {
  owner:string
  items:Conversation[]
  tasks:AssistantTask[]
  onManage:()=>void
  onClear:()=>void
  onTasksOff:()=>void
  openAccount:()=>void
  onTemporary:()=>void
  onTasks:()=>void
  onAutomation:()=>void
  workflows:Workflow[]
  setWorkflows:(value:Workflow[])=>void
  resetAppSettings:()=>void
  providers:ReactNode
  downloads:ReactNode
  providerName:string
  providerReady:boolean
  voice:Speech
  setVoice:(patch:Partial<Speech>)=>void
  speaking:boolean
  onPreview:(text:string)=>void
  onStop:()=>void
  capabilities:{
    recognition:{language:string; available:boolean; supported:boolean; onDevice:boolean}[]
    voices:{identifier:string; name:string; language:string; quality:string}[]
  } | null
}

const personalizationCopy = {
  en:{language:'Interface and reply language',automatic:'Automatic',english:'English',armenian:'Armenian',russian:'Russian',languageNote:'JARVIS currently translates the home screen and navigation into English, Armenian, and Russian. Some features remain in English.',style:'Response style',theme:'Dashboard theme',system:'System',dark:'Dark',light:'Light',blue:'Blue',violet:'Violet',cyan:'Cyan',glass:'Liquid glass',minimal:'Minimal dark',natural:'Natural',formal:'Formal',friendly:'Friendly',casual:'Casual',technical:'Technical',personality:'Assistant personality',detail:'Response detail',format:'Preferred format',custom:'Custom instructions',instructionsNote:'Included in regular chats with your selected provider. Avoid entering secrets.',balanced:'Balanced',coach:'Coach',analyst:'Analyst',creative:'Creative',adaptive:'Adaptive',concise:'Concise',detailed:'Detailed',paragraphs:'Paragraphs',bullets:'Bullets',steps:'Steps'},
  hy:{language:'Հավելվածի և պատասխանների լեզու',automatic:'Ավտոմատ',english:'Անգլերեն',armenian:'Հայերեն',russian:'Ռուսերեն',languageNote:'JARVIS-ի գլխավոր էկրանն ու նավիգացիան հասանելի են անգլերեն, հայերեն և ռուսերեն։ Որոշ գործառույթներ դեռ անգլերեն են։',style:'Պատասխանի ոճ',theme:'Վահանակի թեմա',system:'Համակարգային',dark:'Մուգ',light:'Բաց',blue:'Կապույտ',violet:'Մանուշակագույն',cyan:'Փիրուզագույն',glass:'Ապակյա',minimal:'Մուգ նվազագույն',natural:'Բնական',formal:'Պաշտոնական',friendly:'Ընկերական',casual:'Ազատ',technical:'Տեխնիկական',personality:'Օգնականի անհատականություն',detail:'Պատասխանի մանրամասնություն',format:'Նախընտրելի ձևաչափ',custom:'Անհատական հրահանգներ',instructionsNote:'Կիրառվում է ընտրված մատակարարի սովորական զրույցներում։ Մի մուտքագրեք գաղտնի տվյալներ։',balanced:'Հավասարակշռված',coach:'Ուսուցանող',analyst:'Վերլուծական',creative:'Ստեղծագործ',adaptive:'Հարմարվող',concise:'Հակիրճ',detailed:'Մանրամասն',paragraphs:'Պարբերություններ',bullets:'Կետեր',steps:'Քայլեր'},
  ru:{language:'Язык интерфейса и ответов',automatic:'Автоматически',english:'Английский',armenian:'Армянский',russian:'Русский',languageNote:'Главный экран и навигация JARVIS доступны на английском, армянском и русском. Некоторые функции пока остаются на английском.',style:'Стиль ответа',theme:'Тема панели',system:'Системная',dark:'Тёмная',light:'Светлая',blue:'Синяя',violet:'Фиолетовая',cyan:'Бирюзовая',glass:'Стеклянная',minimal:'Минималистичная тёмная',natural:'Естественный',formal:'Формальный',friendly:'Дружелюбный',casual:'Непринуждённый',technical:'Технический',personality:'Характер помощника',detail:'Подробность ответа',format:'Предпочитаемый формат',custom:'Пользовательские инструкции',instructionsNote:'Применяются в обычных чатах с выбранным провайдером. Не вводите секретные данные.',balanced:'Сбалансированный',coach:'Наставник',analyst:'Аналитик',creative:'Креативный',adaptive:'Адаптивный',concise:'Кратко',detailed:'Подробно',paragraphs:'Абзацы',bullets:'Списки',steps:'Шаги'}
} as const
type PersonalizationLocale=keyof typeof personalizationCopy
const sectionCopy={
  en:{personal:'Personalize JARVIS',personalHint:'Language, tone, instructions and memory',voice:'Voice & Speech',voiceHint:'Recognition, playback and interruption',models:'AI & Models',tasks:'Automation & Tasks',alerts:'Notifications',privacy:'Data & privacy',privacyHint:'Chat history, temporary chats and saved memory',support:'Get support',supportHint:'Privacy-safe diagnostics and app information',storage:'Storage & Downloads',diagnostics:'Diagnostics & Advanced',tasksHint:(count:number,workflows:number)=>`${count} open · ${workflows} saved workflows`,storageHint:(value:string)=>`Web storage · ${value}`,network:'Network detected',offline:'Offline',checking:'Checking permission…',requiresPhone:'Requires iPhone',ready:'Ready',notReady:'Not verified'},
  hy:{personal:'Անհատականացնել JARVIS-ը',personalHint:'Լեզու, ոճ, հրահանգներ և հիշողություն',voice:'Ձայն և խոսք',voiceHint:'Ճանաչում, նվագարկում և ընդհատում',models:'Արհեստական բանականություն և մոդելներ',tasks:'Ավտոմատացում և առաջադրանքներ',alerts:'Ծանուցումներ',privacy:'Տվյալներ և գաղտնիություն',privacyHint:'Զրույցների պատմություն, ժամանակավոր զրույցներ և հիշողություն',support:'Օգնություն',supportHint:'Գաղտնի ախտորոշում և հավելվածի տեղեկություններ',storage:'Պահոց և ներբեռնումներ',diagnostics:'Ախտորոշում և լրացուցիչ կարգավորումներ',tasksHint:(count:number,workflows:number)=>`${count} բաց · ${workflows} պահպանված աշխատանքային հոսք`,storageHint:(value:string)=>`Վեբ պահոց · ${value}`,network:'Ցանցը հասանելի է',offline:'Անցանց',checking:'Ստուգվում է թույլտվությունը…',requiresPhone:'Պահանջվում է iPhone',ready:'Պատրաստ է',notReady:'Հաստատված չէ'},
  ru:{personal:'Персонализация JARVIS',personalHint:'Язык, стиль, инструкции и память',voice:'Голос и речь',voiceHint:'Распознавание, воспроизведение и прерывание',models:'ИИ и модели',tasks:'Автоматизация и задачи',alerts:'Уведомления',privacy:'Данные и конфиденциальность',privacyHint:'История чатов, временные чаты и сохранённая память',support:'Поддержка',supportHint:'Конфиденциальная диагностика и сведения о приложении',storage:'Хранилище и загрузки',diagnostics:'Диагностика и расширенные настройки',tasksHint:(count:number,workflows:number)=>`${count} открыто · ${workflows} сохранённых сценариев`,storageHint:(value:string)=>`Веб-хранилище · ${value}`,network:'Сеть доступна',offline:'Не в сети',checking:'Проверка разрешения…',requiresPhone:'Требуется приложение для iPhone',ready:'Готово',notReady:'Не проверено'}
} as const
const settingsText={
  en:{microphone:'Microphone',speech:'Speech recognition',phoneSpeech:'Speech recognition and playback require the iPhone app. You can save playback preferences here.',listenNote:'Start listening from the microphone in Chat. iOS asks for access the first time.',recognition:'Recognition language',phoneLanguage:'Use iPhone language',speakingVoice:'Speaking voice',systemVoice:'System voice',previousVoice:'Previous voice unavailable',speed:'Speaking speed',pitch:'Pitch',stop:'Stop playback',preview:'Preview voice',readReplies:'Read chat replies aloud',interrupt:'Interrupt by speaking',manualInterrupt:'You can always interrupt manually during a voice conversation.',appearance:'Appearance',reduceMotion:'Reduce motion',haptics:'Tactile feedback',contrast:'Increase contrast',textSize:'Text size',sync:'Sync response preferences',syncNote:'Save or restore language, tone and detail. Other preferences, instructions and memories stay on this device.',save:'Save to account',restore:'Restore from account',modelNote:'Choose the provider and model for your next request. Changes apply until you choose again.',confirmRun:'Confirm each manual run',readOnly:'Only approved, read-only workflows can run. Background automation is unavailable.',manageWorkflows:'Manage workflows and run history',manageTasks:'Manage tasks and due dates',iosPermission:'iOS permission',deniedHelp:'Change denied permissions in iPhone Settings. Turning off scheduled alerts cancels pending alerts for this profile. Re-enabling applies to future schedules.',requestPermission:'Request permission',permissionGranted:'Notification permission granted.',scheduledAlerts:'Scheduled task alerts',completionAlerts:'Task completion alerts',completionOff:'Completion alerts disabled.',completionOn:'Completion alerts enabled.',downloadUnavailable:'Download alert status unavailable.',downloadAlerts:'Model download alerts on this device',downloadOn:'Download alerts enabled.',downloadOff:'Download alerts disabled.',refreshPermissions:'Refresh permissions',phoneAlerts:'The iPhone app can deliver scheduled task, completion and download alerts. This preview cannot request iOS permissions.',temporaryNote:'Temporary chats skip saved history, drafts, memory and custom instructions. Your provider still processes requests.',startTemporary:'Start temporary chat',exportChats:'Export loaded chats as JSON',exportNote:'Includes message text and image IDs. Attachments and temporary conversations are excluded.',manageSessions:'Manage sessions and security',securityNote:'Change your password, sign out other sessions or manage conversation history from your profile. Provider keys use the iOS Keychain.',webStorageNote:'This estimate covers web storage only. iOS manages system models separately.',clearExports:'Clear temporary chat exports older than one hour',diagnosticNote:'Test inference with your selected provider in AI & Models. The connection check below verifies your current session.',checkSupabase:'Check Supabase connection',copyReport:'Copy diagnostic report',reportCopied:'Diagnostics copied without account or chat content. Paste into your support request.',sessionVerified:'Supabase verified this session.',working:'Working…',failed:'Operation failed. Please try again.',resetConfirm:'Reset response preferences and custom instructions on this device? Saved memories will stay unchanged.',resetDone:'Default response preferences restored.'},
  hy:{microphone:'Խոսափող',speech:'Խոսքի ճանաչում',phoneSpeech:'Խոսքի ճանաչումն ու նվագարկումը պահանջում են iPhone հավելվածը։ Այստեղ կարող եք պահպանել նվագարկման կարգավորումները։',listenNote:'Լսելը սկսեք Զրույցի խոսափողի կոճակով։ iOS-ն առաջին անգամ կխնդրի թույլտվություն։',recognition:'Ճանաչման լեզու',phoneLanguage:'Օգտագործել iPhone-ի լեզուն',speakingVoice:'Խոսքի ձայն',systemVoice:'Համակարգային ձայն',previousVoice:'Նախկին ձայնն անհասանելի է',speed:'Խոսքի արագություն',pitch:'Տոնայնություն',stop:'Դադարեցնել նվագարկումը',preview:'Լսել ձայնի նմուշը',readReplies:'Բարձրաձայն կարդալ զրույցի պատասխանները',interrupt:'Ընդհատել խոսելով',manualInterrupt:'Ձայնային զրույցի ընթացքում միշտ կարող եք ձեռքով ընդհատել։',appearance:'Արտաքին տեսք',reduceMotion:'Նվազեցնել շարժումը',haptics:'Շոշափելի արձագանք',contrast:'Բարձրացնել հակադրությունը',textSize:'Տեքստի չափը',sync:'Համաժամացնել պատասխանների կարգավորումները',syncNote:'Պահպանեք կամ վերականգնեք լեզուն, ոճն ու մանրամասնությունը։ Մյուս կարգավորումները, հրահանգներն ու հիշողությունները մնում են այս սարքում։',save:'Պահպանել հաշվում',restore:'Վերականգնել հաշվից',modelNote:'Ընտրեք մատակարարն ու մոդելը հաջորդ հարցման համար։ Ընտրությունը գործում է մինչև այն փոխեք։',confirmRun:'Հաստատել յուրաքանչյուր ձեռքով գործարկումը',readOnly:'Կաշխատեն միայն հաստատված՝ տվյալներ չփոփոխող հոսքերը։ Ֆոնային ավտոմատացումն անհասանելի է։',manageWorkflows:'Կառավարել հոսքերն ու գործարկումների պատմությունը',manageTasks:'Կառավարել առաջադրանքներն ու ժամկետները',iosPermission:'iOS-ի թույլտվություն',deniedHelp:'Մերժված թույլտվությունները փոխեք iPhone-ի Կարգավորումներում։ Պլանավորված ծանուցումներն անջատելը կչեղարկի այս հաշվի սպասող ծանուցումները։ Միացնելը կազդի նոր պլանավորումների վրա։',requestPermission:'Հարցնել թույլտվություն',permissionGranted:'Ծանուցումների թույլտվությունը տրված է։',scheduledAlerts:'Պլանավորված առաջադրանքների ծանուցումներ',completionAlerts:'Առաջադրանքի ավարտի ծանուցումներ',completionOff:'Ավարտի ծանուցումներն անջատված են։',completionOn:'Ավարտի ծանուցումները միացված են։',downloadUnavailable:'Ներբեռնման ծանուցումների վիճակն անհասանելի է։',downloadAlerts:'Մոդելի ներբեռնման ծանուցումներ այս սարքում',downloadOn:'Ներբեռնման ծանուցումները միացված են։',downloadOff:'Ներբեռնման ծանուցումներն անջատված են։',refreshPermissions:'Թարմացնել թույլտվությունները',phoneAlerts:'iPhone հավելվածը կարող է ուղարկել պլանավորված առաջադրանքների, ավարտի և ներբեռնման ծանուցումներ։ Այս նախադիտումը չի կարող հարցնել iOS-ի թույլտվությունները։',temporaryNote:'Ժամանակավոր զրույցները չեն պահում պատմությունը, սևագրերը, հիշողությունը կամ անհատական հրահանգները։ Հարցումները մշակվում են մատակարարի կողմից։',startTemporary:'Սկսել ժամանակավոր զրույց',exportChats:'Արտահանել բեռնված զրույցները JSON-ով',exportNote:'Ներառում է հաղորդագրությունների տեքստն ու պատկերների ID-ները։ Կցորդներն ու ժամանակավոր զրույցները չեն ներառվում։',manageSessions:'Կառավարել նիստերն ու անվտանգությունը',securityNote:'Փոխեք գաղտնաբառը, դուրս եկեք մյուս նիստերից կամ կառավարեք պատմությունը պրոֆիլից։ Մատակարարների բանալիները պահվում են iOS Keychain-ում։',webStorageNote:'Այս գնահատումը վերաբերում է միայն վեբ պահոցին։ iOS-ը համակարգային մոդելները կառավարում է առանձին։',clearExports:'Մաքրել մեկ ժամից հին ժամանակավոր արտահանումները',diagnosticNote:'AI և մոդելներ բաժնում փորձարկեք ընտրված մատակարարին։ Ստորև կապի ստուգումը հաստատում է ընթացիկ նիստը։',checkSupabase:'Ստուգել Supabase կապը',copyReport:'Պատճենել ախտորոշման հաշվետվությունը',reportCopied:'Ախտորոշման տվյալները պատճենվեցին՝ առանց հաշվի կամ զրույցի բովանդակության։ Կցեք դրանք աջակցության հարցմանը։',sessionVerified:'Supabase-ը հաստատեց այս նիստը։',working:'Կատարվում է…',failed:'Չհաջողվեց։ Խնդրում ենք կրկին փորձել։',resetConfirm:'Վերակայե՞լ պատասխանների կարգավորումները և անհատական հրահանգներն այս սարքում։ Պահպանված հիշողությունները կմնան անփոփոխ։',resetDone:'Պատասխանների կարգավորումները վերականգնվեցին։'},
  ru:{microphone:'Микрофон',speech:'Распознавание речи',phoneSpeech:'Для распознавания речи и воспроизведения нужно приложение для iPhone. Здесь можно сохранить настройки воспроизведения.',listenNote:'Начните запись кнопкой микрофона в чате. При первом запуске iOS запросит доступ.',recognition:'Язык распознавания',phoneLanguage:'Язык iPhone',speakingVoice:'Голос озвучивания',systemVoice:'Системный голос',previousVoice:'Предыдущий голос недоступен',speed:'Скорость речи',pitch:'Высота тона',stop:'Остановить воспроизведение',preview:'Прослушать голос',readReplies:'Озвучивать ответы в чате',interrupt:'Прерывать голосом',manualInterrupt:'Во время голосового разговора можно прервать ответ вручную.',appearance:'Оформление',reduceMotion:'Уменьшить движение',haptics:'Тактильная отдача',contrast:'Повысить контрастность',textSize:'Размер текста',sync:'Синхронизировать настройки ответов',syncNote:'Сохраните или восстановите язык, стиль и подробность. Остальные настройки, инструкции и память останутся на этом устройстве.',save:'Сохранить в аккаунте',restore:'Восстановить из аккаунта',modelNote:'Выберите провайдера и модель для следующего запроса. Выбор действует, пока вы его не измените.',confirmRun:'Подтверждать каждый запуск вручную',readOnly:'Работают только одобренные сценарии без изменения данных. Фоновая автоматизация недоступна.',manageWorkflows:'Управлять сценариями и историей запусков',manageTasks:'Управлять задачами и сроками',iosPermission:'Разрешение iOS',deniedHelp:'Измените отклонённые разрешения в настройках iPhone. Отключение запланированных уведомлений отменяет ожидающие уведомления профиля. Повторное включение действует для новых расписаний.',requestPermission:'Запросить разрешение',permissionGranted:'Разрешение на уведомления получено.',scheduledAlerts:'Уведомления о запланированных задачах',completionAlerts:'Уведомления о завершении задач',completionOff:'Уведомления о завершении отключены.',completionOn:'Уведомления о завершении включены.',downloadUnavailable:'Статус уведомлений о загрузке недоступен.',downloadAlerts:'Уведомления о загрузке модели на этом устройстве',downloadOn:'Уведомления о загрузке включены.',downloadOff:'Уведомления о загрузке отключены.',refreshPermissions:'Обновить разрешения',phoneAlerts:'Приложение для iPhone может отправлять уведомления о задачах, завершении и загрузках. В этой версии нельзя запросить разрешения iOS.',temporaryNote:'Временные чаты не сохраняют историю, черновики, память и пользовательские инструкции. Провайдер всё равно обрабатывает запросы.',startTemporary:'Начать временный чат',exportChats:'Экспортировать загруженные чаты в JSON',exportNote:'Включает текст сообщений и ID изображений. Вложения и временные чаты исключены.',manageSessions:'Управлять сеансами и безопасностью',securityNote:'Измените пароль, завершите другие сеансы или управляйте историей в профиле. Ключи провайдеров хранятся в iOS Keychain.',webStorageNote:'Оценка касается только веб-хранилища. Системные модели отдельно управляются iOS.',clearExports:'Удалить временные экспорты старше часа',diagnosticNote:'Проверьте выбранного провайдера в разделе «ИИ и модели». Проверка ниже подтверждает текущий сеанс.',checkSupabase:'Проверить соединение Supabase',copyReport:'Скопировать отчёт диагностики',reportCopied:'Диагностика скопирована без данных аккаунта и чатов. Приложите её к обращению в поддержку.',sessionVerified:'Supabase подтвердил этот сеанс.',working:'Выполняется…',failed:'Не удалось выполнить. Попробуйте ещё раз.',resetConfirm:'Сбросить настройки ответов и пользовательские инструкции на этом устройстве? Сохранённая память не изменится.',resetDone:'Настройки ответов восстановлены.'}
} as const
const supportCopy={
  en:{report:'Prepare a report for support',reportNote:'Copies app version, platform, network, storage and provider status. Chat content, account details and credentials are excluded.',helpUnavailable:'A hosted Help Center is not configured in this build.',about:'About JARVIS',version:'Version',platform:'Platform',history:(count:number)=>`${count} saved ${count===1?'conversation':'conversations'}`,memory:'Review saved memory',publicLinks:'Public conversation links are not available in this build.'},
  hy:{report:'Պատրաստել աջակցության հաշվետվություն',reportNote:'Պատճենվում են հավելվածի տարբերակը, հարթակը, ցանցը, պահոցը և մատակարարի կարգավիճակը։ Զրույցները, հաշվի տվյալներն ու գաղտնաբառերը չեն ներառվում։',helpUnavailable:'Այս տարբերակում առցանց օգնության կենտրոնը կարգավորված չէ։',about:'JARVIS-ի մասին',version:'Տարբերակ',platform:'Հարթակ',history:(count:number)=>`${count} պահպանված զրույց`,memory:'Դիտել պահպանված հիշողությունը',publicLinks:'Հանրային զրույցի հղումները հասանելի չեն այս տարբերակում։'},
  ru:{report:'Подготовить отчёт для поддержки',reportNote:'Копируются версия приложения, платформа, сеть, хранилище и статус провайдера. Тексты чатов, данные аккаунта и учётные данные не включаются.',helpUnavailable:'В этой сборке онлайн-центр помощи не настроен.',about:'О приложении JARVIS',version:'Версия',platform:'Платформа',history:(count:number)=>`Сохранённых чатов: ${count}`,memory:'Просмотреть сохранённую память',publicLinks:'Публичные ссылки на чаты в этой сборке недоступны.'}
} as const
const memoryActions={
  en:{use:'Use saved memory',manage:'Manage remembered information',clear:'Clear memories and instructions',reset:'Reset personalization',saved:'Response preferences saved to your account.',missing:'No saved response preferences were found.',restored:'Response preferences restored.'},
  hy:{use:'Օգտագործել պահպանված հիշողությունը',manage:'Կառավարել հիշվող տեղեկությունները',clear:'Մաքրել հիշողությունն ու հրահանգները',reset:'Վերակայել անհատականացումը',saved:'Պատասխանների կարգավորումները պահպանվեցին հաշվում։',missing:'Պատասխանների պահպանված կարգավորումներ չկան։',restored:'Պատասխանների կարգավորումները վերականգնվեցին։'},
  ru:{use:'Использовать сохранённую память',manage:'Управлять сохранённой информацией',clear:'Удалить память и инструкции',reset:'Сбросить персонализацию',saved:'Настройки ответов сохранены в аккаунте.',missing:'Сохранённые настройки ответов не найдены.',restored:'Настройки ответов восстановлены.'}
} as const
function Options({values,labels:optionLabels}:{values:string[];labels:Record<string,string>}) {
  return values.map(value=><option key={value} value={value}>{optionLabels[value]||value[0].toUpperCase()+value.slice(1)}</option>)
}

function ReplyChoices({prefs,change,locale=localeFor(prefs.language,navigator.language)}:Props&{locale?:PersonalizationLocale}) {
  const text=personalizationCopy[locale]
  return <>
    <label>{text.language}<select value={prefs.language} onChange={e=>change({language:e.target.value})}>
      <option value="auto">{text.automatic}</option><option value="en">{text.english}</option><option value="hy">{text.armenian}</option><option value="ru">{text.russian}</option>
    </select></label>
    <small>{text.languageNote}</small>
    <label>{text.style}<select value={prefs.style} onChange={e=>change({style:e.target.value})}>
      <Options values={['natural','formal','friendly','casual','technical']} labels={text}/>
    </select></label>
  </>
}

// Also used during onboarding. Theme selection lives there and on Home.
export function Choices(props:Props) {
  const locale=localeFor(props.prefs.language,navigator.language)
  const text=personalizationCopy[locale]
  return <>
    <ReplyChoices {...props}/>
    <label>{settingsText[locale].appearance}<select value={props.theme} onChange={e=>props.setTheme(e.target.value as MobileTheme)}>
      <option value="system">{text.system}</option><option value="midnight">{text.dark}</option><option value="light">{text.light}</option>
      {['blue','violet','cyan','glass','minimal'].map(value=><option key={value}>{value}</option>)}
    </select></label>
  </>
}

type Section = 'account'|'appearance'|'personal'|'voice'|'models'|'tasks'|'alerts'|'privacy'|'support'|'storage'|'diagnostics'
type Result = {section:Section; message:string; error?:boolean}
function Group({id,icon:Icon,title,hint,result,children}:{id:Section;icon:LucideIcon;title:string;hint:string;result?:Result;children:ReactNode}) {
  return <details className="control-section" data-group={id}>
    <summary>
      <span className="control-icon"><Icon size={21} aria-hidden/></span>
      <span><strong>{title}</strong><small>{hint}</small></span>
      <ChevronDown size={18} aria-hidden/>
    </summary>
    <div className="control-body">{children}
      {result?.section===id&&<p className="settings-result" role={result.error?'alert':'status'}>{result.message}</p>}
    </div>
  </details>
}

function Switch({checked,disabled,onChange,children}:{checked:boolean;disabled?:boolean;onChange:()=>void;children:ReactNode}) {
  return <label className="switch-line">{children}<input type="checkbox" checked={checked} disabled={disabled} onChange={onChange}/></label>
}

async function exportData(items:Conversation[]) {
  const data=conversationExport(items)
  if(Capacitor.isNativePlatform()) {
    const path='chats-'+crypto.randomUUID()+'.json'
    const {uri}=await Filesystem.writeFile({directory:Directory.Cache,path,data,encoding:Encoding.UTF8})
    try{await Share.share({url:uri,title:'JARVIS chat export'})}
    finally{await Filesystem.deleteFile({directory:Directory.Cache,path})}
  } else {
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}))
    link.download='JARVIS-chats.json';link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),5000)
  }
  return 'Export prepared. Check your selected destination.'
}

async function clearExports() {
  const files=await Filesystem.readdir({directory:Directory.Cache,path:''})
  const exports=files.files.filter(file=>file.type==='file'&&/^chats-[a-f0-9-]{36}\.json$/i.test(file.name)&&file.mtime<Date.now()-3600000)
  for(const file of exports)await Filesystem.deleteFile({directory:Directory.Cache,path:file.name})
  return exports.length?'Removed '+exports.length+' temporary exports.':'No stale exports found.'
}

const speechLanguages:Record<string,string>={'en-US':'English','ru-RU':'Русский','hy-AM':'Հայերեն'}
function SpeechControls({panel,permissions}:{panel:PanelProps;permissions?:PermissionStatus}) {
  const {voice,capabilities,prefs,change,setVoice}=panel
  const locale=localeFor(prefs.language,navigator.language)
  const ui=settingsText[locale]
  const native=Capacitor.isNativePlatform()
  const voices=capabilities?.voices??[]
  const selected=voices.find(v=>v.identifier===voice.voiceIdentifier)
  const language=(selected?.language||voice.language).slice(0,2)
  const sample=language==='ru'?'Здравствуйте! Я Джарвис. Чем могу помочь?':language==='hy'?'Բարև։ Ես Ջարվիսն եմ։ Ինչո՞վ կարող եմ օգնել։':'Hello, I’m JARVIS. How can I help?'
  return <>
    {native?<p>{ui.microphone} · {permissions?.microphone??'Unknown'}<br/>{ui.speech} · {permissions?.speech??'Unknown'}</p>:<p>{ui.phoneSpeech}</p>}
    <small>{ui.listenNote}</small>
    <label>{ui.recognition}<select disabled={!native||!capabilities} value={voice.language} onChange={e=>setVoice({language:e.target.value})}>
      <option value="auto">{ui.phoneLanguage}</option>
      {Object.entries(speechLanguages).map(([code,name])=>{
        const info=capabilities?.recognition.find(r=>r.language===code)
        const ready=info?.onDevice&&info.available&&info.supported
        return <option key={code} value={code} disabled={!ready}>{name}{!ready?' · Unavailable':''}</option>
      })}
    </select></label>
    <label>{ui.speakingVoice}<select value={voice.voiceIdentifier} disabled={!native||!capabilities} onChange={e=>setVoice({voiceIdentifier:e.target.value})}>
      <option value="">{ui.systemVoice}</option>
      {voice.voiceIdentifier&&!selected&&<option value={voice.voiceIdentifier} disabled>{ui.previousVoice}</option>}
      {voices.map(v=><option key={v.identifier} value={v.identifier}>{v.name} · {v.language} · {v.quality}</option>)}
    </select></label>
    <label>{ui.speed} · {voice.speechRate.toFixed(2)}<input type="range" min=".38" max=".58" step=".01" value={voice.speechRate} onChange={e=>setVoice({speechRate:e.target.valueAsNumber})}/></label>
    <label>{ui.pitch} · {prefs.pitch.toFixed(2)}×<input type="range" min=".8" max="1.2" step=".05" value={prefs.pitch} onChange={e=>change({pitch:e.target.valueAsNumber})}/></label>
    {native&&<button onClick={()=>panel.speaking?panel.onStop():panel.onPreview(sample)}>{panel.speaking?ui.stop:ui.preview}</button>}
    <Switch checked={voice.speakReplies} onChange={()=>setVoice({speakReplies:!voice.speakReplies})}>{ui.readReplies}</Switch>
    <Switch checked={prefs.interruptible} onChange={()=>change({interruptible:!prefs.interruptible})}>{ui.interrupt}</Switch>
    <small>{ui.manualInterrupt}</small>
  </>
}

export function PreferencesPanel(props:PanelProps) {
  const {prefs:p,change}=props
  const locale=localeFor(p.language,navigator.language)
  const text=personalizationCopy[locale]
  const sections=sectionCopy[locale]
  const ui=settingsText[locale]
  const support=supportCopy[locale]
  const native=Capacitor.isNativePlatform()
  const [network,setNetwork]=useState(navigator.onLine)
  const [version,setVersion]=useState(native?sections.checking:'Web preview')
  const [downloads,setDownloads]=useState<boolean>()
  const [permissions,setPermissions]=useState<PermissionStatus>()
  const [storage,setStorage]=useState(locale==='hy'?'Անհասանելի':locale==='ru'?'Недоступно':'Unavailable')
  const measureCache=async()=> (await responseCache())+(await cacheSizeBytes())
  const [cacheSize,setCacheSize]=useState<number|null>()
  const [status,setStatus]=useState<Result>()
  const [working,setWorking]=useState(false)
  const [diagnosis,setDiagnosis]=useState('Not checked')
  const busy=useRef(false)
  const mounted=useRef(false)
  const readId=useRef(0)
  const refreshPermissions=async()=>{
    if(!native)return
    const id=++readId.current
    const [result,alerts]=await Promise.allSettled([bounded(permissionStatus()),bounded(downloadAlerts())])
    if(id!==readId.current||!mounted.current)return
    setPermissions(result.status==='fulfilled'?result.value:undefined)
    setDownloads(alerts.status==='fulfilled'?alerts.value:undefined)
  }
  useEffect(()=>{
    mounted.current=true
    const update=()=>setNetwork(navigator.onLine)
    const refresh=()=>{if(!document.hidden)void refreshPermissions()}
    addEventListener('online',update); addEventListener('offline',update)
    document.addEventListener('visibilitychange',refresh)
    refresh()
    if(native)void bounded(App.getInfo()).then(info=>setVersion(info.version+' ('+info.build+')')).catch(()=>setVersion('Unavailable'))
    void navigator.storage?.estimate?.().then(info=>{if(info.usage!==undefined)setStorage((info.usage/1048576).toFixed(1)+' MB')}).catch(()=>setStorage('Unavailable'))
    void measureCache().then(bytes=>{if(mounted.current)setCacheSize(bytes)}).catch(()=>{if(mounted.current)setCacheSize(null)})
    return ()=>{
      mounted.current=false
      readId.current++
      removeEventListener('online',update);removeEventListener('offline',update)
      document.removeEventListener('visibilitychange',refresh)
    }
  },[])
  const run=async(section:Section,fn:()=>Promise<string>)=>{
    if(busy.current)return false
    busy.current=true
    setWorking(true);setStatus({section,message:ui.working})
    try {
      const message=await fn()
      if(mounted.current)setStatus({section,message})
      return true
    } catch (e) {
      if(mounted.current)setStatus({section,error:true,message:e instanceof Error?e.message:ui.failed})
      return false
    } finally {
      busy.current=false
      if(mounted.current)setWorking(false)
      if(section==='alerts')void refreshPermissions()
    }
  }
  const currentUser=async()=>{
    if(!authClient)throw new Error('Account service unavailable.')
    const {data,error}=await bounded(authClient.auth.getUser())
    if(error||!mounted.current||data.user?.id!==props.owner)throw new Error('Could not verify this session. Check your connection or sign in again.')
    return data.user
  }
  const notifications=async()=>{
    if(p.reminders){
      for(const task of props.tasks.filter(t=>!t.completed&&t.dueAt))await cancelReminder(task.id)
      if(mounted.current){change({reminders:false});props.onTasksOff()}
      return locale==='hy'?'Պլանավորված ծանուցումները չեղարկվեցին։ Առաջադրանքները չեն փոխվել։':locale==='ru'?'Запланированные уведомления отменены. Задачи не изменены.':'Scheduled alerts cancelled. Tasks are unchanged.'
    }
    await requestNotifications()
    if(mounted.current)change({reminders:true})
    return locale==='hy'?'Նոր պլանավորված առաջադրանքների ծանուցումները միացված են։':locale==='ru'?'Уведомления о новых запланированных задачах включены.':'Notifications enabled for new scheduled tasks.'
  }
  const reset=()=>{
    if(!confirm(ui.resetConfirm))return
    const {language,style,detail,format,personality,instructions}=defaults
    change({language,style,detail,format,personality,instructions})
    setStatus({section:'personal',message:ui.resetDone})
  }
  const copy={
    en:['Account','Appearance & Motion','Behavior & Notifications','Data & Cache','Privacy & Permissions','About','Reset preferences','Reset appearance, responses, custom instructions, model selection and voice? Chats, connections, memory and scheduled reminders are kept.','Preferences reset.','Cached files','Clear cache','Clear cached files? Chats, attachments, and account data will stay in place.','Cache cleared.','Open iPhone Settings'],
    hy:['Հաշիվ','Տեսք և շարժում','Վարք և ծանուցումներ','Տվյալներ և քեշ','Գաղտնիություն և թույլտվություններ','Հավելվածի մասին','Վերակայել կարգավորումները','Վերակայե՞լ տեսքը, պատասխանները, հրահանգները, մոդելն ու ձայնը։ Զրույցները, կապերը, հիշողությունն ու հիշեցումները կպահվեն։','Կարգավորումները վերակայվեցին։','Քեշ','Մաքրել քեշը','Մաքրե՞լ քեշը։ Զրույցներն ու կցված ֆայլերը կպահվեն։','Քեշը մաքրվեց։','Բացել iPhone-ի կարգավորումները'],
    ru:['Аккаунт','Оформление и движение','Поведение и уведомления','Данные и кеш','Конфиденциальность и разрешения','О приложении','Сбросить настройки','Сбросить оформление, ответы, инструкции, модель и голос? Чаты, подключения, память и напоминания сохранятся.','Настройки сброшены.','Кеш','Очистить кеш','Очистить кеш? Чаты и вложения сохранятся.','Кеш очищен.','Открыть настройки iPhone']
  }[locale]
  const ready=props.providerReady?'Ready':'Not verified'
  const report=['JARVIS '+version,Capacitor.getPlatform(),network?'Network detected':'Offline','Web storage '+storage,'Supabase '+diagnosis,props.providerName+' · '+ready]
  const active=props.tasks.filter(t=>!t.completed).length

  return <section className="preferences">
    <Group id="account" icon={UserRound} title={copy[0]} hint={ui.manageSessions}>
      <button data-variant="glass" onClick={props.openAccount}>{ui.manageSessions}</button>
      <small>{ui.securityNote}</small>
    </Group>
    <Group id="appearance" icon={Palette} title={copy[1]} hint={ui.textSize+' · '+Math.round(p.scale*100)+'%'}>
      <label>{text.theme}<select value={props.theme} onChange={e=>props.setTheme(e.target.value as MobileTheme)}>
        <option value="system">{text.system}</option><option value="midnight">{text.dark}</option><option value="light">{text.light}</option>
        {['blue','violet','cyan','glass','minimal'].map(value=><option key={value} value={value}>{text[value as keyof typeof text]}</option>)}
      </select></label>
      <Switch checked={p.reduced} onChange={()=>change({reduced:!p.reduced})}>{ui.reduceMotion}</Switch>
      <Switch checked={p.haptics} onChange={()=>change({haptics:!p.haptics})}>{ui.haptics}</Switch>
      <Switch checked={p.contrast} onChange={()=>change({contrast:!p.contrast})}>{ui.contrast}</Switch>
      <label>{ui.textSize}<input type="range" min="1" max="1.6" step="0.1" value={p.scale} onChange={e=>change({scale:Number(e.target.value)})}/></label>
    </Group>
    <Group id="personal" icon={Brain} title={sections.personal} hint={sections.personalHint} result={status}>
      <ReplyChoices {...props} locale={locale}/>
      <label>{text.personality}<select value={p.personality} onChange={e=>change({personality:e.target.value})}>
        <Options values={['balanced','coach','analyst','creative']} labels={text}/>
      </select></label>
      <label>{text.detail}<select value={p.detail} onChange={e=>change({detail:e.target.value})}>
        <Options values={['adaptive','concise','detailed']} labels={text}/>
      </select></label>
      <label>{text.format}<select value={p.format} onChange={e=>change({format:e.target.value})}>
        <Options values={['adaptive','paragraphs','bullets','steps']} labels={text}/>
      </select></label>
      <label>{text.custom}<textarea maxLength={1500} rows={4} value={p.instructions} onChange={e=>change({instructions:e.target.value})}/></label>
      <small>{text.instructionsNote}</small>
      <Switch checked={p.memory} onChange={()=>change({memory:!p.memory})}>{memoryActions[locale].use}</Switch>
      <button onClick={props.onManage}>{memoryActions[locale].manage}</button>
      <button className="control-danger" onClick={props.onClear}>{memoryActions[locale].clear}</button>
      <button disabled={working} onClick={reset}>{memoryActions[locale].reset}</button>
      <details><summary>{ui.sync}</summary>
        <p>{ui.syncNote}</p>
        <button disabled={working} onClick={()=>void run('personal',async()=>{
          await currentUser()
          await bounded(updateAccount({data:{jarvis_replies:portablePreferences(p)}}))
          return memoryActions[locale].saved
        })}>{ui.save}</button>
        <button disabled={working} onClick={()=>void run('personal',async()=>{
          const profile=(await currentUser()).user_metadata?.jarvis_replies
          if(!profile||typeof profile!=='object'||Array.isArray(profile))return memoryActions[locale].missing
          change(portablePreferences(profile))
          return memoryActions[locale].restored
        })}>{ui.restore}</button>
      </details>
    </Group>
    <Group id="voice" icon={AudioLines} title={sections.voice} hint={sections.voiceHint}>
      <SpeechControls panel={props} permissions={permissions}/>
    </Group>
    <Group id="models" icon={Cpu} title={sections.models} hint={props.providerName+' · '+(props.providerReady?sections.ready:sections.notReady)}>
      <p>{ui.modelNote}</p>
      {props.providers}
    </Group>
    <Group id="tasks" icon={WorkflowIcon} title={sections.tasks} hint={sections.tasksHint(active,props.workflows.length)}>
      <Switch checked={p.confirmWorkflows} onChange={()=>change({confirmWorkflows:!p.confirmWorkflows})}>{ui.confirmRun}</Switch>
      <small>{ui.readOnly}</small>
      {props.workflows.filter(w=>w.trigger==='manual'&&!w.requiresApproval).map(w=>
        <Switch key={w.id} checked={w.enabled} onChange={()=>props.setWorkflows(props.workflows.map(item=>item.id===w.id?{...item,enabled:!item.enabled}:item))}>{w.name}</Switch>)}
      <button onClick={props.onAutomation}>{ui.manageWorkflows}</button>
      <button onClick={props.onTasks}>{ui.manageTasks}</button>
    </Group>
    <Group id="alerts" icon={Bell} title={copy[2]} hint={native?permissions?.notifications??sections.checking:sections.requiresPhone} result={status}>
      {native?<><p>{ui.iosPermission} · {permissions?.notifications??'Unavailable'}</p>
        <small>{ui.deniedHelp}</small>
        {permissions?.notifications!=='Allowed'&&permissions?.notifications!=='Denied'&&<button disabled={working} onClick={()=>void run('alerts',async()=>{await requestNotifications();return ui.permissionGranted})}>{ui.requestPermission}</button>}
        <button disabled={working} onClick={()=>void run('alerts',async()=>{await openAppSettings();return copy[13]})}>{copy[13]}</button>
        <Switch disabled={working} checked={p.reminders} onChange={()=>void run('alerts',notifications)}>{ui.scheduledAlerts}</Switch>
        <Switch disabled={working} checked={p.completionAlerts} onChange={()=>void run('alerts',async()=>{
          if(!p.completionAlerts)await requestNotifications()
          if(mounted.current)change({completionAlerts:!p.completionAlerts})
          return p.completionAlerts?ui.completionOff:ui.completionOn
        })}>{ui.completionAlerts}</Switch>
        {downloads===undefined?<p>{ui.downloadUnavailable}</p>:<Switch disabled={working} checked={downloads} onChange={()=>void run('alerts',async()=>{
          const enabled=await downloadAlerts(!downloads)
          if(enabled===downloads)throw new Error('The download alert setting did not change.')
          setDownloads(enabled)
          return enabled?ui.downloadOn:ui.downloadOff
        })}>{ui.downloadAlerts}</Switch>}
        <button disabled={working} onClick={()=>void refreshPermissions()}>{ui.refreshPermissions}</button>
      </>:<p>{ui.phoneAlerts}</p>}
    </Group>
    <Group id="privacy" icon={Lock} title={copy[4]} hint={sections.privacyHint} result={status}>
      <p>{support.history(props.items.length)}</p>
      <p>{ui.temporaryNote}</p>
      <button onClick={props.onTemporary}>{ui.startTemporary}</button>
      <button disabled={working} onClick={()=>void run('privacy',()=>exportData(props.items))}>{ui.exportChats}</button>
      <p>{ui.exportNote}</p>
      <button className="settings-icon-row" onClick={props.onManage}><Brain size={17} aria-hidden/>{support.memory}</button>
      <p className="settings-availability-note">{support.publicLinks}</p>
      <button data-variant="glass" onClick={props.openAccount}>{ui.manageSessions}</button>
      <small>{ui.securityNote}</small>
    </Group>
    <Group id="support" icon={LifeBuoy} title={copy[5]} hint={sections.supportHint} result={status}>
      <button className="settings-icon-row" disabled={working} onClick={()=>void run('support',async()=>{
        await navigator.clipboard.writeText(report.join(' / '))
        return ui.reportCopied
      })}><MessageSquareWarning size={17} aria-hidden/>{support.report}</button>
      <small>{support.reportNote}</small>
      <p className="settings-availability-note">{support.helpUnavailable}</p>
      <div className="settings-about-row"><Info size={19} aria-hidden/><div><strong>{support.about}</strong><span>{support.version} {version}</span><span>{support.platform} · {Capacitor.getPlatform()}</span></div></div>
    </Group>
    <Group id="storage" icon={HardDrive} title={copy[3]} hint={sections.storageHint(storage)} result={status}>
      <p>{ui.webStorageNote}</p>
      <p>{copy[9]} · {cacheSize===undefined?'…':cacheSize===null?'—':cacheSize<1024?cacheSize+' B':(cacheSize/1024).toFixed(1)+' KB'}</p>
      <ActionButton variant="destructive" haptics={p.haptics} disabled={working||!cacheSize} confirmText={copy[11]} action={()=>run('storage',async()=>{
        await clearCacheStorage()
        await responseCache(true)
        const remaining=await measureCache()
        if(mounted.current)setCacheSize(remaining)
        return copy[12]
      })}>{copy[10]}</ActionButton>
      {props.downloads}
      {native&&<button disabled={working} onClick={()=>void run('storage',clearExports)}>{ui.clearExports}</button>}
    </Group>
    <Group id="diagnostics" icon={Activity} title={sections.diagnostics} hint={(network?sections.network:sections.offline)+' · '+version} result={status}>
      <p>Supabase · {diagnosis}<br/>{props.providerName} · {ready}</p>
      <small>{ui.diagnosticNote}</small>
      <button disabled={working} onClick={()=>void run('diagnostics',async()=>{
        const started=performance.now()
        try { await currentUser() } catch(e){setDiagnosis('Unverified');throw e}
        setDiagnosis('Verified in '+Math.round(performance.now()-started)+' ms')
        return ui.sessionVerified
      })}>{ui.checkSupabase}</button>
      <ActionButton haptics={p.haptics} variant="destructive" disabled={working} confirmText={copy[7]} action={()=>run('diagnostics',async()=>{
        props.resetAppSettings()
        return copy[8]
      })}>{copy[6]}</ActionButton>
    </Group>
  </section>
}
