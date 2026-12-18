'use client'

import {registerLanguages} from '../i18n/uk.ts'
import { useId, useRef } from 'react'
import {serverSeat} from '../../lib/server-seat'
import {useBrowser} from '../use-browser'
import { History, X } from 'lucide-react'
import { useI18n } from '../i18n'
import { deskReleases } from './desk-releases'
import {release as astraRelease} from '../../lib/astra'
import { useProductionRelease } from './use-production-release'
import './desk-release.css'

const labels = registerLanguages({
  ru: { action: 'Что нового', demo: 'Демо', production: 'Прод', verified: 'Проверено', close: 'Закрыть' },
  en: { action: 'What’s new', demo: 'Demo', production: 'Production', verified: 'Verified', close: 'Close' },
  he: { action: 'מה חדש', demo: 'הדגמה', production: 'גרסה פעילה', verified: 'נבדק בתאריך', close: 'סגירה' },
})

const notes={
  uk:{manager:'У плані дзвінків виберіть передзвони за сьогодні або всі прострочені. День рахується за часом Лос-Анджелеса. Передані партнеру замовлення Group B мають окремий фільтр.',worker:'Між замовленням і чатом команди можна перемикатися в одному кабінеті. У профілі доступні налаштування сповіщень.'},
  ru:{manager:'В плане звонков выберите перезвоны на сегодня или все просроченные. День считается по времени Лос-Анджелеса. Для заказов Group B, переданных партнёру, есть отдельный фильтр.',worker:'Переходите от заказа к чату команды в одном кабинете. Уведомления можно настроить в профиле.'},
  en:{manager:'Open the call plan to see callbacks due today in Los Angeles or all overdue callbacks. Filter Group B orders by partner handoff.',worker:'Switch between a work order and team chat in the workspace. Manage notifications from your profile.'},
  he:{manager:'בתכנית השיחות ניתן לסנן שיחות להיום לפי שעון לוס אנג׳לס או את כל השיחות באיחור. אפשר לסנן הזמנות Group B שהועברו לשותף.',worker:'אפשר לעבור מהזמנת עבודה לצ׳אט הצוות באותו מרחב ולהגדיר התראות בפרופיל.'},
}
export function DeskRelease({ role,astra:replica }: { role: 'manager' | 'worker';astra?:boolean }) {
  const { locale } = useI18n()
  const copy = labels[locale]
  const astra = serverSeat || replica
  const live = useProductionRelease(!astra)
  // The isolated manager demo runs on loopback through an SSH tunnel.
  const browser=useBrowser()
  const demo=!astra&&browser&&role==='manager'&&['127.0.0.1','localhost','[::1]'].includes(location.hostname)
  const history = astra?[]:deskReleases(demo, role, locale, live.version)
  const title = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' })

  if(browser&&document.querySelector('meta[name="ym-local-review"]'))return null
  return <div className="desk-release">
    <span>{astra?<bdi>{astraRelease}</bdi>:demo ? copy.demo : <>{copy.production} · <bdi>v{live.version}</bdi></>}</span>
    <button type="button" className="desk-release-trigger" aria-haspopup="dialog" ref={trigger}
      onClick={() => dialog.current?.showModal()}><History size={15} aria-hidden="true"/>{copy.action}</button>
    <dialog className="desk-release-dialog" aria-labelledby={title} ref={dialog}
      onClose={() => trigger.current?.focus({ preventScroll: true })}>
      <header><h2 id={title}>{copy.action}</h2><button type="button" aria-label={copy.close}
        onClick={() => dialog.current?.close()}><X size={19} aria-hidden="true"/></button></header>
      {astra&&<section><h3><bdi>{astraRelease}</bdi></h3><p>{notes[locale][role]}</p></section>}
      {!astra && !demo && live.version !== history.find(release => release.channel === 'production')?.version && <section>
        <h3>{copy.production} · <bdi>v{live.version}</bdi></h3>
        <p>{copy.verified} <time dateTime={live.verifiedOn}>{formatter.format(new Date(live.verifiedOn+'T00:00:00Z'))}</time></p>
      </section>}
      {history.map(release => <section key={release.channel + release.version}>
        <h3>{copy[release.channel]} · <bdi>v{release.version}</bdi></h3>
        {release.channel === 'production' && release.version === live.version
          ? <p>{copy.verified} <time dateTime={live.verifiedOn}>{formatter.format(new Date(live.verifiedOn+'T00:00:00Z'))}</time></p>
          : <time dateTime={release.date}>{formatter.format(new Date(release.date+'T00:00:00Z'))}</time>}
        <ul>{release.notes.map(note => <li key={note}>{note}</li>)}</ul>
      </section>)}
    </dialog>
  </div>
}
