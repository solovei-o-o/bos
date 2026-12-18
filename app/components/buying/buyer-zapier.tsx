'use client';

import {ui} from '../i18n/interface';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowUpRight,ChevronRight,Plus,RefreshCw,Webhook} from 'lucide-react';
import {api,jsonBody} from '../api';
import {buyingPath} from '../../lib/buying';
import type {ZapCheck,ZapDraft,ZapMutation,ZapOverview} from '../../lib/buyer-zapier';
import {useBuyerPath} from './buyer-access';
import {initialDraft,ZapEditor} from './zap-editor';
import {ZapSettingsView,routeName,testName} from './zap-settings';
import './buyer-zapier.css';

export function BuyerZapier(){
  const path=useBuyerPath(buyingPath+'/zapier');
  const [data,setData]=useState<ZapOverview>();
  const [selected,select]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [saving,setSaving]=useState(false),[reading,setReading]=useState(false);
  const [editor,setEditor]=useState<{draft:ZapDraft;edit?:ZapCheck}>();
  const [wait,setWait]=useState<{id:string;receipt?:string}>();
  const active=useRef<AbortController|null>(null),pending=useRef(false);
  const setup=useRef<HTMLDivElement>(null);
  const read=useCallback(async (silent=false)=>{
    if(silent&&(active.current||pending.current||document.hidden))return;
    active.current?.abort();
    const ctrl=new AbortController();active.current=ctrl;
    if(!silent)setReading(true);
    try{
      const result=await api<ZapOverview>(path,{signal:ctrl.signal});
      if(ctrl.signal.aborted)return;
      setData(result);
      setError('');
      setWait(prev=>prev&&result.checks.some(c=>c.id===prev.id&&c.receipt?.id===prev.receipt)?prev:undefined);
      return true;
    }catch(cause){
      if(ctrl.signal.aborted)return;
      const e=cause as Error&{status?:number};
      if(e.status===401||e.status===403){setData(undefined);setEditor(undefined);setWait(undefined)}
      setError(e.message||ui("Unable to check delivery. Try again."));
    }finally{
      if(active.current===ctrl){active.current=null;setReading(false)}
    }
  },[path]);
  useEffect(()=>{
    let current=true;
    queueMicrotask(()=>{if(current)void read()});
    return ()=>{current=false;active.current?.abort();active.current=null};
  },[read]);
  useEffect(()=>{
    if(editor)return;
    const refresh=()=>void read(true);
    window.addEventListener('focus',refresh);
    const interval=wait?window.setInterval(refresh,12000):undefined;
    const end=wait?window.setTimeout(()=>setWait(undefined),300000):undefined;
    return ()=>{window.removeEventListener('focus',refresh);clearInterval(interval);clearTimeout(end)};
  },[editor,wait,read]);
  function show(id:string){
    select(id);setNotice('');setError('');
    requestAnimationFrame(()=>{if(window.innerWidth<900)setup.current?.scrollIntoView({block:'start'})});
  }
  async function save(change:ZapMutation){
    if(pending.current)return;
    pending.current=true;setSaving(true);setError('');setNotice('');
    active.current?.abort();
    try{
      const {id}=await api<{id:string}>(path,{method:'POST',...jsonBody(change)});
      setEditor(undefined);setWait(undefined);
      if(!await read()){
        setData(undefined);
        setError(ui("Changes saved. Refresh the list to see the latest settings."));
        return;
      }
      show(change.action==='remove'?'':id);
      setNotice({connect:ui("Zap added. Copy the code into step 2."),edit:ui("Settings saved. Copy the updated code and test again."),
        clear:ui("Test deleted. Live leads are unchanged."),remove:ui("Disconnected from CRM. The Zap itself is still in Zapier.")}[change.action]);
    }catch(cause){
      const e=cause as Error&{status?:number};
      const message=change.action==='connect'&&e.status===409?ui("Check for an existing Zap ID or the 50-Zap limit."):e.message;
      if(e.status===409&&change.action!=='connect'){setEditor(undefined);await read()}
      if(e.status===401||e.status===403){setEditor(undefined);await read()}
      setError(message);
    }finally{pending.current=false;setSaving(false)}
  }
  if(!data)return <div className="zb-wrap">{error?<p role="alert">{error} <button onClick={()=>void read()}>{ui("Retry")}</button></p>:<p role="status">{ui("Loading Zaps…")}</p>}</div>;
  const links=data.checks;
  const check=links.find(c=>c.id===selected)??links[0];
  const suggestions=data.sources.flatMap(source=>source.forms.filter(f=>f.zapId&&!links.some(c=>c.zapId===f.zapId)).map(form=>({source,form})))
    .sort((a,b)=>b.form.zapId!.localeCompare(a.form.zapId!));
  function add(draft:ZapDraft){setEditor({draft});setError('');setNotice('')}
  return <div className="zb-wrap">
    <div className="zb-toolbar">
      <p>{ui("Connect a Facebook form, copy the code and check delivery.")}</p>
      <div className="zb-row">
        <button onClick={()=>{setNotice('');void read()}} disabled={reading||saving} aria-label={ui("Refresh Zaps")}><RefreshCw size={16}/> {ui("Refresh")}</button>
        <button className="zb-primary" onClick={()=>add(initialDraft(data.sources[0]))} disabled={!data.sources.length||saving}><Plus size={16}/> {ui("Add Zap")}</button>
      </div>
    </div>
    {notice&&<p role="status" className="zb-banner">{notice}</p>}
    {error&&!editor&&<p role="alert">{error}</p>}
    {!data.endpoint&&<p role="alert">{ui("An admin needs to configure the CRM intake domain.")}</p>}
    {!data.sources.length?<p className="zb-banner">{ui("No active sources in this workspace. Ask your admin to assign a desk.")}</p>:
    <div className="zb-grid">
      <div className="zb-left">
        {links.length>0&&<section className="buyer-panel zb-list">
          <h2>{ui("My Zaps")} <span>{links.length}</span></h2>
          {links.map(c=><button key={c.id} aria-pressed={check?.id===c.id} onClick={()=>show(c.id)}>
            <span className="zb-label">{c.project}</span>
            <strong>{c.title}</strong>
            <span className="zb-sub">{routeName(c)} · {testName(c)}</span><ChevronRight size={17}/>
          </button>)}
        </section>}
        {!!suggestions.length&&<section className="buyer-panel zb-list">
          <h2>{ui("Existing Zaps")} <span>{suggestions.length}</span></h2>
          {suggestions.map(({source,form})=><button className="zb-known" key={form.id} onClick={()=>add(initialDraft(source,form.id))} disabled={saving}>
            <strong>{form.name}</strong>
            <span className="zb-sub">#{form.zapId} · {ui('Questions · {0}',form.settings.questions.length)}{form.settings.zip?' · ZIP':''}</span><Plus size={17}/>
          </button>)}
        </section>}
        <a className="zb-external" href="https://zapier.com/app/zaps" rel="noopener noreferrer" target="_blank">{ui("Manage Zaps in Zapier")} <ArrowUpRight size={14}/></a>
      </div>
      <div ref={setup} className="zb-detail">{check?
        <ZapSettingsView check={check} path={path} saving={saving} waiting={wait?.id===check.id}
          form={data.sources.find(s=>s.id===check.sourceId)?.forms.find(f=>f.id===check.formId)}
          onRefresh={()=>{setNotice('');void read()}}
          onCopied={()=>setWait({id:check.id,receipt:check.receipt?.id})}
          onEdit={()=>{setError('');setEditor({draft:check,edit:check})}}
          onClear={()=>{if(check.receipt)void save({action:'clear',id:check.id,revision:check.revision,receiptId:check.receipt.id})}}
          onRemove={()=>{if(window.confirm(ui("Disconnect this Zap? Its copied code will stop working. Existing CRM leads and the Zap in Zapier will stay.")))void save({action:'remove',id:check.id,revision:check.revision})}}/>
        :<section className="buyer-panel zb-empty"><Webhook size={34} aria-hidden="true"/>
          <h2>{suggestions.length?ui("Set up CRM delivery"):ui("Connect your first Zap")}</h2>
          <p>{suggestions.length?ui("Choose an existing Zap or add a new one. Your published Zap stays unchanged until you update it in Zapier."):ui("Create your Zap in Zapier, then add its editor link and Facebook Form ID here.")}</p>
          <ol><li>{ui("Choose the desk and fields.")}</li><li>{ui("Paste the generated JavaScript into step 2.")}</li><li>{ui("Test the mapping before publishing.")}</li></ol>
          <p>{ui("Test results stay here, outside sales queues and CPL.")}</p>
        </section>}
      </div>
    </div>}
    {editor&&<ZapEditor sources={data.sources} start={editor.draft} edit={editor.edit} saving={saving} error={error} onSave={save} onClose={()=>{setEditor(undefined);setError('')}}/>}
  </div>;
}
