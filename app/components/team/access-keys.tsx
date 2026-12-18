'use client'
import {useState} from 'react'
import {Fingerprint,Plus,Trash2} from 'lucide-react'
import type {KeyInfo} from '../../server/team/login-keys/webauthn'
import {words} from '../../lib/journey'
import {useI18n} from '../i18n'
import {addKey,hasWebAuthn} from '../auth/passkey'
import {canNavigate,f,Modal,send,signIn,stamp,team,useAction,useLoad} from './tools'

const path=team+'login-keys'
export function AccessKeys(){
  const {locale}=useI18n(),w=words(locale)
  const [edit,open]=useState(false)
  const {data,error,retry}=useLoad<KeyInfo>(path,60000)
  const a=useAction()
  if(error)return <p role="alert">{error} <button className="ym-link" onClick={retry}>{w('Оновити','Обновить','Reload','ריענון')}</button></p>
  if(!data?.enabled)return null
  const items=data.keys.filter(k=>k.provider==='passkey')
  const add=w('Додати ключ','Добавить ключ','Add passkey','הוספת מפתח')
  const remove=w('Видалити ключ','Удалить ключ','Remove passkey','הסרת מפתח')
  const time=(v:number)=>stamp(new Date(v).toISOString())
  const warn=w('Щоб змінити способи входу, увійдіть знову та відкрийте профіль протягом 10 хвилин.',
    'Для изменения способов входа войдите заново и откройте профиль в течение 10 минут.',
    'Sign in again and return to your profile within 10 minutes to change your sign-in methods.',
    'כדי לשנות שיטות כניסה יש להתחבר שוב ולפתוח את הפרופיל תוך 10 דקות.')
  return <>
    {data.icloud&&<section className="ax-service" data-reserved="icloud">
      <div className="ax-service-top"><span className="ax-letter"><Fingerprint size={20}/></span><bdi>Apple · iCloud</bdi></div>
      <bdi dir="ltr">{data.icloud}</bdi>
      <small>{w('Адреса власника для iCloud. Вхід через Apple потребує окремого підтвердження.',
        'Адрес владельца для iCloud. Вход через Apple подтверждается отдельно.',
        'Owner address for iCloud. Apple sign-in requires separate verification.',
        'כתובת הבעלים עבור iCloud. התחברות באמצעות Apple דורשת אימות נפרד.')}</small>
      <a className="ym-btn" href="/crm?view=calendar&icloud=setup">{w('Календар iCloud','Календарь iCloud','iCloud Calendar','לוח שנה של iCloud')}</a>
    </section>}
    {(['apple','openai'] as const).map(p=>{
      const known=data.keys.find(k=>k.provider===p)
      if(!known&&!data.services[p])return null
      const provider=p==='apple'?'Apple':'ChatGPT'
      return <section className="ax-service" key={p} data-linked={!!known} data-provider={p}>
        <div className="ax-service-top"><span className="ax-letter"><Fingerprint size={20}/></span><bdi>{provider}</bdi></div>
        <small>{known?known.active?w('Цей сеанс','Этот сеанс','Current session','החיבור הנוכחי'):
          w('Під’єднано','Подключено','Connected','מחובר')+' · '+time(known.created):
          w('Вхід до цього профілю без зміни прав.','Вход в этот профиль без изменения прав.',
            'Sign into this profile with the same permissions.','כניסה לפרופיל זה עם ההרשאות הקיימות.')}</small>
        {!known?.active&&(!data.fresh?<small>{warn}</small>:known?
          <button className="ym-link" disabled={a.busy} onClick={()=>{
            if(confirm(w('Від’єднати та завершити сеанси','Отключить и завершить сеансы','Disconnect and sign out of','ניתוק וסיום חיבורים')+' · '+provider+'?'))
              void a.run(()=>send(path,{action:'remove',id:known.id}),'','saved')
          }}>{w('Від’єднати','Отключить','Disconnect','ניתוק')}</button>:
          <button className="ym-btn" disabled={a.busy} onClick={()=>{
            if(canNavigate())void a.run(()=>signIn(p,'link'))
          }}>{w('Під’єднати','Подключить','Link','חיבור')} {provider}</button>)}
      </section>
    })}
    <section className="ax-service" data-linked={!!items.length} data-keys="panel">
      <div className="ax-service-top"><span className="ax-letter"><Fingerprint size={21}/></span><div>
        <bdi>{w('Ключі входу','Ключи входа','Passkeys','מפתחות גישה')}</bdi><small><bdi dir="ltr">{data.domain}</bdi></small>
      </div></div>
      <small>{w('Face ID, Touch ID або PIN пристрою. Біометрія залишається на пристрої.',
        'Face ID, Touch ID или PIN устройства. Биометрия остаётся на устройстве.',
        'Face ID, Touch ID, or your device PIN. Biometric data stays on the device.',
        'Face ID,‏ Touch ID או קוד המכשיר. הנתונים הביומטריים נשארים במכשיר.')}</small>
      {!!items.length&&<div className="bos-keys">{items.map(k=><div key={k.id} data-key-row>
        <div><bdi>{k.label}</bdi>
          {k.domain!==data.domain&&<small dir="ltr">{k.domain}</small>}
          <small>{k.active?w('Цей сеанс','Этот сеанс','Current session','החיבור הנוכחי'):
            k.lastUse?w('Вхід','Вход','Last used','שימוש אחרון')+' · '+time(k.lastUse):
              w('Додано','Добавлен','Added','נוסף')+' · '+time(k.created)}</small>
        </div>
        {!k.active&&data.fresh&&<button className="ym-icon" aria-label={remove+' · '+k.label} disabled={a.busy} onClick={()=>{
          if(confirm(remove+' «'+k.label+'»? '+w('Усі сеанси з цим ключем завершаться.','Все сеансы с этим ключом завершатся.',
            'This will sign out all sessions using this passkey.','כל החיבורים באמצעות מפתח זה ינותקו.')))
            void a.run(()=>send(path,{action:'remove',id:k.id}),'','saved')
        }}><Trash2 size={16}/></button>}
      </div>)}</div>}
      {!edit&&a.feedback}
      {!data.fresh?<small>{warn}</small>:hasWebAuthn()?
        <button className="ym-btn" data-passkey="add" disabled={a.busy} onClick={()=>{a.clear();open(true)}}><Plus size={16}/>{add}</button>
        :<small>{w('Відкрийте цей домен у браузері з підтримкою ключів.','Откройте этот домен в браузере с поддержкой ключей.',
          'Use a browser with passkey support on this domain.','יש לפתוח את האתר בדפדפן שתומך במפתחות גישה.')}</small>}
    </section>
    {edit&&<Modal title={add} onClose={()=>{a.clear();open(false)}} busy={a.busy}>
      <form className="ym-form" onSubmit={e=>{
        e.preventDefault()
        const label=f(new FormData(e.currentTarget),'label')
        void a.run(async()=>{
          try{await addKey(label,locale);open(false)}
          catch{throw new Error(w('Ключ не додано. Перевірте підтвердження на пристрої або повторіть вхід.',
            'Ключ не добавлен. Проверьте подтверждение на устройстве или войдите снова.',
            'Passkey was not added. Confirm on your device or sign in again.','המפתח לא נוסף. כדאי לאשר במכשיר או להתחבר שוב.'))}
        },'','saved')
      }}>
        <p>{w('Ключ діятиме на','Ключ будет работать на','This passkey works on','המפתח יהיה תקף ב־')} <bdi dir="ltr">{data.domain}</bdi>.</p>
        <label>{w('Назва для тебе','Название для тебя','Passkey name','שם המפתח')}
          <input name="label" autoComplete="off" required maxLength={60} placeholder="MacBook · Touch ID"/>
        </label>
        {a.feedback}
        <button type="submit" className="ym-btn ym-primary" disabled={a.busy} data-passkey="confirm"><Fingerprint size={17}/>{add}</button>
      </form>
    </Modal>}
  </>
}
