// Share only the existing day-planner phrases between the portable Mac
// build, the internal Mac build and the two mobile clients.
import {readFileSync,writeFileSync} from 'node:fs'
const dictionary=JSON.parse(readFileSync(new URL('../../app/lib/astra-strings/strings.json',import.meta.url),'utf8'))
const words=Object.fromEntries(Object.entries(dictionary).filter(([key])=>/^gd[A-Z]/.test(key)))
for(const key of ['gdMeet','gdAuto','gdRest','gdOnlyMe','gdWelcome','gdVoice','gdRisk','gdWeek'])if(!words[key])throw Error(key)
for(const [key,all] of Object.entries(words)){
  if(!Array.isArray(all)||all.length!==4||all.some(text=>!text.trim()||/example\.invalid/i.test(text)))throw Error(key)
}
writeFileSync(process.argv[2],JSON.stringify(words))
