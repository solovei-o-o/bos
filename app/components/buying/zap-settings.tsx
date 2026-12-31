'use client';

import {ui} from '../i18n/interface';
import {useEffect,useRef,useState} from 'react';
import {AlertCircle,ArrowUpRight,Check,CheckCircle2,Clipboard,FileCode2,RefreshCw,Settings2,Trash2} from 'lucide-react';
import {missingFields,zapEditor,zapHistory,zapMappings,type ZapCheck,type ZapForm} from '../../lib/buyer-zapier';
import {api} from '../api';

import {localeFormat} from '../i18n/core';

const stamp=(time:string)=>new Intl.DateTimeFormat(localeFormat(),{
  month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short',
}).format(new Date(time));

export function routeName(check:ZapCheck){
  if(!check.active)return ui("Key needed");
  if(check.approval==='pending')return ui("Awaiting approval");
  if(check.approval==='paused')return ui("Paused");
  return ui("Route approved");
}
export function testName(check:ZapCheck){
  if(!check.receipt)return ui("No test yet");
  return missingFields(check.settings,check.receipt.fields).length?ui("Check fields"):ui("Test received");
}
function ZapCode({path,version,onCopied}:{path:string;version:number;onCopied:()=>void}){
  const [code,setCode]=useState(''),[error,setError]=useState(''),[attempt,retry]=useState(0);
  const [copied,setCopied]=useState(false),[show,setShow]=useState(false);
  const area=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    const request=new AbortController();
    api<{version:number;code:string}>(path,{signal:request.signal}).then(response=>{
      if(request.signal.aborted)return;
      if(response.version!==version)throw new Error(ui("Refresh the form to get the latest settings."));
      setCode(response.code);
    }).catch(e=>{if(!request.signal.aborted)setError(e.message||ui("Could not load code."));});
    return ()=>request.abort();
  },[path,version,attempt]);
  useEffect(()=>{
    if(!copied)return;
    const t=setTimeout(()=>setCopied(false),3200);
    return ()=>clearTimeout(t);
  },[copied]);
  async function copy(){
    try{
      await navigator.clipboard.writeText(code);
      setCopied(true);setError('');onCopied();
    }catch{
      setShow(true);setError(ui("Select the code below and copy it manually."));
      requestAnimationFrame(()=>area.current?.select());
    }
  }
  return <div className="zb-code">
    <div className="zb-row">
      <button className="zb-primary" disabled={!code} onClick={copy}>
        {copied?<Check size={16}/>:<Clipboard size={16}/>}{copied?ui("Code copied"):ui("Copy JavaScript")}
      </button>
      {code&&<button onClick={()=>setShow(!show)} aria-expanded={show}><FileCode2 size={16}/>{show?ui("Hide code"):ui("View code")}</button>}
      {!code&&error&&<button onClick={()=>{setError('');retry(n=>n+1)}}>{ui("Retry")}</button>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {show&&<textarea ref={area} onFocus={e=>e.currentTarget.select()} aria-label={ui("Code for Zapier")} readOnly spellCheck={false} rows={10} value={code}/>}
  </div>;
}

