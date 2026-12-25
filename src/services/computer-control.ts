export type ReplyLanguage = 'en' | 'hy' | 'ru'

export function computerControlLanguage(text: string, preference = 'auto'): ReplyLanguage {
  if (preference.toLowerCase().startsWith('hy') || /[\u0530-\u058F]/u.test(text)) return 'hy'
  if (preference.toLowerCase().startsWith('ru') || /\p{Script=Cyrillic}/u.test(text)) return 'ru'
  return 'en'
}

export function isComputerControlRequest(text: string): boolean {
  return /\b(?:control\s+(?:my\s+)?(?:pc|computer|desktop)|how\s+(?:can|do)\s+(?:i\s+)?control\s+(?:my\s+)?(?:pc|computer|desktop)|operate\s+(?:my\s+)?desktop|windows\s+(?:using|with)\s+jarvis|open\s+(?:chrome|notepad|edge|explorer|downloads)|move\s+(?:my\s+)?mouse|click\s+(?:the\s+)?(?:search\s+bar|mouse|button)|type\s+(?:something|text)|scroll\s+(?:up|down)|take\s+(?:a\s+)?screenshot|find\s+(?:a\s+)?file|open\s+downloads|close\s+(?:an?\s+)?application|computer control)\b/i.test(text)
}

export function computerControlReply(language: ReplyLanguage): string {
  if (language === 'hy') return 'Ես JARVIS-ի Computer Control Dot-ն եմ։ Այս iPhone հավելվածում Windows համակարգչի հետ հաստատված անվտանգ կապ ակտիվ չէ, և Windows companion-ը այս նախագծում զուգակցված չէ։ Հետևաբար հիմա չեմ կարող կառավարել համակարգիչը, բացել հավելվածներ, սեղմել կամ մուտքագրել, պտտել, նկարել էկրանը կամ աշխատել ֆայլերի հետ։ JARVIS-ի համակարգչային կառավարումն օգտագործելու համար նախ պետք է տեղադրել և զուգակցել Windows companion-ը․ այս հավելվածում նման կապի կարգավորումն ու գործողությունների փոխանցումը դեռ հասանելի չեն։'
  if (language === 'ru') return 'Я Computer Control Dot внутри JARVIS. В этом приложении для iPhone сейчас нет подтверждённого защищённого подключения к Windows-компьютеру, а Windows companion не сопряжён. Поэтому я пока не могу управлять компьютером, запускать приложения, нажимать кнопки, вводить текст, прокручивать экран, делать снимки или работать с файлами. Для управления через JARVIS сначала нужно установить и сопрячь Windows companion; настройка такого соединения и передача команд в этом приложении пока недоступны.'
  return 'I’m the Computer Control Dot inside JARVIS. This iPhone app has no authenticated Windows companion connection, and no PC is paired, so I cannot currently open desktop apps, move or click the mouse, type, scroll, take screenshots, or access PC files. To use PC control through JARVIS, a Windows companion must first be installed and paired; setup and remote action transport are not implemented in this app yet. I won’t report a PC action as completed.'
}
