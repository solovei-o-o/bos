import {ukText} from '../i18n/uk'
import type { Locale } from '../i18n/core'

type Text = [string,string,string]
export function translated(locale:Locale, text: Text) { return locale==='uk'?ukText(text[0]):text[{ru:0,en:1,he:2}[locale]] }
export const words = {
  settings:['Настройки','Settings','הגדרות'],
  theme:['Оформление','Appearance','מראה'],
  accent:['Цвет акцента','Accent color','צבע הדגשה'],
  dark:['Тёмная','Dark','כהה'],
  light:['Светлая','Light','בהיר'],
  system:['Система','System','מערכת'],
  settingsError:['Настройки аккаунта не загрузились.','Your settings could not be loaded.','טעינת הגדרות החשבון נכשלה.'],
  saveError:['Не удалось сохранить. Проверьте соединение и повторите.','Could not save. Check your connection and try again.','השמירה נכשלה. בדקו את החיבור ונסו שוב.'],
  retry:['Повторить','Try again','ניסיון נוסף'],
} satisfies Record<string,Text>
