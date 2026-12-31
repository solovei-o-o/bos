import dictionary from '../../lib/astra-strings/strings.json'
import {currentLocale} from '../i18n/core'

// Same text as the Android and Apple resources. Never translate user data.
const column={uk:0,ru:1,en:2,he:3}
export const t=(key:keyof typeof dictionary)=>dictionary[key][column[currentLocale()]]
