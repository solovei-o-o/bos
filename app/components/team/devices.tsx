'use client'
import {useState} from 'react'
import {Check,MonitorSmartphone,Unlink} from 'lucide-react'
import type {Devices} from '../../server/team/devices'
import {t} from './astra-text'
import {Modal,send,stamp,State,team,useAction,useLoad} from './tools'

export function DevicePanel(){
  const query=useLoad<Devices>(team+'devices',15000)
  const action=useAction()
  const [form,show]=useState(false)
  const [code,edit]=useState('')
  const [target,select]=useState<Devices['devices'][number]>()
  const [waiting,confirm]=useState('')
  const value=code.toLowerCase().replace(/[\s-]/g,'')
  const close=()=>{show(false);select(undefined);edit('');action.clear()}
  return <section className="ym-card ym-stack ax-devices">
    <h2 className="ym-row"><MonitorSmartphone size={18}/>{t('devices')}</h2>
    <State query={query}/>
    {query.data&&<>
      {query.data.canPair?<button className="ym-btn" onClick={()=>show(true)}>{t('linkApp')}</button>:<p className="ax-note">{t('linkSso')}</p>}
      {waiting&&query.data.devices.some(d=>d.id===waiting&&!d.connected)&&<p className="ym-success" role="status">{t('linkFinish')}</p>}
      {query.data.devices.map(d=><div key={d.id} className="ym-between">
        <div><strong>{d.device}</strong> · {t(d.connected?'paired':'awaiting')}
          <small style={{display:'block'}}>{t('until')} {stamp(new Date(d.expires).toISOString())}</small></div>
        <button className="ym-icon" aria-label={t('revoke')+' · '+d.device} title={t('revoke')} onClick={()=>select(d)}><Unlink size={17}/></button>
      </div>)}
    </>}
    {form&&<Modal title={t('linkApp')} busy={action.busy} onClose={close}>
      <form className="ym-stack" onSubmit={event=>{
        event.preventDefault()
        const data=new FormData(event.currentTarget)
        if(!/^[a-f0-9]{24}$/.test(value))return
        void action.run(async()=>{
          const response=await send<Devices>(team+'devices',{action:'allow',code:value,device:data.get('device')})
          confirm(response.devices.find(d=>!d.connected&&d.device===data.get('device'))?.id??'')
          close()
        },'', 'saved')
      }}>
        <p>{t('linkHint')}</p>
        <label>{t('devices')}<select name="device">{['macOS','iOS','Android'].map(name=><option key={name}>{name}</option>)}</select></label>
        <label>{t('code')}<input dir="ltr" name="device-code" required maxLength={48} autoComplete="off" autoCapitalize="characters"
          spellCheck={false} placeholder="0000-0000-0000-0000-0000-0000" value={code} onChange={e=>edit(e.currentTarget.value)}/></label>
        {action.feedback}
        <button className="ym-btn ym-primary" disabled={action.busy||!/^[a-f0-9]{24}$/.test(value)}><Check size={17}/>{t('confirm')}</button>
      </form>
    </Modal>}
    {target&&<Modal title={t('revoke')+' · '+target.device} onClose={close} busy={action.busy}>
      <div className="ym-stack">
        <p>{target.device} · {stamp(target.created)}</p>
        {action.feedback}
        <button className="ym-btn" disabled={action.busy} onClick={()=>void action.run(async()=>{
          await send(team+'devices',{action:'revoke',id:target.id});close()
        },'','saved')}><Unlink size={15}/>{t('revoke')}</button>
      </div>
    </Modal>}
  </section>
}
