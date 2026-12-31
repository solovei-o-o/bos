'use client'
import {useDraftField} from '../useDraftField'
import {draftsAllowNavigation} from '../draft-guard'
import {lazy,Suspense,useCallback,useContext,useEffect,useRef,useState} from 'react'
import {ClipboardCheck,ArrowDown,ArrowUp,ArrowUpRight,Check,CheckCircle2,ChevronDown,ChevronRight,Circle,Clock,FilePen,Link2Off,ListChecks,
  LayoutDashboard,LoaderCircle,Pause,Play,Plus,Route,Send,ShieldCheck,Sparkles,Sun,Target,Trash2,X} from 'lucide-react'
import {AgentBar} from './agent-bar'
import {EngineButton,EnginePanel,EngineState,TurnTools,useConnected} from './connected'
import {providerName} from '../../lib/connected-agents'
import {Operations,Recent,label,useLatest,type PickUp} from './operations/desk'
import {Intake} from './intake'
import {requestedPilot} from '../../lib/pilot-work'
import {officeRead,localEditor} from '../../lib/private-route'
import {workRequest} from '../../lib/work-navigation'
import {localCommand,waitingRequest} from '../../lib/frontier'
import {navigationRequest} from '../../lib/orbit'
import {assistantChat,assistantPath,intakePrompt,priorities,topicFor} from '../../lib/assistant'
import {ChatHistory,ReceiptBody} from './chat-receipt'
import {dotCopy} from '../dot/copy'
import {dotPageContext,sendDotRequest} from '../dot/request'
import {useDotAssignments} from '../dot/assignments-state'
import type {historyState} from '../../server/team/context-history'
import type {AnswerAvailability} from '../../server/aios-availability'
import {OwnerDecisionPanel} from '../corporate/owner-decision'
import {ownerRequestText} from '../../lib/owner-request'
import {messageRequest} from '../../lib/message-request'
import {commandName,prepare,type Handoff} from '../../lib/prepared'
import {useMessenger,useThreadDraft} from './messenger-state'
import {dayOffset} from '../../lib/team'
import {words,type Job,type Proposal} from '../../lib/journey'
import type {Daily} from '../../lib/daily'
import {useGuide} from './guide-context'
import {Panel} from './guide'
import {showMe} from './orbit-actions'
import {ui} from '../i18n/interface'
import {t} from './astra-text'
import {panes,Portrait,type PilotUI} from './journey'
import {WorkspacePages} from './panel'
import {PrivateDraft} from './private-draft'
import {Countdown,taskPath,useAstra} from './companion'
import {useFeedback} from './feedback'
import {clockText,dateText,Modal,openLink,send,uid,team,useAction,useDraftGuard,useLoad} from './tools'

