'use client';
import {useLivePanel} from './live-panel';
import { useState, type FormEvent } from 'react';
import { api, jsonBody } from '../api';
import { useI18n, localeFormat } from '../i18n';
import { materialsCopy } from './materials-copy';
import './materials.css';
import { materialPresets } from './material-presets';

type Kind = 'image' | 'video' | 'copy' | 'landing' | 'document';
type Channel = 'meta' | 'google';
type Source = { id: string; name: string; projectName: string; active: number };
type Material = { id: string; revision: number; name: string; sourceId: string; creativeKey: string; kind: Kind; channel: Channel;
  assetUrl: string; adCopy: string; archived: number; leads: number; valid: number; qualified: number; appointments: number; sales: number };
type Library = { sources: Source[]; materials: Material[]; page: number; pageSize: number; total: number; from:string; to:string };
type Editor = Pick<Material,'name'|'sourceId'|'creativeKey'|'kind'|'channel'|'assetUrl'|'adCopy'> & { record?: Material; requestId: string };
const kinds: Kind[] = ['image','video','copy','landing','document'];
const metrics = ['leads','valid','qualified','appointments','sales'] as const;
const endpoint = '/api/core/materials';
const defaultDates = () => {
  const at = Date.now();
  return { from: new Date(at - 29 * 86400000).toISOString().slice(0,10), to: new Date(at).toISOString().slice(0,10) };
};
const newFilters = () => ({ ...defaultDates(), q:'', sourceId:'', channel:'', state:'active' });
const paramsFor = (filter: ReturnType<typeof newFilters>, page: number) => new URLSearchParams([
  ...Object.entries(filter).filter(([,v])=>v !== ''),['page',String(page)],
]).toString();
function errorCode(error: unknown) {
  const code = (error as {code?:string})?.code;
  return code === 'material_conflict' ? 'conflict' : code === 'material_invalid' ? 'invalid' :
    code === 'material_forbidden' || code?.startsWith('site_membership') ? 'denied' : 'failed';
}

