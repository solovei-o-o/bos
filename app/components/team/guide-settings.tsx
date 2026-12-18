'use client'
import {useState,type FormEvent} from 'react'
import {ArrowLeft,ArrowRight,Check,Pencil,LockKeyhole,UsersRound} from 'lucide-react'
import {voices,type Guide,type Preferences} from '../../lib/guide'
import {hoursText,minuteText,type WindowHours} from '../../lib/workday'
import {validRhythm,rhythmStats,span,type Rhythm} from '../../lib/rhythm'
import {localeFormat} from '../i18n/core'
import {t} from './astra-text'
import {Buddy} from './guide-pilot'
import {useGuide} from './guide-context'

export function Options<K extends string>({options,labels,value,onPick}:{options:readonly K[];labels:Record<K,Parameters<typeof t>[0]>;value:K;onPick:(key:K)=>void}){
  return <div className="ag-options">{options.map(key=>
    <button type="button" key={key} onClick={()=>onPick(key)} aria-pressed={value===key}>{t(labels[key])}</button>)}</div>
}
const toneLabels={kind:'gdKind',concise:'gdConcise',silent:'gdSilent'} as const
const time=(s:string)=>s.split(':').map(Number).reduce((a,b)=>a*60+b)
const lengthText=(m:number)=>Math.floor(m/60)+' '+t('gdHour')+(m%60?' '+(m%60)+' '+t('gdMin'):'')
const segment=([a,b]:WindowHours)=>({left:a/14.4+'%',width:(b-a)/14.4+'%'})
function RhythmPicker({g,r,change}:{g:Guide;r:Rhythm;change:(part:Partial<Rhythm>)=>void}){
  const stats=rhythmStats(r,g.official,g.day,g.rhythm.minute)
  const weekday=(i:number,size:'short'|'long')=>new Intl.DateTimeFormat(localeFormat(),{weekday:size,timeZone:'UTC'}).format(new Date(Date.UTC(2026,0,4+i)))
  const custom=r.custom
  return <>
    <p className="ag-team"><UsersRound size={18}/>{t('gdTeamHours')}</p>
    <div className="ag-options">
      <button type="button" aria-pressed={!custom} onClick={()=>change({custom:false})}>{t('gdRoster')}</button>
      <button type="button" aria-pressed={custom} onClick={()=>change({custom:true})}>{t('gdCustom')}</button>
    </div>
    {custom&&<>
      <div className="ag-days">
        {r.days.map((yes,i)=><button key={i} type="button" aria-pressed={yes} aria-label={weekday(i,'long')}
          onClick={()=>change({days:r.days.map((v,n)=>n===i?!v:v)})}>{weekday(i,'short')}</button>)}
      </div>
      <div className="ag-times">
        {(['start','end','pause'] as const).map((k,i)=>k==='pause'&&span(r.start,r.end)<360?null:<label key={k}>
          {t((['shiftStart','shiftEnd','gdLunch'] as const)[i])}
          <input type="time" name={k} dir="ltr" required value={minuteText(r[k])}
            onChange={e=>e.target.value&&change({[k]:time(e.target.value)})}/>
        </label>)}
      </div>
    </>}
    {!validRhythm(r)?<p className="ag-alert" role="alert">{t('gdInvalid')}</p>:
      <div className="ag-week">
        <div className="ag-segments" aria-live="polite">
          <b><i/>{t('gdNet')} <bdi>{lengthText(stats.personal)}</bdi></b>
          <b><i/>{t('gdShared')} <bdi>{lengthText(stats.shared)}</bdi></b>
        </div>
        <div className="ag-range" dir="ltr"><b/><span>{[0,6,12,18,24].map(h=><small key={h}>{h}</small>)}</span></div>
        {stats.weekdays.map(({personal,common,company},i)=>
          <div className="ag-range" dir="ltr" key={i}>
            <small>{weekday(i,'short')}</small>
            <div role="img" aria-label={weekday(i,'long')+' · '+(personal.map(hoursText).join(', ')||'—')+' · '+t('gdShared')+' '+(common.map(hoursText).join(', ')||'—')}
              title={personal.map(hoursText).join(' · ')}>
              {company.map(w=><i key={w[0]} style={segment(w)}/>)}
              {personal.map(w=><b key={w[0]} style={segment(w)}/>)}
              {common.map(w=><em key={w[0]} style={segment(w)}/>)}
            </div>
          </div>)}
      </div>}
    <small>{t('gdFree')}</small>
  </>
}
export function GuideSettings({g,done}:{g:Guide;done:()=>void}){
  const {busy,submit}=useGuide()
  const [prefs,set]=useState(g.preferences)
  const [rename,toggle]=useState(g.setup||!g.preferences.alias)
  const [schedule,advance]=useState(false)
  const edit=(part:Partial<Preferences>)=>set({...prefs,...part})
  function save(e:FormEvent){
    e.preventDefault()
    if(!schedule){advance(true);return}
    if(!validRhythm(prefs.rhythm))return
    void submit(g,'profile',{preferences:prefs,officialRevision:g.officialRevision}).then(result=>{if(result)done()})
  }
  return <form className="ag-form" onSubmit={save}>
    {schedule?<RhythmPicker g={g} r={prefs.rhythm} change={part=>edit({rhythm:{...prefs.rhythm,...part}})}/>:
      <>
        <Buddy g={g} joy={!g.setup&&!!g.preferences.alias}>
          {!g.setup&&g.preferences.alias?<>{t('orNice')}, <bdi>{g.preferences.alias}</bdi>! {t('gdWelcome')}</>:t('gdWelcome')}
        </Buddy>
        {!rename?<button type="button" className="ym-link" onClick={()=>toggle(true)}><Pencil size={14}/>{t('gdAlias')} <bdi>{prefs.alias}</bdi></button>:<label>{t('gdAlias')}
          <input autoComplete="off" dir="auto" name="alias" maxLength={32} value={prefs.alias} onChange={e=>edit({alias:e.target.value})}/>
        </label>}
        <label>{t('gdContext')}
          <input autoComplete="off" dir="auto" name="context" maxLength={160} placeholder={t('gdExample')}
            value={prefs.context} onChange={e=>edit({context:e.target.value})}/>
        </label>
        <fieldset><legend>{t('gdVoice')}</legend>
          <Options options={voices} labels={toneLabels} value={prefs.voice} onPick={voice=>edit({voice})}/>
        </fieldset>
        <small className="ag-note"><LockKeyhole size={14}/>{t('gdOnlyMe')}</small>
      </>}
    {schedule&&['preview','live'].includes(g.state.stage)&&<small>{t('gdEditNote')}</small>}
    <div className="ag-actions">
      {schedule&&<button className="ym-btn" type="button" onClick={()=>advance(false)}><ArrowLeft size={16}/>{t('back')}</button>}
      <button className="ym-btn ym-primary" key={String(schedule)} type="submit" disabled={busy||schedule&&!validRhythm(prefs.rhythm)}>
        {schedule?<><Check size={16}/>{t('save')}</>:<>{t('gdRhythm')}<ArrowRight size={16}/></>}
      </button>
    </div>
  </form>
}