const OwnerRequest=lazy(()=>import('./owner-request'))
const Assignments=lazy(()=>import('../dot/assignment-list').then(m=>({default:m.DotAssignmentList})))
const Exchanges=lazy(()=>import('../corporate/handoffs').then(m=>({default:m.ExchangeSummary})))
type Draft={plan:Proposal;revision:number}
function Review({ctx,initial,close}:{ctx:PilotUI;initial:Draft;close:(approved?:boolean)=>void}){
  const {s,busy,problem,run}=ctx
  const [draft,edit]=useState(initial.plan)
  const [automatic,delegate]=useState(false)
  const items=draft.items.map(v=>v.trim())
  const dirty=JSON.stringify(initial.plan)!==JSON.stringify(draft)
  const skills=s.skills.filter(card=>card.active)
  const locked=s.goal&&!s.goal.finished
  const valid=draft.title.trim()&&items.every(Boolean)&&new Set(items.map(i=>i.toLowerCase())).size===items.length
  const stale=initial.revision!==s.revision
  function move(at:number,delta:number){
    const order=[...draft.items]
    const [entry]=order.splice(at,1)
    order.splice(at+delta,0,entry)
    edit({...draft,items:order})
  }
  return <Modal title={t('editPlan')} onClose={close} busy={busy} draft={dirty}>
    <form className="ym-stack aj-review" onSubmit={e=>{
      e.preventDefault()
      if(valid&&!locked&&!stale)void run({action:'accept',...draft,title:draft.title.trim(),items,
        automatic:automatic&&skills.length>0},initial.revision).then(next=>{if(next)close(true)})
    }}>
      <p>{t('checkPlan')}</p>
      <label>{t('goal')}<input name="goal" required maxLength={150} dir="auto" value={draft.title}
        onChange={e=>edit({...draft,title:e.target.value})}/></label>
      <label>{t('deadline')}<input name="deadline" type="date" min={s.day} max={dayOffset(s.day,365)}
        required value={draft.deadline} onChange={e=>edit({...draft,deadline:e.target.value})}/></label>
      <div className="ym-between"><strong>{t('steps')}</strong><small>{items.length} / 6</small></div>
      {draft.items.map((item,i)=><div className="aj-edit-row" key={i}>
        <label><span>{i+1}</span><textarea name={'step-'+i} rows={2} dir="auto" maxLength={150} value={item} required
          aria-label={t('task')+' '+(i+1)} onChange={e=>edit({...draft,items:draft.items.map((v,k)=>i===k?e.target.value:v)})}/></label>
        <div className="ym-row">
          <button type="button" className="ym-icon" onClick={()=>move(i,-1)} disabled={i===0} aria-label={t('before')+' · '+(i+1)}><ArrowUp size={15}/></button>
          <button type="button" className="ym-icon" onClick={()=>move(i,1)} disabled={i===items.length-1} aria-label={t('after')+' · '+(i+1)}><ArrowDown size={15}/></button>
          <button type="button" className="ym-icon" onClick={()=>edit({...draft,items:draft.items.filter((_,k)=>i!==k)})}
            disabled={items.length===1} aria-label={t('remove')+' · '+(i+1)}><X size={16}/></button>
        </div>
      </div>)}
      {items.length<6&&<button type="button" className="ym-link" onClick={()=>edit({...draft,items:[...draft.items,'']})}><Plus size={15}/>{t('add')}</button>}
      <div className="aj-consent">
        <label><input type="checkbox" name="automatic" checked={automatic} disabled={!skills.length} onChange={e=>delegate(e.target.checked)}/>{t('automatic')}</label>
        <p>{t(skills.length?'automaticHint':'noPowers')}</p>
        {automatic&&skills.map(skill=><p key={skill.id}><b>{skill.title}</b> · {skill.details}</p>)}
      </div>
      <small>{t('draftNote')}</small>
      {!s.canPlan||locked||stale?<p className="ym-warning">{t(stale?'needsUpdate':locked?'goalBusy':'denied')}</p>:null}
      {problem&&<p role="alert" className="ym-warning">{ui(problem)}</p>}
      <button type="submit" className="ym-btn ym-primary" disabled={!s.canPlan||!!locked||!valid||busy||stale}>
        <Check size={16}/>{t('approvePlan')}</button>
    </form>
  </Modal>
}
function Goal({s,run,busy,visit}:PilotUI){
  const [leaving,ask]=useState(false)
  const action=useAction()
  const goal=s.goal
  if(!goal)return null
  const jobs=goal.ids.map(id=>s.tasks.find(job=>job.id===id)).filter(job=>job!==undefined)
  const next=jobs.find(job=>job.id===goal.next)
  const skills=s.skills.filter(p=>p.active)
  function finish(job:Job){
    void action.run(()=>send('/api/core/planning',{action:'update_task',requestId:uid(),id:job.id,revision:job.revision,status:'done',progress:job.progress}),t('done'),'done')
  }
  return <section className="ym-card ym-stack aj-goal">
    <div className="ym-between">
      <h2 className="ym-row"><Target size={18}/>{t('goal')}</h2>
      <small>{t(goal.finished?'finished':goal.missing||goal.blocked?'blocked':goal.paused?'paused':'active')}</small>
    </div>
    <h3 dir="auto">{goal.title}</h3>
    <div className="aj-gauge"><i style={{width:(100*goal.done/goal.ids.length)+'%'}}/></div>
    <div className="ym-between"><small>{goal.done} / {goal.ids.length}</small><small>{t('deadline')} · {dateText(goal.deadline,true)}</small></div>
    {goal.missing&&<p className="ym-warning">{t('missing')}</p>}
    <div className="aj-steps">
      {jobs.map(job=><div key={job.id} data-now={job.id===next?.id}>
        <button onClick={()=>openLink(taskPath(job))}>
          {job.status==='done'?<CheckCircle2 size={18}/>:<Circle size={18}/>}
          <span><bdi>{job.title}</bdi><small>{t(job.status)} · {dateText(job.day)}</small></span><ArrowUpRight size={16}/>
        </button>
        {job.id===next?.id&&<>
          <div className="ym-between">
            {s.pet.focus?.task===job.id?<Countdown/>:<span/>}
            <button className="ym-btn" disabled={busy||action.busy} onClick={()=>finish(job)}>
              <Check size={15}/>{t('finish')}</button>
          </div>
        </>}
      </div>)}
    </div>
    {action.feedback}
    {goal.booking&&<button className="ym-btn" data-aj-booking="" onClick={()=>openLink('/crm?view=calendar&day='+goal.booking!.day+'&meeting='+goal.booking!.id)}>
      <Clock size={16}/><bdi>{goal.booking.label}</bdi>
    </button>}
    {!goal.finished&&!goal.missing&&<button className="ym-link" onClick={()=>visit('tree')}><Route size={16}/>
      {skills.length?skills.map(p=>p.title).join(' · '):t('noPowers')}</button>}
    <div className="ym-between">
      {!goal.finished&&!goal.missing&&<button className="ym-btn" disabled={busy} onClick={()=>void run({action:goal.paused?'resume':'pause'})}>
        {goal.paused?<Play size={15}/>:<Pause size={15}/>}{t(goal.paused?'resume':'pause')}</button>}
      <button className="ym-icon" aria-label={t('release')} title={t('release')} disabled={busy} onClick={()=>ask(true)}><Link2Off size={16}/></button>
    </div>
    {leaving&&<Modal title={t('release')} onClose={()=>ask(false)} busy={busy}>
      <div className="ym-stack"><p>{t('kept')}</p>
        <button className="ym-btn" disabled={busy} onClick={()=>void run({action:'release'}).then(next=>{if(next)ask(false)})}>{t('release')}</button>
      </div></Modal>}
  </section>
}

