// Only explicit verbs trigger paid image work. Questions remain conversational.
export function localizedTask(text:string,hasDocument:boolean) {
  if(/^(?:нарисуй|создай (?:изображение|картинку)|նկարիր|ստեղծիր (?:պատկեր|նկար))\s+[^?]+$/iu.test(text))return 'IMAGE_GENERATION'
  if(hasDocument && /(?:суммируй|кратко изложи|перескажи|ամփոփիր)/iu.test(text))return 'DOCUMENT_SUMMARIZE'
  if(/(?:напиши|исправь|проверь|объясни|գրիր|ուղղիր|բացատրիր).*(?:код|скрипт|функци|կոդ|ծրագիր|ֆունկցիա|python|swift|javascript)/iu.test(text))return 'CODE_TASK'
  if(/(?:бизнес.план|анализ рынка|բիզնես պլան|շուկայի վերլուծություն)/iu.test(text))return 'BUSINESS_TASK'
  if(/(?:безопасность аккаунта|защита данных|տվյալների պաշտպանություն|հաշվի անվտանգություն)/iu.test(text))return 'SECURITY_TASK'
  return null
}
