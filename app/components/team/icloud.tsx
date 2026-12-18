'use client'
import {ui} from '../i18n/interface'
import {useState,type FormEvent} from 'react'
import {Cloud} from 'lucide-react'
import type {icloud,icloudEvents} from '../../server/team/icloud'
import {f,Modal,send,State,team,useAction,useLoad,type Desk} from './tools'

type Apple=Extract<Awaited<ReturnType<typeof icloud>>,{connected:boolean}>
type Feed=Awaited<ReturnType<typeof icloudEvents>>
export type Linked=Extract<Apple,{connected:true}>
export function useApple(desk:Desk,range:string){
  const link=useLoad<Apple>(desk.icloud?team+'icloud':null,60000)
  const connected=link.data?.connected?link.data:undefined
  const option=connected?.options.find(o=>o.id===connected.selected)
  const feed=useLoad<Feed>(connected&&option?team+'icloud-events'+range+'&version='+connected.version:null,60000)
  return {link,connected,feed,canCreate:option?.canCreate}
}

export function CloudSettings({apple,desk}:{apple:ReturnType<typeof useApple>;desk:Desk}){
  const [show,toggle]=useState(()=>new URLSearchParams(location.search).get('icloud')==='setup')
  const {link,connected}=apple
  const expired=link.data&&'expired' in link.data?link.data.expired:undefined
  const ownerEmail=link.data&&!link.data.connected?link.data.ownerEmail:undefined
  const action=useAction()
  const local=show&&window.location.hostname==='127.0.0.1'&&document.querySelector<HTMLMetaElement>('meta[name="ym-local-review"]')?.content
  const submit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    void action.run(async()=>{
      await send(team+'icloud',{action:'connect',replace:expired,email:local?desk.google.email:f(form,'email'),password:local||f(form,'password')})
      toggle(false)
    })
  }
  return <div className="ym-stack">
    <State query={link}/>
    {link.data&&<div className="ym-connection"><div><b>iCloud</b>
      <small>{connected?connected.email:expired?ui('Оновіть підключення Apple.'):ui('Перегляд подій і запис у вибраний календар')}</small></div>
      {connected?<button className="ym-btn" disabled={action.busy} onClick={()=>{
        if(confirm(ui('Від’єднати iCloud і видалити збережені дані доступу? Події в Apple залишаться.')))
          void action.run(()=>send(team+'icloud',{action:'disconnect',version:connected.version}))
      }}>{ui("Від’єднати iCloud")}</button>:<button className="ym-btn" onClick={()=>{action.clear();toggle(true)}}><Cloud size={16}/>{ui("Під’єднати iCloud")}</button>}
    </div>}
    {connected&&<label className="ym-form">{ui("Календар iCloud")}
      <select aria-label={ui("Календар iCloud")} disabled={action.busy} value={connected.selected??''} onChange={e=>{
        const id=e.target.value
        void action.run(()=>send(team+'icloud',{action:'choose',version:connected.version,id}))
      }}>
        <option value="" disabled>{ui("Оберіть календар…")}</option>
        {connected.options.map(o=><option key={o.id} value={o.id}>{o.name}{!o.canCreate?ui(' · лише читання'):''}</option>)}
      </select>
    </label>}
    {!show&&action.feedback}
    {show&&link.data&&!connected&&<Modal title={ui("Під’єднати iCloud")} busy={action.busy} onClose={()=>{toggle(false);action.clear()}}>
      <form className="ym-form" onSubmit={submit} autoComplete="off">
        {local?<p>{ui("Тестовий iCloud для ")}{desk.google.email}{ui(". Дані залишаються на цьому Mac.")}</p>:<>
          <p>{ui("Для доступу до календаря створіть ")}<a className="ym-link" target="_blank" rel="noreferrer" href="https://support.apple.com/en-us/102654">{ui("окремий пароль програми Apple")}</a>{ui(". Не вводьте свій основний пароль.")}</p>
          <label>{ui("Адреса облікового запису Apple")}<input type="email" name="email" defaultValue={ownerEmail} readOnly={!!ownerEmail} autoComplete="off" required maxLength={254}/></label>
          <label>{ui("Пароль програми")}<input type="password" name="password" autoComplete="new-password" pattern="[A-Za-z]{4}(-[A-Za-z]{4}){3}" placeholder="xxxx-xxxx-xxxx-xxxx" required maxLength={19}/></label>
          <small>{ui("Зашифровані дані підключення зберігаються до від’єднання. Ви можете відкликати пароль у налаштуваннях Apple.")}</small>
        </>}
        {action.feedback}<button className="ym-btn ym-primary" disabled={action.busy}>{ui("Отримати календарі")}</button>
      </form>
    </Modal>}
  </div>
}
