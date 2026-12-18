'use client'
import Image from 'next/image'
import {useState} from 'react'
import {ArrowLeft,ArrowRight,Check,ChevronRight,House,MessageCircle,PanelTop} from 'lucide-react'
import {asset,photoSize,describeField,choicesFor,optional,exampleFor,testForm,validAnswer,type Design,type Field,type Market} from '../../lib/studio'
import {ui} from '../i18n/interface'
import {showMe} from './orbit-actions'

const types={email:'email',phone:'tel',zip:'text'}
const guideCopy={
  garage:[['What do you notice?','Make a note of changes in movement, noise, or the response to your remote.'],
    ['What happens next?','The coordinator will ask about your service area and preferred time. A visit is set only after you confirm.']],
  adu:[['1  /  Your site','Start with the space you have. A detached home gives you separation. An addition may preserve more of your yard.'],
    ['2  /  Your plans','A guest room, independent apartment or garage conversion each call for a different layout. Ask about local requirements during your planning call.']],
}
type PreviewProps={spec:Design;market:Market;cid:string;onTest?:()=>void;busy:boolean;tested:boolean}
export function StudioPreview({spec:d,market,cid,onTest,busy,tested}:PreviewProps){
  const [data,answer]=useState<Partial<Record<Field,string>>>({})
  const [position,set]=useState(0),[agree,consent]=useState(false),[success,finish]=useState(false)
  const [missing,error]=useState<Field|'consent'>()
  const chat=d.format==='chat',flow=chat||d.format==='quiz'
  const i=Math.min(position,d.fields.length-1),last=!flow||i===d.fields.length-1
  const fields=flow?d.fields.slice(i,i+1):d.fields
  function update(k:Field,v:string){
    error(undefined)
    answer({...data,[k]:v})
  }
  function reset(){
    answer({});set(0);consent(false);finish(false);error(undefined)
  }
  function submit(){
    const invalid=(last?d.fields:fields).find(k=>!validAnswer(k,data[k]??'',market))
    if(invalid){
      set(d.fields.indexOf(invalid));error(invalid)
      return
    }
    if(!last){set(i+1);return}
    if(!agree){error('consent');return}
    // Only a synthetic receipt id can leave this in-memory preview. Neither
    // personal answers, real conversion hits nor CRM forms are submitted.
    if(!testForm(d,market,{fields:data,cid,consent:agree}))return
    finish(true)
    if(onTest)onTest()
  }
  const Icon=chat?MessageCircle:market==='garage'?PanelTop:House
  return <>
    <div className="st-testbar">
      <span>{ui('Тест без надсилання')} · <bdi dir="ltr">{cid}</bdi></span>
      <button type="button" className="ym-link" disabled={busy} data-test-fill data-studio-check onClick={()=>{
        if(success){reset();return}
        answer(Object.fromEntries(d.fields.map(k=>[k,exampleFor(k,market)])))
        error(undefined);set(d.fields.length-1)
      }}>{ui(success?'Ще раз':'Підставити тестові дані')}</button>
    </div>
    <div className="st-site" lang="en" dir="ltr" data-layout={d.format} data-design={d.look}>
      <div className="st-brand"><Icon size={20} strokeWidth={1.65}/><b>{d.brand}</b><small>Preview</small></div>
      <div className="st-site-layout">
        <div className="st-story">
          <div className="st-hero">
            <Image unoptimized {...photoSize(d.image)} src={asset(d.image)} alt="" loading="lazy"/>
            <div><h2>{d.headline}</h2><p>{d.intro}</p></div>
          </div>
          {d.format==='guide'&&<div className="st-copy">
            {guideCopy[market].map(([h,p])=><div key={h}><h3>{h}</h3><p>{p}</p></div>)}
          </div>}
        </div>
        <div className="st-form">
          {success?<div className="st-thanks" role="status"><Check size={32}/><h3>{d.thanks}</h3>
            <p>Test only · No request sent</p>
            <button type="button" onClick={reset}>Try again</button>
          </div>:<form autoComplete="off" noValidate onSubmit={e=>{e.preventDefault();submit()}}>
            <div className="st-topline">
              <h3>{chat?'Start here':flow?'A few details':'Your request'}</h3>
              {flow&&<small>{i+1} / {d.fields.length}</small>}
            </div>
            {flow&&<progress value={i+1} max={d.fields.length}/>}
            {chat&&d.fields.slice(0,i).map(k=><div className="st-conversation" key={k}>
              <span>{describeField(k,market)}</span><b>{data[k]||'Skip'}</b></div>)}
            {fields.map(k=>{
              const opts=choicesFor(k,market)
              const inputProps={value:data[k]??'','aria-invalid':missing===k,disabled:busy,required:!optional(k)}
              return <label key={k} data-sample={k}>
                <span>{describeField(k,market)}{optional(k)?' (optional)':''}</span>
                {opts.length?<select {...inputProps} onChange={e=>update(k,e.target.value)}>
                  <option value="">Choose one</option>
                  {opts.map(text=><option key={text}>{text}</option>)}
                </select>:k==='details'?<textarea {...inputProps} rows={2} maxLength={400} onChange={e=>update(k,e.target.value)}/>:
                  <input {...inputProps} type={types[k as keyof typeof types]??'text'}
                    inputMode={k==='zip'?'numeric':undefined} maxLength={k==='zip'?5:k==='phone'?22:k==='email'?160:80}
                    autoComplete="off" placeholder={exampleFor(k,market)} onChange={e=>update(k,e.target.value)}/>}
                {missing===k&&<span role="alert">Check this answer.</span>}
              </label>
            })}
            {last&&<label className="st-consent">
              <input type="checkbox" checked={agree} required disabled={busy} aria-invalid={missing==='consent'}
                onChange={e=>{error(undefined);consent(e.target.checked)}}/>
              <span>I agree to be contacted about this request. This is a test. My answers stay in the preview.</span>
            </label>}
            {missing==='consent'&&<span role="alert">Confirm the test consent to continue.</span>}
            <div className="st-submit">
              {flow&&i>0&&<button type="button" aria-label="Back" disabled={busy} onClick={()=>{set(i-1);error(undefined)}}><ArrowLeft size={16}/></button>}
              <button type="submit" disabled={busy}>{last?d.cta:'Continue'}<ArrowRight size={17}/></button>
            </div>
          </form>}
        </div>
      </div>
    </div>
    <div className="st-testbar">
      <span>{ui(tested?'Перевірка форми пройшла':'Значення форми залишаються тут')}</span>
      {!success&&<button className="ym-link" type="button" onClick={()=>showMe('tools',{local:true,section:'studio',result:'draft'})}>
        {ui('Показати форму')}<ChevronRight size={15}/></button>}
    </div>
  </>
}
