import {useWorkspaceStamp} from '../chat/clock'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {CheckCircle2,History,Inbox,Network,PackagePlus,Plug,Plus,RefreshCw,Shield,SlidersHorizontal} from 'lucide-react'
import {inactive,type Dashboard,type AgentAudience} from '../../../lib/agents/catalog'
import {words,type Language} from '../../../lib/journey'
import {api,jsonBody} from '../../api'
import {Btn,Icon,Context,Failure,Wait,route,type Action,type Editor,type Receipt,type Screen} from './shared'
import {phrases,reason} from './labels'
import {Dispatch} from './Dispatch'
import {Bundle} from './Bundle'
import {Inline,type Line} from './Inline'
import {Diagram} from './Diagram'
import {Setup,Providers} from './Setup'
import {Inspect,Activity,Assignments} from './Reports'
import '../enterprise/enterprise.css'
import './hub.css'

type Props={locale:Language;clients?:()=>void;line?:Line;audience?:AgentAudience;open?:(href:string)=>void}
export default function AgentHub({locale,open:travel,audience,line,clients}:Props){
  const date=useWorkspaceStamp(locale)
  const t=useMemo(()=>words(locale),[locale]),l=useMemo(()=>phrases(t),[t])
  const [data,set]=useState<Dashboard>(),[tab,page]=useState<Screen>('map')
  const [active,pick]=useState('core'),[editor,show]=useState<Editor>()
  const [busy,lock]=useState(false),[error,fail]=useState(''),[notice,say]=useState('')
  const [network,status]=useState('')
  const intended=useRef(audience)
  const working=useRef(false),serial=useRef(0),hope=useRef<{hash:string;id:string}|null>(null)
  const open=(e?:Editor)=>{fail('');show(e)}
  const go=(s:Screen)=>{open();page(s)}
  const select=(k:string)=>{pick(k);go('map')}
  const marker=line?.id
  const reload=useCallback(async()=>{
    const n=++serial.current
    try{
      const payload=await api<Dashboard>(route+'?view=home'+(marker?'&line='+marker:''),{cache:'no-store'})
      if(n===serial.current){
        set(payload);status('')
        const target=intended.current
        intended.current=undefined
        if(payload.owner&&target)show({form:'bundle',...target})
      }
    }catch(err){
      if(n!==serial.current)return
      if([401,403,404].includes((err as {status:number})?.status)){set(undefined);show(undefined)}
      status(reason(t,err))
    }
  },[t,marker])
  const editing=editor&&['dispatch','bundle','agent','provider','switch','remove'].includes(editor.form)
  const watchIds=!editing&&data?.edit?data.agents.flatMap(n=>n.watch?[n.watch.id]:[]).sort().join('/'):''
  const [sampleError,problem]=useState('')
  useEffect(()=>{
    problem('')
    if(!watchIds)return
    let cancelled=false,posting=false,last=0
    const sample=async()=>{
      if(cancelled||document.hidden||working.current||posting||Date.now()-last<5000)return
      posting=true;last=Date.now()
      try{
        const result=await api<{sampled:number}>(route,{method:'POST',...jsonBody({action:'sample'}),cache:'no-store'})
        if(!cancelled){
          problem('')
          if(result.sampled&&!working.current)await reload()
        }
      }catch(e){if(!cancelled)problem(reason(t,e))}finally{posting=false}
    }
    void sample()
    const timer=setInterval(sample,61000)
    document.addEventListener('visibilitychange',sample)
    return ()=>{cancelled=true;clearInterval(timer);document.removeEventListener('visibilitychange',sample)}
  },[watchIds,reload,t])
  const cursor=!editing&&!busy&&data?.cursor
  useEffect(()=>{
    if(!cursor)return
    let timer:number|undefined,request:AbortController|undefined
    const subscribe=async()=>{
      if(document.hidden||request)return
      const client=new AbortController()
      request=client
      const timeout=window.setTimeout(()=>client.abort(),15500)
      let retry=120
      try{
        const result=await api<{changed:boolean}>(route+'?view=updates&cursor='+cursor,{signal:client.signal})
        if(result.changed&&request===client&&!working.current){
          await reload()
          // A new cursor replaces this effect. Back off if refreshing failed.
          retry=2500
        }
      }catch(err){
        retry=5000
        if(request===client&&[401,403,404].includes((err as {status:number})?.status))await reload()
      }finally{
        clearTimeout(timeout)
        if(request===client){request=undefined;timer=window.setTimeout(subscribe,retry)}
      }
    }
    const stop=()=>{clearTimeout(timer);request?.abort();request=undefined}
    const visible=()=>{stop();if(!document.hidden)void subscribe()}
    document.addEventListener('visibilitychange',visible)
    window.addEventListener('online',visible)
    void subscribe()
    return ()=>{stop();document.removeEventListener('visibilitychange',visible);window.removeEventListener('online',visible)}
  },[cursor,reload])
  const live=data?.jobs.some(row=>!inactive(row.state))||data?.requests.some(r=>r.state==='running')
  useEffect(()=>{
    if(editing)return
    let gone=false,timer:number|undefined
    const refresh=async()=>{
      if(!document.hidden&&!working.current)await reload()
      if(!gone)timer=window.setTimeout(refresh,live?1400:9000)
    }
    const focus=()=>{if(!document.hidden&&!working.current)void reload()}
    void refresh()
    document.addEventListener('visibilitychange',focus)
    return ()=>{++serial.current;gone=true;window.clearTimeout(timer);document.removeEventListener('visibilitychange',focus)}
  },[reload,editing,live])
  useEffect(()=>{
    if(!notice)return
    const timer=setTimeout(()=>say(''),2800)
    return ()=>clearTimeout(timer)
  },[notice])
  async function change(input:Action,done?:(r:Receipt)=>void){
    if(working.current)return
    working.current=true;lock(true);fail('')
    try{
      // Retries reuse their request ID. Never retain the key, prompt or
      // provider response in a browser store or URL.
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input))))).join('.')
      if(hope.current?.hash!==hash)hope.current={hash,id:crypto.randomUUID()}
      const result=await api<Receipt>(route,{method:'POST',...jsonBody({...input,requestId:hope.current.id}),cache:'no-store'})
      hope.current=null
      await reload()
      if(done)done(result)
      else{open();say(l.updated)}
    }catch(e){
      if((e as {status:number})?.status===409&&!editing)await reload()
      fail(reason(t,e))
    }finally{working.current=false;lock(false)}
  }
  const content=()=>{
    if(!data)return network?<div className="ep-notice" role="alert">{network}<Btn onClick={reload}>{l.refresh}</Btn></div>:<Wait/>
    const profiles=new Map(data.providers.map(p=>[p.id,p])),nodes=new Map(data.agents.map(n=>[n.id,n]))
    const node=nodes.get(active)??nodes.get('core')!
    const ctx={t,l,data,locale,busy,error:error||sampleError,open,go,select,close:()=>open(),change,notify:say,profiles,nodes,
      person:(k:string)=>k===data.key?t('Ви','Вы','You','אתם'):data.people.find(p=>p.id===k)?.name??'—',
      stamp:(s:string)=>date(new Date(s))}
    if(line)return <Context.Provider value={ctx}>
      {network&&<div className="ep-notice" role="alert">{network}</div>}
      <Inline line={line} show={editor?.form==='run'?editor.id:''} current={node}/>
    </Context.Provider>
    const tabs=[
      ['map',Network,l.map],['requests',Inbox,l.requests],['activity',History,l.activity],['services',SlidersHorizontal,l.services]
    ] as const
    const attention=data.requests.filter(r=>r.mine&&(r.state==='review'||r.state==='waiting')).length
    return <Context.Provider value={ctx}>
      <div className="ep-between ah-head">
        <nav className="ep-tabs" aria-label={l.names.agents}>{tabs.map(([id,Glyph,label])=>id==='services'&&!data.owner?null:
          <button type="button" onClick={()=>go(id)} aria-pressed={tab===id} key={id} data-agent-tab={id}>
            <Glyph size={15}/>{label}{id==='requests'&&attention>0&&<bdi>{attention}</bdi>}</button>)}</nav>
        <div className="ep-row">
          {!data.edit&&<span className="ep-tag">{l.readOnly}</span>}
          <Icon title={l.refresh} quiet onClick={reload}><RefreshCw size={16}/></Icon>
          {clients&&(tab==='map'||tab==='services')&&<Btn quiet disabled={busy} onClick={clients} data-agent-clients
            title={t('Підключити локальних агентів','Подключить локальных агентов','Connect local agents','חיבור סוכנים מקומיים')}>
            <Plug size={15}/>MCP</Btn>}
          {data.owner&&travel&&<Icon quiet title={l.access} onClick={()=>travel('/crm?view=accessMap')}><Shield size={16}/></Icon>}
          {data.owner&&tab==='map'&&<Btn quiet data-agent-action="bundle" onClick={()=>open({form:'bundle'})}>
            <PackagePlus size={16}/>{t('Комплекти','Наборы','Agent sets','ערכות')}</Btn>}
          {data.owner&&tab==='requests'&&<Btn primary data-agent-action="dispatch" onClick={()=>open({form:'dispatch'})}>
            <Plus size={16}/>{t('Доручити команді','Поручить команде','Assign to team','הקצאה לצוות')}</Btn>}
          {data.owner&&tab!=='requests'&&(tab==='services'?
            <Btn primary data-agent-action="connect" onClick={()=>open({form:'provider'})}><Plus size={16}/>{l.newProvider}</Btn>:
            <Btn primary data-agent-action="add" onClick={()=>open({form:'agent'})}><Plus size={16}/>{l.newAgent}</Btn>)}
        </div>
      </div>
      {network&&<div className="ep-notice" role="alert">{network}</div>}
      {!editor&&<Failure/>}
      {tab==='map'?<Diagram selected={node}/>:tab==='services'?<Providers/>:tab==='activity'?<Activity/>:<Assignments/>}
      {editor&&(editor.form==='dispatch'?<Dispatch/>:editor.form==='bundle'?<Bundle startPersonal={editor.startPersonal} recipient={editor.recipient} group={editor.group} position={editor.position}/>:['agent','provider','switch','remove','forget'].includes(editor.form)?
        <Setup editor={editor}/>:<Inspect key={editor.form+('id' in editor?editor.id:'')} editor={editor}/>)}
      {notice&&!editor&&<div role="status" className="ep-toast"><CheckCircle2 size={16}/>{notice}</div>}
    </Context.Provider>
  }
  return <section className="ep ah" data-bos="agents" dir={locale==='he'?'rtl':'ltr'}>{content()}</section>
}