type Intent='talk'|'plan'|'revise'|'today'|'skills'
function aliasOf(text:string,name:string){
  const alias=text.trim().replace(/^(?:мене звати|меня зовут|my name is|קוראים לי)\s+/iu,'')
  if(!alias||alias.length>32||topicFor(alias)||navigationRequest(alias,name))return
  if(/^(?:привіт|привет|спасибі|дякую|hi|hello|hey|yes|no|старт|план|далі|поїхали|задачі|робота|автопілот|автопилот|autopilot|завдання|цілі|новини|оновлення|гараж|garage|adu|ліди|лиды|заявки|лід|звіт|пошта|показники|апдейт|допомога|допоможи|календар|воронки|студія|команда|чат|контроль|продажі|бюджет|задачи|почта|помощь|календарь|продажи|отчёт|tasks|leads|chats?|team|sales|calendar|emails?|דואר|פניות|משימות|צוות|help|briefing|אשמח|שלום|תודה|עזרה|продовжити)$/iu.test(alias))return
  if(/^[\p{L}][\p{L}\p{M}ʼ'’.-]{1,30}$/u.test(alias))return alias
  if(/^(?:\p{Lu}\p{Ll}{1,18} ){1,2}\p{Lu}\p{Ll}{1,18}$/u.test(alias))return alias
}
type AutoLink={id:string;href:string;create:boolean;studio:boolean;direct?:boolean}
export function Dialogue(ctx:PilotUI&{visible:boolean;home?:boolean;pilotOnly?:boolean;customize?:()=>void}){
  const {s,run,visit,visible,home}=ctx
  const [showHistory,archive]=useState(false),[jobs,assignments]=useState(false),[help,expand]=useState(false)
  const work=useDotAssignments()
  const queue=useAction()
  const [pickUp,begin]=useState<PickUp>()
  const latest=useLatest(visible).data?.rows[0]
  const w=words(s.language)
  const [external,delegate]=useState(false)
  const [instruction,preview]=useState<{text:string;fromDraft?:boolean}|undefined>(
    ()=>s.role==='owner'&&!home&&new URLSearchParams(location.search).get('focus')==='delegate'?{text:''}:undefined)
  const closeRequest=()=>{
    preview(undefined)
    if(new URLSearchParams(location.search).get('focus')==='delegate')clearFocus()
  }
  const agent=useConnected(s,visible,home)
  const busy=ctx.busy||queue.busy||agent.action.busy
  const saved=useThreadDraft('assistant')
  const {text:entry,set}=saved
  const {guide,submit,busy:guiding}=useGuide()
  const brief=useThreadDraft('studio-brief')
  const {prepare:submitForm,compose}=useMessenger()
  const [formDraft,rememberForm]=useState<{form:Handoff;href:string;revision:number}>()
  const [launch,go]=useState<AutoLink>()
  const [reveal,live]=useState(false)
  const greeting=!!home&&guide&&!guide.setup&&!guide.revision&&!s.messages.length
  const draft=useContext(PrivateDraft)
  const {linked}=useAstra()
  const [meeting,introduce]=useState(!!ctx.pilotOnly)
  const localHistory=useLoad<Awaited<ReturnType<typeof historyState>>>(help?assistantPath+'?operation=context':null).data
  const available=useLoad<AnswerAvailability>(linked&&(help||external)?assistantPath+'?operation=availability':null,60000)
  const availableExchanges=useContext(WorkspacePages).some(p=>p.id==='core-handoffs')&&linked
  const [showExchanges,exchanges]=useState(()=>new URLSearchParams(location.search).get('focus')==='handoffs')
  const [balance,hideBalance]=useState(()=>s.role==='owner'&&new URLSearchParams(location.search).get('focus')==='balance')
  const exchange=showExchanges&&availableExchanges
  function clearFocus(){
    discuss(false);exchanges(false)
    const url=new URL(location.href)
    url.searchParams.delete('focus')
    history.replaceState(history.state,'',url)
    window.dispatchEvent(new Event('ym:section'))
  }
  const [day,discuss]=useState(()=>new URLSearchParams(location.search).get('focus')==='review')
  const today=useLoad<Daily>(day?team+'day?lang='+s.language:null)
  const note=today.data?.review.note??today.data?.recommendation
  const [pending,wait]=useState('')
  const [share,allow]=useState(false)
  const intent=(saved.intent??'talk') as Intent
  const choose=(value:Intent)=>saved.choose(value==='talk'?undefined:value)
  const [forget,ask]=useState(false)
  const [editor,review]=useState<Draft>()
  const {notify}=useFeedback()
  const scroll=useRef<HTMLDivElement>(null)
  const input=useDraftField<HTMLTextAreaElement>(entry,intent)
  const mode=intent==='revise'&&!s.draft?'talk':intent
  const chatBar=!greeting&&!external&&mode==='talk'
  const [barPanel,panel]=useState<'quick'|'privacy'>()
  const route=chatBar&&agent.active?agent.active+':'+agent.q.data?.device:undefined
  const destinationChanged=chatBar&&!!entry&&saved.via!==route
  const receiver=agent.active?providerName[agent.active]:'bOS'
  const engineName=agent.brain?.model.replace(/^gpt-([0-9.]+)-astra$/i,'GPT-$1 Astra')??receiver
  const switchPanel=(v:typeof barPanel)=>panel(barPanel===v?undefined:v)
  const last=s.messages.at(-1)
  const suggestion=s.instruction
  const report=suggestion?.kind==='department'?suggestion.report:undefined
  const alias=greeting&&mode==='talk'&&!external?aliasOf(entry,s.pet.pilot.name):undefined
  const log=agent.log
  useEffect(()=>{
    if(!reveal||pending)return
    const handle=requestAnimationFrame(()=>{
      live(false)
      const panel=document.querySelector<HTMLElement>('[data-home-result]')
      if(!panel||document.querySelector('dialog[open]'))return
      if(report)showMe('overview',{local:true,result:report.business==='garage'?'leads':'adu'})
    })
    return ()=>cancelAnimationFrame(handle)
  },[reveal,pending,report])
  const openPrepared=useCallback((href:string)=>{
    if(openLink(href)&&formDraft?.href===href&&formDraft.revision===s.revision)submitForm(formDraft.form)
  },[formDraft,s.revision,submitForm])
  useEffect(()=>{
    if(!launch||pending)return
    const handle=requestAnimationFrame(()=>{
      go(undefined)
      // Keep an unfinished editor and its values in place. The same
      // direction remains available in the conversation for later.
      if(document.querySelector('dialog[open]:not(.ym-messenger-window),[aria-modal=true]')||
        !draftsAllowNavigation())return
      if(launch.create||launch.studio||launch.direct)openPrepared(launch.href)
      else showMe('tools',{section:launch.id,fromChat:true})
    })
    return ()=>cancelAnimationFrame(handle)
  },[launch,pending,openPrepared])
  function confirmSuggestion(){
    if(!suggestion||busy)return
    if(suggestion.kind==='department')return openPrepared(suggestion.href)
    if(suggestion.kind==='locate')return showMe(suggestion.spot,{fromChat:true,tool:'tool'in suggestion?suggestion.tool:undefined})
    if(suggestion.kind==='tree')return visit('tree')
    if(['finance','plan','calendar','chat'].includes(suggestion.kind))return openLink('/crm?view='+suggestion.kind)
    if(suggestion.kind==='open'){
      const item=s.tasks.find(j=>j.id===suggestion.job)
      if(item)openLink(taskPath(item))
      return
    }
    if(suggestion.kind==='apply')void run({action:'apply'},s.revision)
  }
  useDraftGuard(!!pending)
  useEffect(()=>{
    if(visible&&scroll.current)scroll.current.scrollTop=last?.time||agent.changed||pending||note||draft?.text||exchange?scroll.current.scrollHeight:0
  },[last?.time,pending,visible,note,draft?.text,exchange,agent.changed])
  useEffect(()=>{
    const list=scroll.current
    if(!list||!visible)return
    // Keep the newest reply above a rising keyboard. Do not pull a reader
    // back to the bottom while they are reviewing older messages.
    let height=list.clientHeight
    const onResize=new ResizeObserver(()=>{
      const nearEnd=list.scrollHeight-list.scrollTop-height<=24
      const next=list.clientHeight
      if(next!==height&&nearEnd&&next>0)list.scrollTop=list.scrollHeight
      height=next
    })
    onResize.observe(list)
    return ()=>onResize.disconnect()
  },[visible])
  function change(value:Intent){
    choose(mode===value?'talk':value)
    input.current?.focus()
  }
  async function sendText(text:string,request:Intent,quick=false){
    if(!text.trim()||text.trim().length>900||busy||!quick&&(destinationChanged||input.current?.value!==text))return
    panel(undefined)
    if(!quick&&request==='talk'&&(!external||text.trim().startsWith('/'))&&waitingRequest(text)){
      if(localCommand('/waiting'))saved.sent()
      else notify(t('denied'))
      return
    }
    if(!quick&&request==='talk'&&!external&&(text.trim().toLowerCase()==='/studio'||localEditor(text)==='studio')){
      // The private brief goes straight to the in-memory editor, even when
      // a model is paired. Only a deliberate save sends the resulting form.
      const command=text.trim().toLowerCase()==='/studio'
      if(!command&&brief.text&&brief.text!==text.trim()){
        notify(w('У студії є незавершений бриф. Спершу збережи його.','В студии есть незаконченный бриф. Сначала сохрани его.',
          'Save the brief already open in Studio first.','כבר קיים תדריך באולפן. יש לשמור אותו תחילה.'))
        return
      }
      if(!localCommand('/studio')){notify(t('denied'));return}
      if(!command&&!brief.text)brief.set(text.trim())
      saved.sent();return
    }
    if(!quick&&request==='talk'&&(!external||text.trim().startsWith('/'))&&localCommand(text)){saved.sent();return}
    // A colleague's message stays out of the assistant history, model,
    // external provider and daily notebook. The user still presses Send.
    const note=!quick&&request==='talk'&&messageRequest(text)
    if(note){compose({note,accepted:saved.sent});allow(false);delegate(false);return}
    if(!quick&&!external&&request==='talk'){
      const match=text.trim().match(/^(?:\/(?:work|go)|доручаю асистенту|доручення|поручение|delegate|האצלה)(?:\s*[:—-]|\s)\s*([\s\S]+)$/iu)
      if(match){begin({text:match[1].trim()});return}
    }
    if(!quick&&!external&&request==='talk'&&agent.active&&!agent.automatic){
      if(await agent.sendNow(text.trim(),saved.requestId,agent.persistent))saved.sent()
      return
    }
    if(s.role==='owner'&&!quick&&!external&&request==='talk'){
      const instruction=ownerRequestText(text)
      if(instruction!==undefined){preview({text:instruction,fromDraft:true});return}
    }
    const command=guide&&!external&&request==='talk'&&requestedPilot(text)
    if(command&&guide){
      if(command==='pause'&&guide.state.mode==='on')await submit(guide,'pause')
      else introduce(true)
      if(!quick)saved.sent()
      return
    }
    if(!quick&&alias&&guide){
      if(await submit(guide,'hello',{alias})){saved.sent();introduce(true)}
      return
    }
    // Typed work commands and onboarding stay on Astra's permissioned route.
    // Only free conversation is handed off to the paired Work thread.
    if(!quick&&!external&&request==='talk'&&agent.automatic&&!greeting&&
      !officeRead(text)&&!localEditor(text)&&!workRequest(text)&&!navigationRequest(text,s.pet.pilot.name)&&!prepare(text)){
      if(await agent.sendNow(text.trim(),saved.requestId,agent.persistent))saved.sent()
      return
    }
    wait(text.trim())
    try{
      if(!quick&&external){
        if(!linked||!saved.requestId||available.data?.state!=='online')return
        const ok=await queue.run(()=>sendDotRequest(saved.requestId!,text.trim(),dotPageContext(),s.language,undefined,true),'','sent')
        if(ok){saved.sent();delegate(false);if(day||exchange)clearFocus()}
        return
      }
      const form=request==='talk'?prepare(text):undefined
      const prompt=form?commandName(form.id,s.language):text.trim()
      const next=await run({action:'talk',text:prompt,intent:request,share:!form&&!quick&&s.engine==='openai'&&share},s.revision,quick?undefined:saved.requestId)
      if(next){
        const answer=next.instruction
        if(answer?.kind==='department'){
          if(home&&answer.report)live(true)
          if(answer.launch){
            if(answer.launch.studio&&!brief.text)brief.set(text.trim())
            rememberForm(answer.launch.create&&form?{form,href:answer.href,revision:next.revision}:undefined)
            go({...answer.launch,href:answer.href})
          }
        }
        if(!quick)saved.sent()
        if(day||exchange)clearFocus()
      }
    }finally{wait('');allow(false)}
  }
  const prompts=[...s.board.available.some(k=>k==='leads'||k==='adu')?[intakePrompt(s.language)]:[],...priorities(s.position,s.language)]
  const state=s.engine==='local'?t('localAI'):s.engine==='openai'&&share?'OpenAI':t('guided')
  return <div className="aj-dialogue" data-home={!!home}>
    <section className="ym-card aj-thread" aria-label={t('talkTo')}>
      {home&&<button type="button" className="ym-agent-return" aria-label={t('dismiss')} onClick={()=>input.current?.blur()}>
        <Portrait s={s}/><bdi>{s.pet.pilot.name}</bdi><ChevronDown size={20}/>
      </button>}
      {!home&&<div className="ym-between aj-thread-header">
        <h2 className="ym-row"><button type="button" className="or-seat" aria-label={t('appearance')} onClick={()=>openLink('/crm?view=profile')}><Portrait s={s}/></button><bdi>{s.pet.pilot.name}</bdi> <small className="or-privacy"><ShieldCheck size={13}/>{t('orPrivate')}</small></h2>
        <div className="ym-row">
          <small>{state}</small>
          <button type="button" className="ym-icon" aria-label={t('assistantMore')} title={t('assistantMore')} onClick={()=>expand(true)}><Route size={17}/></button>
          {(s.messages.length>0||s.draft)&&<button className="ym-icon" disabled={busy} title={t('clear')} aria-label={t('clear')} onClick={()=>ask(true)}><Trash2 size={15}/></button>}
        </div>
      </div>}
      <div className="aj-scroll" ref={scroll} tabIndex={0} role="log" aria-label={t('talk')} aria-live="polite">
        {!home&&s.older&&<button className="ym-link" onClick={()=>archive(true)}>{t('assistantLedger')}</button>}
        {home&&s.messages.length>6&&<button className="ym-link" onClick={()=>openLink(assistantChat)}>{t('homeAll')}</button>}
        {greeting&&!pending&&<div className="or-first" role="status">
          <div className="or-hello"><strong>{t('gdHi')} <bdi>{s.pet.pilot.name}</bdi>!</strong> <span>{t('homeIntro')}</span>
            <b>{t('gdAlias')}</b></div>
          <div className="ag-controls">
            <button type="button" className="ym-btn" onClick={()=>introduce(true)} disabled={guiding}>{t('gdMeet')}</button>
            <button type="button" className="ym-link" disabled={guiding} onClick={()=>void submit(guide!,'hello',{alias:''})}>{t('orLater')}</button>
          </div>
        </div>}
        {!greeting&&!s.messages.length&&!pending&&!day&&!exchange&&(home?<div className="ym-home-greeting">{t('homeKnown')}</div>:<div className="aj-hello">
          <Portrait s={s}/>
          <strong>{guide?.preferences.alias?<><bdi>{guide.preferences.alias}</bdi>! </>:<>{t('gdHi')} <bdi>{s.pet.pilot.name}</bdi>. </>}{t('orHome')}</strong>
          {guide&&!guide.setup&&<button type="button" className="ym-link" onClick={()=>introduce(true)}>{t(guide.revision?'orResume':'gdMeet')}<ChevronRight size={15}/></button>}
          <small><ShieldCheck size={14}/>{t('assistantAccessNote')}</small>
        </div>)}
        {!home&&agent.earlier&&<button type="button" className="ym-link" onClick={()=>void agent.more()}>{words(s.language)('Попередні запити','Предыдущие запросы','Earlier requests','בקשות קודמות')}</button>}
        {log.map((m,i)=><div className="aj-bubble" data-by={m.who} data-engine={m.turn?.engine} key={m.turn?m.turn.id+m.who:m.time+i}>
          <small><bdi>{m.who==='me'?s.name:s.pet.pilot.name}</bdi><time dateTime={m.time}>{clockText(m.time)}</time>
            {m.turn&&<span>{providerName[m.turn.engine]}</span>}{m.engine&&<span>· {m.engine==='openai'?'OpenAI':t(m.engine==='local'?'localAI':'guided')}</span>}</small>
          {!(m.record?.source==='aios'&&s.role==='owner'&&(m.record.balanceDraft||m.record.balanceDecision))&&
            <p dir="auto">{m.text.replace(/\n\nCRM task ID: dot-followup-[0-9a-f]{32}$/,'')}</p>}
          {m.turn&&m.who==='me'&&!!m.turn.context&&<details><summary>{words(s.language)('Доданий контекст','Приложенный контекст','Shared context','הקשר שצורף')}</summary><p dir="auto">{m.turn.context}</p></details>}
          {m.turn&&m.who==='pilot'&&<>
            <TurnTools turn={m.turn} c={agent}/>
            {m.turn.state==='done'&&m.turn.answer&&<button type="button" className="ym-link" data-check-turn onClick={()=>{
              begin({turn:m.turn!.id,text:w('Перевірити відповідь','Проверить ответ','Review response','בדיקת התשובה')})
            }}><ShieldCheck size={14}/>{w('Перевірити відповідь','Проверить ответ','Review answer','בדיקת התשובה')}</button>}
          </>}
          {m.record&&<ReceiptBody message={m.record} latest={i===log.length-1} owner={s.role==='owner'}/>}
        </div>)}
        {s.role==='owner'&&new URLSearchParams(location.search).has('decision')&&<OwnerDecisionPanel/>}
        {day&&note&&!pending&&<div className="aj-advice" data-day-discussion="">
          <b>{t('dayPlan')} · {dateText(s.day)}</b>
          <p>{note.summary}</p><p>{note.plan}</p><p>{note.tip}</p>
          <button type="button" className="ym-btn" onClick={()=>showMe('next',{fromChat:true})}>{t('orNext')}</button>
        </div>}
        {exchange&&!pending&&<Suspense fallback={<LoaderCircle size={18}/>}><Exchanges close={clearFocus}/></Suspense>}
        {report&&!pending&&!day&&!exchange&&(home?<p className="ym-intake-note">{suggestion!.lines[1]}<br/>{suggestion!.lines[2]}</p>:
          <Intake ctx={ctx} r={report} hypothesis={suggestion?.lines.at(-1)}/>)}
        {suggestion&&!report&&!pending&&!day&&!exchange&&<div className="aj-advice" data-next={suggestion.kind}>
          {suggestion.lines.map((value,i)=><p key={i} dir="auto">{value}</p>)}
          <button className="ym-btn ym-primary" disabled={busy} onClick={confirmSuggestion}>
            {suggestion.kind==='apply'?<Check size={16}/>:<ArrowUpRight size={16}/>}{suggestion.label}
          </button>
        </div>}
        {report&&!pending&&!day&&!exchange&&<button type="button" data-follow-work className="ym-link" onClick={()=>
          begin({text:intakePrompt(s.language),source:'intake',business:report.business})}><Sparkles size={15}/>
          {w('Обрати наступну дію','Выбрать следующий шаг','Choose the next step','בחירה בצעד הבא')}
        </button>}
        {!pending&&!greeting&&latest&&latest.phase!=='rated'&&!day&&!exchange&&<Recent row={latest} open={begin}/>}
        {draft?.text&&<div className="aj-advice or-draft">
          <div className="ym-between"><b>{t('orAttach')}</b>
            <button type="button" className="ym-icon" onClick={draft.clear} aria-label={t('dismiss')}><X size={15}/></button>
          </div>
          <p dir="auto">{draft.text}</p>
          <button className="ym-btn" type="button" disabled={busy||!!entry.trim()} onClick={()=>{
            set(draft.text!);choose('talk');allow(false);draft.clear();input.current?.focus()
          }}>{t('orImport')}</button>
        </div>}
        {pending&&<>
          <div className="aj-bubble" data-by="me"><p dir="auto">{pending}</p></div>
          <p className="aj-typing"><LoaderCircle size={16}/>{t('thinking')}</p>
        </>}
      </div>
      <div className="aj-compose">
        {s.draft&&<button className="aj-mobile-draft" disabled={busy} onClick={()=>review({plan:s.draft!,revision:s.revision})}>
          <FilePen size={16}/><span>{t('editPlan')} · {s.draft.items.length}</span><ChevronRight size={16}/></button>}
        {!s.draft&&s.goal&&!s.goal.finished&&<button className="aj-mobile-draft" onClick={()=>expand(true)}>
          <Target size={17}/>{t('goal')} · {s.goal.done}/{s.goal.ids.length}<ChevronRight size={16}/></button>}
        {balance&&<div className="ym-between ym-wrap aj-advice" data-ad-balance>
          <span>{words(s.language)('Вкажи напрямок, суму, валюту, баєра й підставу. Спочатку перевіримо чернетку.',
            'Укажи направление, сумму, валюту, баера и основание. Сначала проверим черновик.',
            'Include the change, amount, currency, buyer, and reference. Review the draft first.',
            'נא לציין את סוג השינוי, הסכום, המטבע, הקניין והאסמכתה. קודם בודקים את הטיוטה.')}</span>
          <button type="button" className="ym-link" disabled={!!entry||busy} onClick={()=>{
            set('Credit [USD] to Meta Ads balance; buyer: [name]; ref: [ID]');hideBalance(false);input.current?.focus()
          }}>{ui('Шаблон')}</button>
          <button type="button" className="ym-icon" onClick={()=>hideBalance(false)} aria-label={t('dismiss')}><X size={15}/></button>
        </div>}
        {s.historyUnavailable&&<small role="alert">{ui('Зміни збережено в просторі. Локальна історія Git тимчасово недоступна.')}</small>}
        {queue.feedback}
        {external?<div className="ym-between">
          <span>{available.data?.state==='online'?t('assistantQueueHint'):t('retry')}</span>
          <button className="ym-icon" type="button" disabled={busy} onClick={()=>{delegate(false);queue.clear()}} aria-label={t('dismiss')}><X size={16}/></button>
        </div>:(!chatBar||barPanel==='quick')&&<div className="aj-prompts">
          {!greeting&&agent.available&&<EngineButton c={agent}/>}
          <button type="button" data-work-start disabled={busy} onClick={()=>begin({text:entry})}><ClipboardCheck size={15}/>{label()}</button>
          {s.role==='owner'&&<button type="button" data-owner-draft disabled={busy} title={t('macNoteSecure')}><Sparkles size={15}/>CORE</button>}
          {home&&<>
            <button className="ym-icon" type="button" onClick={ctx.customize} title={t('homeDashboard')} aria-label={t('homeDashboard')} data-layout>
              <LayoutDashboard size={16}/></button>
            <button className="ym-icon" type="button" onClick={()=>expand(true)} title={t('assistantMore')} aria-label={t('assistantMore')}><Route size={16}/></button>
          </>}
          {guide&&<button type="button" data-autopilot aria-pressed={guide.state.mode==='on'&&guide.remaining>0} disabled={busy||guiding}
            onClick={()=>introduce(true)}><Play size={15}/>{t('pwPilot')}</button>}
          {prompts.map(line=><button type="button" key={line} disabled={busy} onClick={()=>void sendText(line,'talk',true)}>{line}</button>)}
          <button data-orbit="tour" disabled={busy} onClick={()=>showMe('tour',{fromChat:true})}><Sparkles size={15}/>{t('orTour')}</button>
          <button disabled={busy} onClick={()=>void sendText(t('orReview'),'talk',true)}><Sun size={15}/>{t('orReview')}</button>
          <button disabled={busy} onClick={()=>void sendText(t('askToday'),'today',true)}><Sun size={15}/>{t('askToday')}</button>
          {s.goal?.canSchedule&&<button disabled={busy} onClick={()=>void sendText(t('findTime'),'talk',true)}><Clock size={15}/>{t('findTime')}</button>}
          {!home&&<button disabled={busy} onClick={()=>void sendText(t('briefing'),'talk',true)}><Route size={15}/>{t('briefing')}</button>}
          <button disabled={busy} aria-pressed={mode==='plan'} onClick={()=>change('plan')}><ListChecks size={15}/>{t('makePlan')}</button>
          {s.draft?<button disabled={busy} aria-pressed={mode==='revise'} onClick={()=>change('revise')}><FilePen size={15}/>{t('revise')}</button>:
            <button disabled={busy} onClick={()=>void sendText(t('powers'),'skills',true)}><Sparkles size={15}/>{t('powers')}</button>}
        </div>}
        {!external&&mode==='talk'&&<EngineState c={agent}/>}
        {entry.trim().length>900&&<small role="status">{t('orLimit')} · {entry.trim().length}</small>}
        {chatBar&&barPanel==='privacy'&&<small className="aj-access">{agent.active?
          w('До моделі надходить запит і лише явно доданий контекст. Відкрий меню моделі, щоб перевірити отримувача.',
          'Модель получает запрос и только добавленный контекст. Проверь получателя в меню модели.',
          'Only the message and context you attach go to the model. Check the destination in the model menu.',
          'רק ההודעה וההקשר שצירפת נשלחים למודל. בדקו את היעד בתפריט המודל.'):
          w('Режим bOS виконує доступні робочі команди. Під’єднати ChatGPT можна з власного Mac.',
            'Режим bOS выполняет доступные рабочие команды. Подключи ChatGPT со своего Mac.',
            'bOS handles available workspace commands. Connect ChatGPT from your own Mac.',
            'bOS מפעילה את פקודות העבודה הזמינות. חברו את ChatGPT מה־Mac שלכם.')}</small>}
        {chatBar?<AgentBar field={input} value={entry} set={text=>{if(!entry)agent.warm();saved.type(text,route)}} warm={agent.warm}
          title={engineName} mode={agent.persistent?'Persistent':!agent.active?w('Дії','Действия','Actions','פעולות'):undefined}
          prompt={t(home?'homePrompt':'write')} working={busy} disabled={guiding||!agent.ready||entry.trim().length>900||destinationChanged}
          remote={!!agent.active} more={()=>switchPanel('quick')} open={barPanel==='quick'} permission={()=>switchPanel('privacy')}
          hint={destinationChanged?<button type="button" data-ba="accept-route" onClick={()=>saved.route(route)}>{w('Змінився отримувач. Підтвердити','Получатель изменился. Подтвердить','Destination changed. Use','היעד השתנה. לבחור')} {receiver}?</button>:undefined}
          model={()=>{if(agent.available){panel(undefined);agent.open(true);agent.q.revalidate()}else switchPanel('privacy')}}
          submit={()=>void sendText(entry,mode)}/>:<form onSubmit={e=>{e.preventDefault();void sendText(entry,mode)}}>
          <textarea name={greeting?'nickname':'message'} ref={input} maxLength={900} dir="auto" rows={2} readOnly={busy}
            aria-label={t(greeting?'homeWrite':'write')} placeholder={t(mode==='revise'?'revise':mode==='plan'?'newGoal':greeting?'homeWrite':home?'homePrompt':'write')}
            onFocus={agent.warm} onChange={e=>{if(!entry)agent.warm();set(e.target.value)}}
            onKeyDown={e=>{
              if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&(e.metaKey||e.ctrlKey||!matchMedia('(pointer:coarse)').matches)){
                e.preventDefault();e.currentTarget.form?.requestSubmit()
              }
            }}/>
          <button className="ym-btn ym-primary" type="submit" disabled={busy||guiding||!entry.trim()||entry.trim().length>900||(external&&available.data?.state!=='online')||(!external&&mode==='talk'&&!agent.ready)} title={t(alias?'homeSaveName':'send')} aria-label={t(alias?'homeSaveName':'send')} data-naming={!!alias}>{alias&&<span>{t('homeSaveName')}</span>}<Send size={18}/></button>
        </form>}
        {!external&&!agent.active&&s.engine==='openai'&&<label className="aj-share"><input type="checkbox" checked={share} disabled={busy}
          onChange={e=>allow(e.target.checked)}/>{t('share')}</label>}
      </div>
    </section>
    {visible&&pickUp&&<Operations initial={pickUp} close={()=>begin(undefined)} pilot={s.pet.pilot}
      onStarted={()=>{if(pickUp.text&&entry===pickUp.text)saved.sent()}}/>}
    {visible&&agent.selection&&<EnginePanel c={agent}/>}
    {visible&&s.role==='owner'&&instruction&&<Suspense fallback={<LoaderCircle size={18}/>}>
      <OwnerRequest initial={instruction.text} close={closeRequest}
        accepted={()=>{if(instruction.fromDraft)saved.sent()}}/>
    </Suspense>}
    {showHistory&&s.older&&<ChatHistory start={s.older} s={s} close={()=>archive(false)}/>}
    {jobs&&work.items&&<Modal title={t('assistantOffice')} onClose={()=>assignments(false)}>
      <div className="ym-assistant-work">
        <Suspense fallback={<LoaderCircle size={18}/>}>
          <Assignments items={work.items} onRefresh={work.refresh} onDiscuss={job=>{
            const text=dotCopy[s.language].discuss+'\n\nCRM task ID: '+job.id
            assignments(false)
            void sendText(text,'talk',true)
          }}/>
        </Suspense>
      </div>
    </Modal>}
    {help&&<Modal title={t('assistantMore')} onClose={()=>expand(false)}>
      <div className="ym-stack or-help">
        {localHistory?.on&&<small data-git-context>{!localHistory.ready?ui('Зміни збережено в просторі. Локальна історія Git тимчасово недоступна.'):
          localHistory.chat&&localHistory.fork?ui('Локальний Git · окремі гілки діалогу й роботи')+' · r'+localHistory.revision:
            ui('Локальний Git · чекає на перший діалог')}</small>}
        {s.role==='owner'&&<button type="button" data-open-actions className="aj-open" disabled={busy} onClick={()=>{
          expand(false);window.dispatchEvent(new Event('ym:owner-actions'))
        }}><Route size={17}/>{ui('Дії власника')}<ChevronRight size={15}/></button>}
        {s.role==='owner'&&<button type="button" className="aj-open" data-delegate-owner disabled={busy} onClick={()=>{
          expand(false);preview({text:entry,fromDraft:true})
        }}><ListChecks size={17}/>{ui('Доручити асистенту')}<ChevronRight size={15}/></button>}
        {s.draft&&<>
          <button className="ym-btn" onClick={()=>{expand(false);review({plan:s.draft!,revision:s.revision})}}>{t('editPlan')}</button>
          <button className="ym-link" disabled={busy} onClick={()=>{expand(false);void run({action:'dismiss'})}}>{t('dismiss')}</button>
        </>}
        {(['tree','missions','badges','events'] as const).map(key=>{
          const Icon=panes[key]
          return <button key={key} type="button" data-aj-tab={key} className="aj-open" disabled={busy} onClick={()=>{expand(false);visit(key)}}>
            <Icon size={17}/>{t(key)}<ChevronRight size={15}/></button>
        })}
        <Goal {...ctx} visit={key=>{expand(false);visit(key)}}/>
        {(['orNext','orCreate','orMeeting','orExpense'] as const).map(key=>
          <button type="button" key={key} disabled={busy} className="aj-open" onClick={()=>{expand(false);void sendText(t(key),'talk',true)}}>{t(key)}<ChevronRight size={15}/></button>)}
        {!!work.items?.length&&<button className="aj-open" type="button" disabled={busy} onClick={()=>{expand(false);assignments(true)}}>
          {t('assistantOffice')} · {work.items.length}<ChevronRight size={15}/></button>}
        {available.data?.state==='online'&&mode==='talk'&&<button className="aj-open" type="button" disabled={busy} onClick={()=>{
          expand(false);allow(false);delegate(true);queue.clear()
        }}>{t('assistantQueue')}<ChevronRight size={15}/></button>}
        {availableExchanges&&<button type="button" className="aj-open" disabled={busy} onClick={()=>{expand(false);discuss(false);exchanges(true)}}>
          {t('orExchange')}<ChevronRight size={15}/></button>}
        {guide&&<button className="ym-btn" disabled={busy} onClick={()=>{expand(false);introduce(true)}}>{t(guide.setup?'dayPlan':guide.revision?'orResume':'gdMeet')}</button>}
      </div>
    </Modal>}
    {meeting&&guide&&<Panel page="main" g={guide} close={()=>introduce(false)}/>}
    {editor&&<Review ctx={ctx} initial={editor} close={approved=>{review(undefined);if(approved)notify(t('approvedPlan'))}}/>}
    {forget&&<Modal title={t('clear')} onClose={()=>ask(false)} busy={busy}>
      <div className="ym-stack"><p>{t('clearHint')}</p>
        <button className="ym-btn" disabled={busy} onClick={()=>void run({action:'forget'}).then(next=>{
          if(next){ask(false);choose('talk');set('')}
        })}>{t('clear')}</button>
      </div></Modal>}
  </div>
}