export function ZapSettingsView({check:c,path,form,saving,onRefresh,onEdit,onRemove,onClear,onCopied,waiting}:{
  check:ZapCheck;path:string;form?:ZapForm;saving:boolean;waiting:boolean;
  onRefresh:()=>void;onEdit:()=>void;onRemove:()=>void;onClear:()=>void;onCopied:()=>void;
}){
  const missing=c.receipt?missingFields(c.settings,c.receipt.fields):[];
  const items=zapMappings(c.settings);
  const allowed=c.active&&['registered','approved'].includes(c.approval);
  const fieldsId='mapped-'+c.id;
  return <article className="buyer-panel zb-setup">
    <header>
      <div className="zb-row"><span className="zb-label">{c.project} · {c.source}</span>
        <span className="zb-state" data-tone={allowed?'good':'warn'}>{routeName(c)}</span></div>
      <h2>{c.title}</h2>
      <div className="zb-row zb-links">
        <a href={zapEditor(c.zapId)} target="_blank" rel="noopener noreferrer">{ui("Open Zap")} <ArrowUpRight size={14}/></a>
        <a href={zapHistory(c.zapId)} target="_blank" rel="noopener noreferrer">{ui("Zap history")} <ArrowUpRight size={14}/></a>
        <button onClick={onEdit} disabled={saving}><Settings2 size={15}/> {ui("Form settings")}</button>
      </div>
    </header>
    <div className="zb-receipts">
      <section>
        <div className="zb-label">{ui("Test in CRM")}</div>
        <strong role="status" data-tone={!c.receipt?'neutral':missing.length?'warn':'good'}>
          {c.receipt?(missing.length?<AlertCircle size={16}/>:<CheckCircle2 size={16}/>):null}{testName(c)}
        </strong>
        {c.receipt?<><p>{stamp(c.receipt.receivedAt)} · #{c.receipt.id.slice(0,8)}</p>
          {missing.length>0&&<p className="zb-warn">{ui("Missing in sample ·")} {missing.map(m=>m.name).join(', ')}</p>}
          <button className="zb-text" onClick={onClear} disabled={saving}><Trash2 size={14}/> {ui("Delete test")}</button></>
          :<p>{waiting?ui("Waiting for Test step…"):ui("Use a sample in step 2.")}</p>}
      </section>
      <section><div className="zb-label">{ui("Live leads via this code")}</div>
        <strong>{c.lastLiveAt?stamp(c.lastLiveAt):ui("No deliveries yet")}</strong>
        <p>{c.lastLiveAt?ui("Latest lead created in CRM."):ui("Existing Zaps using older code are not counted here.")}</p>
        <button className="zb-text" disabled={saving} onClick={onRefresh}><RefreshCw size={14}/> {ui("Check now")}</button>
      </section>
    </div>
    {!allowed&&<p className="zb-banner">{!c.active?ui("Ask an admin to enable the source key for this desk."):c.approval==='paused'?ui("An admin paused this route."):ui("You can test now. Wait for admin approval before publishing real leads.")}</p>}
    <section className="zb-step">
      <span className="zb-num">1</span><div>
        <h3>Facebook Lead Ads → New Lead</h3>
        <p>{ui('Select {0} and {1}. Load a fresh sample.',form?.pageId?ui('page {0}',form.pageId):ui('the Facebook page'),form?.formName||form?.name||ui('the matching form'))}</p>
        <div className="zb-id">{ui("Form ID")} <code>{c.formId}</code></div>
      </div>
    </section>
    <section className="zb-step">
      <span className="zb-num">2</span><div>
        <h3>Code by Zapier → Run Javascript</h3>
        <p>{ui('In Input Data, map the values from step 1. Keep the key for {0} in Zapier.',c.project+' · '+c.source)}</p>
        <div className="zb-fixed"><code>crm_source_key</code> {ui("Existing source key")} <code>mode</code> test → live</div>
        <details id={fieldsId} open={missing.length>0||undefined}>
          <summary>{ui('Input Data · Facebook fields · {0}',items.length)}</summary>
          <div className="zb-fields">{items.map(m=><div key={m.name}>
            <code>{m.name}</code><span>{/^q\d+$/.test(m.name)?m.label:ui(m.label)}{m.optional?ui(" (optional)"):''}</span>
            {c.receipt&&<em data-tone={c.receipt.fields.includes(m.name)?'good':m.optional?'neutral':'warn'}>
              {c.receipt.fields.includes(m.name)?ui("Received"):m.optional?ui("Empty"):ui("Missing")}</em>}
          </div>)}</div>
        </details>
        <ZapCode key={c.id+'-'+c.config} path={path+(path.includes('?')?'&':'?')+'code='+c.id} version={c.config} onCopied={onCopied}/>
      </div>
    </section>
    <section className="zb-step">
      <span className="zb-num">3</span><div>
        <h3>{ui("Test, then publish in Zapier")}</h3>
        <p>{ui('Paste the code in step 2. Set mode to test, then click Test step. Check the receipt above. Tests store only field names.')}</p>
        <p><b>{ui('Before publishing, change mode to live.')}</b> {ui("In test mode real leads will not enter the sales queue. With live mode, use only a Meta dummy for testing.")}</p>
      </div>
    </section>
    <footer><span>{ui("CRM settings do not edit the Zap in Zapier.")}</span>
      <button className="zb-text" onClick={onRemove} disabled={saving}><Trash2 size={14}/> {ui("Disconnect")}</button></footer>
  </article>;
}