export function MaterialsPanel() {
  const {locale} = useI18n(), t = materialsCopy[locale];
  const [filter, setFilter] = useState(newFilters), [query, setQuery] = useState(() => paramsFor(filter,1));
  const [tick, setTick] = useState(0);
  const [busy,setBusy] = useState(false);
  const [writeError,setError] = useState<ReturnType<typeof errorCode> | null>(null);
  const [notice,setNotice] = useState<'saved'|'copied'|'copyManual'|null>(null);
  const [editor,setEditor] = useState<Editor | null>(null), [selected,setSelected] = useState<string | null>(null);
  const {data,code}=useLivePanel<Library>(endpoint+'?'+query,{version:tick,poll:0})
  const error=code?errorCode({code}):writeError
  const loading=!data&&!code
  if(data){
    const lastPage=Math.max(1,Math.ceil(data.total/data.pageSize))
    if(data.page>lastPage){
      const corrected=new URLSearchParams(query)
      corrected.set('page',String(lastPage))
      if(corrected.toString()!==query)setQuery(corrected.toString())
    }
  }
  const active = data?.sources.filter(s=>s.active) ?? [];
  const sourceLabel = (s:Source) => s.projectName + ' · ' + s.name;
  const patch = <K extends keyof Editor,>(key: K,value: Editor[K]) => setEditor(e=>e && {...e,[key]:value});
  const filterValue = (key:keyof typeof filter,value:string) => setFilter(old=>({...old,[key]:value}));
  const displayPage = (page:number) => {const next = new URLSearchParams(query); next.set('page',String(page)); setQuery(next.toString());};
  const submitFilters = (e:FormEvent) => {e.preventDefault();setError(null); setSelected(null); setQuery(paramsFor(filter,1)); setTick(v=>v+1);};
  const start = (record?:Material) => {
    setError(null); setNotice(null);
    const requestId = crypto.randomUUID();
    setEditor(record ? {...record,record,requestId} : {
      name:'',sourceId:active.some(s=>s.id===filter.sourceId) ? filter.sourceId : (active[0]?.id ?? ''),
      creativeKey:'',kind:'image',channel:'meta',assetUrl:'',adCopy:'',requestId,
    });
  };
  async function mutate(input:object) {
    setBusy(true); setNotice(null); setError(null);
    try {
      await api(endpoint,{method:'POST',...jsonBody(input)});
      setEditor(null); setNotice('saved'); setTick(v=>v+1);
      window.dispatchEvent(new Event('crm:core-updated'));
    } catch(cause){setError(errorCode(cause));} finally {setBusy(false);}
  }
  const submit = (event:FormEvent) => {
    event.preventDefault();
    if (!editor || busy) return;
    const {name,kind,assetUrl,adCopy,requestId,record,sourceId,creativeKey,channel} = editor;
    void mutate(record ? {action:'update',id:record.id,revision:record.revision,requestId,name,kind,assetUrl,adCopy}
      : {action:'create',sourceId,creativeKey,channel,requestId,name,kind,assetUrl,adCopy});
  };
  const copy = async (value:string) => {
    try {await navigator.clipboard.writeText(value);setNotice('copied');} catch {setNotice('copyManual');}
  };
  const pct = new Intl.NumberFormat(localeFormat(locale),{style:'percent',maximumFractionDigits:1});
  return <section className="crm-materials" aria-label={t.title}>
    <header className="mat-heading"><h2>{t.title}</h2><button type="button" disabled={!active.length || busy} onClick={()=>start()}>{t.add}</button></header>
    <form onSubmit={submitFilters} className="mat-filters">
      <label>{t.search}<input type="search" maxLength={120} value={filter.q} onChange={e=>filterValue('q',e.target.value)}/></label>
      <label>{t.source}<select value={filter.sourceId} onChange={e=>filterValue('sourceId',e.target.value)}><option value="">{t.allSources}</option>
        {data?.sources.map(s=><option key={s.id} value={s.id}>{sourceLabel(s)}</option>)}</select></label>
      <label>{t.channel}<select value={filter.channel} onChange={e=>filterValue('channel',e.target.value)}><option value="">{t.allChannels}</option><option value="meta">Meta Ads</option><option value="google">Google Ads</option></select></label>
      <label>{t.state}<select value={filter.state} onChange={e=>filterValue('state',e.target.value)}>{(['active','archived','all'] as const).map(k=><option key={k} value={k}>{t[k]}</option>)}</select></label>
      <label>{t.from}<input type="date" required max={filter.to} value={filter.from} onChange={e=>filterValue('from',e.target.value)}/></label>
      <label>{t.to}<input type="date" required min={filter.from} value={filter.to} onChange={e=>filterValue('to',e.target.value)}/></label>
      <button type="submit">{t.filter}</button>
    </form>
    {error && <p role="alert">{t[error]} <button type="button" onClick={()=>{setError(null);setTick(v=>v+1)}}>{t.refresh}</button></p>}
    {notice && <p role="status">{t[notice]}</p>}
    {editor && <form className="mat-editor" onSubmit={submit}>
      <h3>{editor.record ? t.edit : t.add}</h3>
      <fieldset disabled={busy}>
        {!editor.record && !editor.name && !editor.adCopy && !editor.assetUrl && <label className="mat-wide">{t.preset}
          <select value="" onChange={event=>{
            const preset=materialPresets.find(item=>item.name===event.target.value);
            if(preset)setEditor(previous=>previous && {...previous,name:preset.name,channel:preset.channel,kind:'copy',adCopy:preset.text});
          }}><option value="">{t.blank}</option>{materialPresets.map(p=><option key={p.name} value={p.name}>{p.name} · {p.channel==='meta'?'Meta Ads':'Google Ads'}</option>)}</select>
        </label>}
        <label>{t.name}<input autoFocus value={editor.name} maxLength={160} required onChange={e=>patch('name',e.target.value)}/></label>
        <label>{t.source}<select required disabled={!!editor.record} value={editor.sourceId} onChange={e=>patch('sourceId',e.target.value)}>{active.map(s=><option key={s.id} value={s.id}>{sourceLabel(s)}</option>)}</select></label>
        <label>{t.channel}<select disabled={!!editor.record} value={editor.channel} onChange={e=>patch('channel',e.target.value as Channel)}><option value="meta">Meta Ads</option><option value="google">Google Ads</option></select></label>
        <label>{t.creative}<input required readOnly={!!editor.record} dir="auto" value={editor.creativeKey} maxLength={255} onChange={e=>patch('creativeKey',e.target.value)}/><small>{t.idHelp}</small></label>
        <label>{t.kind}<select value={editor.kind} onChange={e=>patch('kind',e.target.value as Kind)}>{kinds.map(k=><option key={k} value={k}>{t[k]}</option>)}</select></label>
        <label>{t.asset}<input type="url" dir="ltr" required={editor.kind !== 'copy'} pattern="https://.+" maxLength={2048} value={editor.assetUrl} onChange={e=>patch('assetUrl',e.target.value)}/></label>
        <label className="mat-wide">{t.adCopy}<textarea dir="auto" required={editor.kind === 'copy'} maxLength={4000} value={editor.adCopy} onChange={e=>patch('adCopy',e.target.value)}/></label>
      </fieldset>
      <div className="mat-buttons"><button type="submit" disabled={busy}>{busy?t.working:t.save}</button><button type="button" disabled={busy} onClick={()=>setEditor(null)}>{t.cancel}</button></div>
    </form>}
    {loading && <p role="status">{t.loading}</p>}
    {data && !loading && <>
      {!active.length && <p>{t.noSource}</p>}
      <p className="mat-note">{t.note}</p>
      {!data.materials.length && <p>{t.nothing}</p>}
      <div className="mat-cards">{data.materials.map(m=>{
        const source = data.sources.find(s=>s.id===m.sourceId), open = selected===m.id;
        return <article key={m.id}>
          <div className="mat-heading"><div><small>{m.channel==='meta'?'Meta Ads':'Google Ads'} · {t[m.kind]}{m.archived ? ' · '+t.archived : ''}</small><h3 dir="auto">{m.name}</h3><span dir="auto">{source && sourceLabel(source)}</span></div>
          <button type="button" aria-expanded={open} aria-controls={'material-'+m.id} onClick={()=>{setSelected(open?null:m.id);setNotice(null);}}>{open?t.close:t.details}</button></div>
          <dl>{metrics.map(k=><div key={k}><dt>{t[k]}</dt><dd>{m[k].toLocaleString(localeFormat(locale))}</dd></div>)}<div><dt>{t.conversion}</dt><dd>{m.leads?pct.format(m.sales/m.leads):'—'}</dd></div></dl>
          {open && <div className="mat-details" id={'material-'+m.id}>
            <label>{t.creative}<input readOnly dir="auto" value={m.creativeKey} onFocus={e=>e.target.select()}/></label>
            {m.adCopy && <label>{t.adCopy}<textarea readOnly dir="auto" value={m.adCopy} onFocus={e=>e.target.select()}/></label>}
            <div className="mat-buttons">
              {m.assetUrl && <a href={m.assetUrl} target="_blank" rel="noopener noreferrer">{t.open}</a>}
              <button type="button" onClick={()=>void copy(m.creativeKey)}>{t.copyId}</button>
              {m.adCopy && <button type="button" onClick={()=>void copy(m.adCopy)}>{t.copyText}</button>}
              {!m.archived && !!source?.active && <button type="button" disabled={busy} onClick={()=>start(m)}>{t.edit}</button>}
              {(!m.archived || !!source?.active) && <button type="button" disabled={busy} onClick={()=>void mutate({action:m.archived?'restore':'archive',id:m.id,revision:m.revision,requestId:crypto.randomUUID()})}>{m.archived?t.restore:t.archive}</button>}
            </div>
          </div>}
        </article>;
      })}</div>
      {data.total>data.pageSize && <nav className="mat-buttons" aria-label={t.list}><button type="button" disabled={data.page===1} onClick={()=>displayPage(data.page-1)}>{t.previous}</button>
        <span>{t.page} {data.page} / {Math.ceil(data.total/data.pageSize)}</span><button type="button" disabled={data.page*data.pageSize>=data.total} onClick={()=>displayPage(data.page+1)}>{t.next}</button></nav>}
    </>}
  </section>;
}
