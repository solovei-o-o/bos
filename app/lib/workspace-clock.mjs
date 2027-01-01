// The MCP card runs in the viewer's browser. Keep the primary timestamp in
// that browser's time zone. Only explicitly labelled server text uses Kyiv.
export const clockLocale='uk-UA'
export const clockOptions=Object.freeze({
  hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit',fractionalSecondDigits:3
})
export const officeZone='Europe/Kyiv'
export const officeTime=new Intl.DateTimeFormat(clockLocale,{...clockOptions,timeZone:officeZone})
