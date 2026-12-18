'use client';

import {ui} from '../i18n/interface';
import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,Plus,Trash2,X} from 'lucide-react';
import {defaultZapSettings,maxQuestions,parseZapId,type ZapCheck,type ZapDraft,type ZapMutation,type ZapSettings,type ZapSource} from '../../lib/buyer-zapier';

export function initialDraft(source:ZapSource,formId=''):ZapDraft {
  const form=source.forms.find(f=>f.id===formId);
  return {sourceId:source.id,title:form?.title??form?.name??'',formId,zapId:form?.zapId??'',
    settings:form?.settings??defaultZapSettings()};
}

const options=[
  ['lastName','Last name'],['email','Email'],['zip','ZIP code'],['address','Street address'],['attribution','Campaign & creative'],
] as const;
export function ZapEditor({sources,start,edit,onSave,onClose,saving,error}:{
  sources:ZapSource[];start:ZapDraft;edit?:ZapCheck;onSave:(change:ZapMutation)=>void;
  onClose:()=>void;saving:boolean;error:string;
}){
  const [draft,setDraft]=useState(start);
  const [invalid,setInvalid]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const section=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const d=dialog.current!,previous=document.activeElement;
    d.showModal();
    return ()=>{d.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus()};
  },[]);
  const dirty=JSON.stringify(start)!==JSON.stringify(draft);
  function close(){if(!saving&&(!dirty||window.confirm(ui("Discard your changes?"))))onClose()}
  const source=sources.find(s=>s.id===draft.sourceId);
  const mapped=source?.forms.find(f=>f.id===draft.formId);
  const known=sources.flatMap(item=>item.forms).find(f=>f.zapId===parseZapId(draft.zapId)&&!!f.zapId);
  const s=draft.settings;
  function change(p:Partial<ZapDraft>){setInvalid('');setDraft(d=>({...d,...p}))}
  function choose(src:ZapSource,formId:string,reset=false){
    const next=initialDraft(src,formId);
    const automatic=!draft.zapId||!!(known&&mapped?.id===known.id);
    const suggested=!draft.title||draft.title===mapped?.title||draft.title===known?.title;
    change({...next,zapId:automatic?next.zapId:draft.zapId,title:suggested?next.title:draft.title,
      settings:reset||mapped||src.forms.some(f=>f.id===formId)?next.settings:draft.settings});
  }
  function setZap(value:string){
    const zapId=parseZapId(value);
    if(zapId&&zapId!==parseZapId(draft.zapId)){
      for(const src of sources){
        const match=src.forms.find(f=>f.zapId===zapId);
        if(match){
          const next=initialDraft(src,match.id);
          change({...next,zapId:value,title:!draft.title||draft.title===mapped?.title?next.title:draft.title});
          return;
        }
      }
    }
    change({zapId:value});
  }
  function settings(p:Partial<ZapSettings>){change({settings:{...s,...p}})}
  function setQuestions(questions:string[],focus?:number){
    settings({questions});
    if(focus!==undefined)requestAnimationFrame(()=>section.current?.querySelectorAll('input')[focus]?.focus());
  }
  function move(i:number,direction:number){
    const q=s.questions.slice();
    [q[i],q[i+direction]]=[q[i+direction],q[i]];
    setQuestions(q,i+direction);
  }
  const inError=invalid||error;
  return <dialog ref={dialog} className="zb-modal" aria-labelledby="zb-editor-title"
    onCancel={e=>{e.preventDefault();close()}}>
    <form onSubmit={e=>{
      e.preventDefault();
      if(!source||saving)return;
      const title=draft.title.trim(),formId=draft.formId.trim(),zapId=parseZapId(draft.zapId);
      if(!title||!zapId||!/^[1-9]\d{4,24}$/.test(formId))return setInvalid(ui("Enter the Zap name, numeric Facebook Form ID and Zapier editor link or ID."));
      if(known&&known.id!==formId)return setInvalid(ui("Choose the matching form or enter a new Zap ID."));
      const questions=s.questions.map(q=>q.trim());
      if(questions.some(q=>!q)||new Set(questions.map(q=>q.toLowerCase())).size!==questions.length)
        return setInvalid(ui("Each question needs a different label. Remove empty rows."));
      const fields={...s,questions};
      onSave(edit?{action:'edit',id:edit.id,revision:edit.revision,title,settings:fields}
        :{action:'connect',draft:{sourceId:source.id,title,formId,zapId,settings:fields}});
    }}>
      <header><h2 id="zb-editor-title">{edit?ui("Edit form settings"):ui("Add Zap")}</h2>
        <button type="button" aria-label={ui("Close form settings")} disabled={saving} onClick={close}><X size={19}/></button>
      </header>
      <fieldset disabled={saving}>
        <div className="zb-form-grid">
          <label className="zb-wide">{ui("Zap name")}<input required autoFocus={!edit} maxLength={120} value={draft.title}
            placeholder={ui("e.g. Service A — Emergency")} onChange={e=>change({title:e.target.value})}/></label>
          {!edit&&<label className="zb-wide">{ui("Zapier editor URL or Zap ID")}<input required maxLength={512} value={draft.zapId}
            placeholder="https://zapier.com/editor/…" onChange={e=>setZap(e.target.value.trim())}/></label>}
          <label>{ui("Desk & source")}<select disabled={!!edit} value={draft.sourceId}
            onChange={e=>choose(sources.find(src=>src.id===e.target.value)!,'',true)}>
            {sources.map(src=><option key={src.id} value={src.id}>{src.project} · {src.name}</option>)}</select></label>
          <label>{ui("Facebook Form ID")}<input inputMode="numeric" required disabled={!!edit} value={draft.formId} maxLength={25}
            placeholder={ui("Form ID from step 1")} onChange={e=>{if(source)choose(source,e.target.value.trim())}}/></label>
        </div>
        {!edit&&source&&source.forms.length>0&&<label className="zb-select">{ui("Use an existing form")}
          <select value={mapped?.id||''} onChange={e=>choose(source,e.target.value,true)}><option value="">{ui("New form · enter ID above")}</option>
            {source.forms.map(f=><option key={f.id} value={f.id}>{f.name} · {f.id}</option>)}
          </select></label>}
        {!edit&&draft.formId&&<p>{mapped?ui("This form has an approved route."):ui("You can test this form now. An admin must approve its live route.")}</p>}
        <h3>{ui("Contact fields")}</h3>
        <p>{ui("Phone and name are required. Select the other fields in the form.")}</p>
        <label className="zb-select">{ui("Name format")}<select value={s.fullName?'single':'split'} onChange={e=>settings({fullName:e.target.value==='single'})}>
          <option value="split">{ui("Separate first and last names")}</option><option value="single">{ui("Full name in one field")}</option>
        </select></label>
        <div className="zb-options">{options.map(([key,label])=>key==='lastName'&&s.fullName?null:
          <label key={key}><input type="checkbox" checked={s[key]} onChange={e=>settings({[key]:e.target.checked})}/>{ui(label)}</label>)}</div>
        <div className="zb-row"><h3>{ui("Questions")}</h3>
          <label className="zb-toggle"><input type="checkbox" checked={s.questions.length>0}
            onChange={e=>{if(e.target.checked)setQuestions([''],0);
              else if(!s.questions.some(q=>q.trim())||window.confirm(ui("Remove all questions from this draft?")))setQuestions([])}}/> {ui("Include questions")}</label></div>
        {!!s.questions.length&&<>
          <p>{ui("Use the order in Facebook. Map each answer to its matching number in Zapier.")}</p>
          <div className="zb-questions" ref={section}>{s.questions.map((q,i)=><div key={i}>
            <label>Q{i+1}<input required maxLength={256} aria-label={ui("Question ")+(i+1)} value={q}
              placeholder={ui("Question as shown to the customer")} onChange={e=>setQuestions(s.questions.map((label,n)=>n===i?e.target.value:label))}/></label>
            <button type="button" aria-label={ui('Move question {0} up',i+1)} disabled={!i} onClick={()=>move(i,-1)}><ArrowUp size={15}/></button>
            <button type="button" aria-label={ui('Move question {0} down',i+1)} disabled={i===s.questions.length-1} onClick={()=>move(i,1)}><ArrowDown size={15}/></button>
            <button type="button" aria-label={ui("Remove question ")+(i+1)} onClick={()=>setQuestions(s.questions.filter((_,n)=>n!==i))}><Trash2 size={15}/></button>
          </div>)}</div>
          <button type="button" disabled={s.questions.length>=maxQuestions} onClick={()=>setQuestions([...s.questions,''],s.questions.length)}><Plus size={16}/> {ui("Add question")}</button>
        </>}
      </fieldset>
      <footer>{inError&&<span role="alert">{inError}</span>}
        <button type="button" disabled={saving} onClick={close}>{ui("Cancel")}</button>
        <button type="submit" className="zb-primary" disabled={saving||!!edit&&!dirty}>{saving?ui("Saving…"):edit?ui("Save settings"):ui("Add Zap")}</button>
      </footer>
    </form>
  </dialog>;
}
