'use client'
import {useState,type CSSProperties,type PointerEvent} from 'react'
import {ArrowDown,ArrowUp,Check,Circle,CircleCheck,ChevronDown,Copy,Flag,GitMerge,ListPlus,LockKeyhole,MousePointer2,Plus,Timer,X} from 'lucide-react'
import {physical} from '../../../lib/work-formula'
import {planStatus} from '../../../lib/team'
import {aggregate,complete,customId,groupRows,ranks,value,type Task,type Value} from '../../../lib/work-views'
import {ui} from '../../i18n/interface'
import {send,uid} from '../tools'
import {TaskMenu} from '../planner'
import {Reward} from '../grade'
import {FieldInput} from './detail'
import {choices,columns,dateKey,fieldTitle,num,numeric,word} from './terms'
import {timePath,type Patch,type Workspace} from './state'
import {swap} from './rules'

const baseColors:Record<string,string>={planned:'var(--dim)',active:'var(--ice)',done:'var(--green)',blocked:'var(--red)',critical:'var(--red)',
  high:'var(--amber)',normal:'var(--accent)',low:'var(--dim)',late:'var(--red)',today:'var(--amber)'}
const cycle=['var(--accent)','var(--ice)','var(--green)','var(--amber)','var(--red)']
export const tone=(w:Workspace,key:string,id:string,index=0)=>w.controls.cfg.colors[key+'/'+id]??
  (Object.hasOwn(baseColors,id)?baseColors[id]:cycle[index%cycle.length])
export const ink=(color:string)=>({'--yw-tone':color} as CSSProperties)
export function groupsFor(w:Workspace,items:Task[],key:string,empty=false){
  const opts=choices(key,w.plan,w.fields,items)
  const defaults=empty&&w.controls.cfg.showEmpty&&['status','priority','tier','dueGroup'].includes(key)?opts.map(([v])=>v):
    empty&&w.controls.cfg.showEmpty&&customId(key)?opts.map(([v])=>v):[]
  const list=groupRows(items,key,defaults,w.today)
  if(Object.hasOwn(ranks,key)||customId(key)){
    const order=opts.map(([id])=>id)
    list.sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):99)-(order.includes(b.id)?order.indexOf(b.id):99))
  }
  return list
}
const editable=(w:Workspace,key:string)=>['status','priority','due','start','estimate','tags'].includes(key)||
  (w.plan.canManage&&['owner','sprint','title'].includes(key))||physical(key)
function patch(row:Task,key:string,raw:Value|null):Patch{
  const val=String(raw??'')
  if(key==='title')return {title:val}
  if(key==='status')return {status:val}
  if(key==='owner')return {assigneeId:val}
  if(key==='priority')return {card:{priority:val as Task['priority']}}
  if(key==='estimate')return {card:{minutes:Math.round(Number(raw)*60)}}
  if(key==='sprint')return {sprintId:val||null}
  if(key==='start')return {startDate:val,...row.endDate<val?{endDate:val}:{}}
  if(key==='due')return {endDate:val,...row.startDate>val?{startDate:val}:{}}
  if(key==='tags')return {card:{tags:[...new Set(val.split(',').map(v=>v.trim()).filter(Boolean))]}}
  return {card:{fields:{[customId(key)]:raw===''?null:raw}}}
}
export function Badge({w,row,field}:{w:Workspace;row:Task;field:string}){
  const v=value(row,field,w.today)
  if(field==='points')return <Reward item={row}/>
  if(field==='percent')return <span className="yw-percent"><progress value={complete(row)} max={100}/>{v}%</span>
  if(field==='status'||field==='priority')return <span className="yw-badge" style={ink(tone(w,field,String(v)))}>
    {field==='priority'?<Flag size={11} fill="currentColor"/>:<i/>}<bdi>{w.label(field,v)}</bdi></span>
  if(field==='owner'){
    const label=w.label(field,v)
    return <span className="yw-person"><i>{label[0]}</i><bdi>{label}</bdi></span>
  }
  if(field==='tags')return row.tags.length?<span className="yw-tags">{row.tags.map(tag=><bdi key={tag}>{tag}</bdi>)}</span>:<>—</>
  if(field==='blockers')return <span className="ym-row">{row.waiting?<LockKeyhole size={13}/>:<GitMerge size={13}/>} {row.blockers.length||'—'}</span>
  if(v==='')return <>—</>
  return <bdi data-overdue={field==='due'&&row.status!=='done'&&row.endDate<w.today}>{w.label(field,v)}</bdi>
}
function CheckTask({w,row}:{w:Workspace;row:Task}){
  const done=row.status==='done'
  return <button type="button" className="yw-complete" style={ink(tone(w,'status',row.status))} aria-label={(done?ui('Повернути в роботу '):ui('Виконати '))+row.title}
    title={row.waiting?word('blockers'):undefined} disabled={w.action.busy||!!row.launchFollowup} onClick={()=>w.apply(row,{status:done?'active':'done'})}>
    {done?<CircleCheck size={19}/>:row.waiting?<LockKeyhole size={17}/>:<Circle size={18}/>}</button>
}
export function Menu({w,row}:{w:Workspace;row:Task}){
  return <TaskMenu item={row} open={()=>w.open(row)} move={status=>w.apply(row,{status})} busy={w.action.busy} extra={[
    !row.launchFollowup&&{label:w.t('Нова підзадача','Новая подзадача','Add subtask','הוספת תת־משימה'),icon:ListPlus,run:()=>w.create({parent:row})},
    !row.launchFollowup&&{label:word('copy'),icon:Copy,run:()=>w.create({duplicate:row})},
    !row.launchFollowup&&{label:word('startTimer'),icon:Timer,run:()=>void w.action.run(()=>send(timePath,{action:'start',task:row.id,id:uid()}),'','saved')},
    !row.launchFollowup&&{label:w.t('Вибрати для групової дії','Выбрать для группового действия','Select for bulk edit','בחירה לעריכה מרובה'),icon:MousePointer2,run:()=>w.toggle(row.id)}
  ]}/>
}
export function SelectRow({w,row}:{w:Workspace;row:Task}){
  return <input type="checkbox" className="yw-choose" checked={w.selected.some(x=>x.id===row.id)} disabled={!!row.launchFollowup}
    aria-label={w.t('Вибрати','Выбрать','Select','בחירה')+' · '+row.title} onChange={()=>w.toggle(row.id)}/>
}
function RowName({w,row}:{w:Workspace;row:Task}){
  const parent=row.related.find(r=>r.id===row.parent)
  return <div className="yw-name">
    <CheckTask w={w} row={row}/>
    <button className="ym-task-main" type="button" data-record-hold onClick={()=>w.open(row)}>
      {parent&&<small><GitMerge size={11}/> <bdi>{parent.title}</bdi></small>}
      <bdi>{row.title}</bdi>
    </button>
  </div>
}
export function Inline({w,row,field:k}:{w:Workspace;row:Task;field:string}){
  const initial=value(row,k,w.today)
  const [editing,edit]=useState(false),[v,change]=useState<Value|null>(initial)
  const f=w.fields.find(x=>x.id===customId(k))
  const can=editable(w,k)&&!row.launchFollowup&&(k!=='owner'||row.status!=='done')
  const name=fieldTitle(k,w.fields)+' · '+row.title
  const save=async()=>{
    if(v===initial||v===null&&initial===''){edit(false);return}
    if(await w.apply(row,patch(row,k,v)))edit(false)
  }
  if(!editing)return <button type="button" title={name} aria-label={name} className="yw-value"
    onClick={()=>{if(!can){w.open(row);return}change(initial);edit(true)}}><Badge w={w} row={row} field={k}/></button>
  const options=choices(k,w.plan,w.fields,w.all)
  return <form className="yw-inline" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();edit(false)}}}
    onSubmit={e=>{e.preventDefault();void save()}}>
    {f?<FieldInput field={f} value={v} label={name} change={change} autoFocus/>:
      k!=='tags'&&options.length?<select aria-label={name} value={String(v)} onChange={e=>change(e.target.value)} autoFocus>
        {k==='sprint'&&<option value="">{word('empty')}</option>}{options.filter(([id])=>k!=='sprint'||w.plan.sprints.some(s=>s.id===id&&s.nodeId===row.nodeId))
          .map(([id,label])=><option key={id} value={id}>{label}</option>)}</select>:
        <input aria-label={name} autoFocus required={k!=='tags'} step="any" type={dateKey(k,w.fields)?'date':k==='estimate'?'number':'text'} min={k==='estimate'?0:undefined}
          max={k==='estimate'?8760:undefined} value={String(v??'')} onChange={e=>change(e.target.value)}/>}
    <button type="submit" disabled={w.action.busy} aria-label={word('save')}><Check size={14}/></button>
    <button type="button" onClick={()=>edit(false)} aria-label={word('cancel')}><X size={14}/></button>
  </form>
}
function ColumnHead({w,k,start,drop}:{w:Workspace;k:string;start:(key:string)=>void;drop:(key:string)=>void}){
  const cfg=w.controls.cfg,name=fieldTitle(k,w.fields),index=cfg.sort.findIndex(s=>s.key===k),sort=cfg.sort[index]
  const set=(n:number)=>w.controls.change({widths:{...cfg.widths,[k]:Math.min(620,Math.max(k==='title'?170:98,Math.round(n)))}})
  function resize(e:PointerEvent<HTMLButtonElement>){
    e.stopPropagation();e.preventDefault()
    const grip=e.currentTarget,head=grip.parentElement!,x=e.clientX,initial=head.clientWidth,sign=getComputedStyle(head).direction==='rtl'?-1:1
    grip.setPointerCapture(e.pointerId)
    const change=(event:globalThis.PointerEvent)=>set(initial+(event.clientX-x)*sign)
    const clear=()=>{grip.removeEventListener('pointermove',change);grip.removeEventListener('lostpointercapture',clear)}
    grip.addEventListener('pointermove',change);grip.addEventListener('lostpointercapture',clear)
  }
  return <th scope="col" aria-sort={!sort?'none':sort.desc?'descending':'ascending'}
    onDrop={e=>{e.preventDefault();drop(k)}} onDragOver={e=>e.preventDefault()}>
    <button type="button" draggable title={name} onDragStart={e=>{start(k);e.dataTransfer.setData('text/plain',k)}} onDragEnd={()=>start('')}
      onClick={e=>w.order(k,e.shiftKey)}><bdi>{name}</bdi>
      {sort&&<>{sort.desc?<ArrowDown size={13}/>:<ArrowUp size={13}/>}{cfg.sort.length>1&&<small>{index+1}</small>}</>}
    </button>
    <button type="button" className="yw-width" aria-label={w.t('Ширина','Ширина','Resize','רוחב')+' · '+name} onPointerDown={resize}
      onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();set(e.currentTarget.parentElement!.clientWidth+(e.key==='ArrowLeft'?-20:20))}}}/>
  </th>
}
function Table({w,rows}:{w:Workspace;rows:Task[]}){
  const cfg=w.controls.cfg,keys=cfg.columns.filter(k=>columns(w.fields).includes(k))
  const [source,start]=useState('')
  const width=(k:string)=>cfg.widths[k]??(k==='title'?295:k==='percent'?162:k==='owner'?178:145)
  const drop=(k:string)=>{if(source)w.controls.change({columns:swap(cfg.columns,cfg.columns.indexOf(source),cfg.columns.indexOf(k))});start('')}
  const total=keys.reduce((n,k)=>n+width(k),84)
  return <div className="yw-scroll">
    <table className="yw-table" style={{width:total,minWidth:'100%'}}>
      <colgroup><col style={{width:38}}/>{keys.map(k=><col key={k} style={{width:width(k)}}/>)}<col style={{width:46}}/></colgroup>
      <thead><tr><th/><>{keys.map(k=><ColumnHead key={k} k={k} w={w} start={start} drop={drop}/>)}</><th/></tr></thead>
      <tbody>{rows.map(r=><tr key={r.id} data-work-record data-work-record-label={r.title} data-selected={w.selected.some(v=>v.id===r.id)}>
        <td><SelectRow w={w} row={r}/></td>
        {keys.map(k=><td key={k}>{k==='title'?<RowName w={w} row={r}/>:<Inline key={r.revision} w={w} field={k} row={r}/>}</td>)}
        <td><Menu w={w} row={r}/></td></tr>)}</tbody>
      {cfg.rollup!=='none'&&<tfoot><tr><td/>{keys.map(k=><td key={k}>{k==='title'?word(cfg.rollup)+' · '+rows.length:
        numeric(k,w.fields)?<bdi>{num(aggregate(rows,k,cfg.rollup==='none'?'sum':cfg.rollup,w.today))}{k==='percent'?'%':''}</bdi>:''}</td>)}<td/></tr></tfoot>}
    </table>
  </div>
}
export function ListRows({w,rows}:{w:Workspace;rows:Task[]}){
  const cols=w.controls.cfg.columns.filter(c=>columns(w.fields).includes(c)&&c!=='title'&&c!=='points')
  return <div className="yw-rows">{rows.map(r=><div className="yw-entry ym-task-row" data-work-record data-work-record-label={r.title} key={r.id}
    data-selected={w.selected.some(x=>x.id===r.id)} data-done={r.status==='done'}>
    <SelectRow w={w} row={r}/>
    <div className="yw-lead"><RowName w={w} row={r}/><div className="yw-lead-meta">
      <Reward item={r}/>{cols.includes('owner')&&<Badge field="owner" w={w} row={r}/>}
      {r.tags.length>0&&cols.includes('tags')&&<Badge field="tags" w={w} row={r}/>}
      {r.progress&&<bdi>{r.progress}</bdi>}
    </div></div>
    <div className="yw-inline-cells">
      {cols.filter(k=>!['owner','tags'].includes(k)&&!(k==='estimate'&&!r.minutes)&&!(k==='percent'&&!r.steps))
        .map(k=><Inline key={k+'/'+r.revision} field={k} w={w} row={r}/>)}
    </div>
    <Menu w={w} row={r}/>
  </div>)}</div>
}
export function Grid({w}:{w:Workspace}){
  const {cfg,change}=w.controls
  const collection=(rows:Task[])=>cfg.layout==='table'?<Table w={w} rows={rows}/>:<ListRows w={w} rows={rows}/>
  function layer(rows:Task[],key:string,id:string,depth=0):React.ReactNode{
    if(key==='none')return depth||cfg.lane==='none'?collection(rows):layer(rows,cfg.lane,id,1)
    return groupsFor(w,rows,key,true).map(({id:k,items},i)=>{
      const ref=(id+'/'+key+'/'+k).slice(0,240),folded=cfg.folded.includes(ref)
      return <section className="yw-layer" key={k} data-depth={depth} style={ink(tone(w,key,k,i))}>
        <button type="button" className="yw-divider" aria-expanded={!folded}
          onClick={()=>change({folded:folded?cfg.folded.filter(x=>x!==ref):[...cfg.folded.slice(-119),ref]})}>
          <ChevronDown size={15}/><i/><bdi>{w.label(key,k)}</bdi><span>{items.length}</span>
          {!!items.length&&<progress value={items.filter(r=>r.status==='done').length} max={items.length}/>}</button>
        {!folded&&(depth||cfg.lane==='none'?collection(items):layer(items,cfg.lane,ref,1))}
      </section>
    })
  }
  return <div className="yw-grid">{layer(w.rows,cfg.group,'')}</div>
}

function canDrop(w:Workspace,k:string,v:string){
  return ['status','priority'].includes(k)||w.plan.canManage&&k==='owner'&&!!v||
    !!customId(k)&&w.fields.some(f=>f.id===customId(k)&&['choice','check'].includes(f.kind))
}
function applyDrop(w:Workspace,row:Task,key:string,id:string,sub:string,lane:string){
  const next:Patch={}
  for(const [k,v] of [[key,id],[sub,lane]]){
    if(k==='none'||String(value(row,k,w.today))===v)continue
    if(!canDrop(w,k,v))return
    const input=w.fields.find(f=>f.id===customId(k))?.kind==='check'&&v!==''?v==='true':v
    const step=patch(row,k,input)
    if(step.card)next.card={...next.card,...step.card,...step.card.fields?{fields:{...next.card?.fields,...step.card.fields}}:{}}
    else Object.assign(next,step)
  }
  if(Object.keys(next).length)w.apply(row,next)
}
export function Board({w}:{w:Workspace}){
  const cfg=w.controls.cfg,key=cfg.group==='none'?'status':cfg.group,sub=cfg.lane===key?'none':cfg.lane
  const data=groupsFor(w,w.rows,key,true)
  const lanes=sub==='none'?[{id:'',items:w.rows}]:groupsFor(w,w.rows,sub)
  const [over,hover]=useState('')
  const extras=cfg.columns.filter(c=>!['title',key,'points'].includes(c)&&columns(w.fields).includes(c))
  return <div className="yw-board-wrap">{lanes.map(({id:lane,items})=><div key={lane}>
    {sub!=='none'&&<h3 className="yw-lane"><bdi>{w.label(sub,lane)}</bdi> · {items.length}</h3>}
    <div className="ya-board yw-board">{data.map(({id},index)=>{
      const tasks=items.filter(row=>key==='tags'&&id?row.tags.includes(id):String(value(row,key,w.today))===id)
      const active=tasks.filter(x=>x.status!=='done').length
      const ref=lane+'/'+id
      const accept=!!w.drag&&(String(value(w.drag,key,w.today))===id||canDrop(w,key,id))&&
        (sub==='none'||String(value(w.drag,sub,w.today))===lane||canDrop(w,sub,lane))
      return <section key={id} data-state={id} data-over={over===ref} style={ink(tone(w,key,id,index))}
        onDragOver={e=>{if(accept){e.preventDefault();hover(ref)}}}
        onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))hover('')}}
        onDrop={e=>{e.preventDefault();if(w.drag&&accept)applyDrop(w,w.drag,key,id,sub,lane);w.dragging(null);hover('')}}>
        <h3><i/><bdi>{w.label(key,id)}</bdi><small data-late={!!cfg.wip&&active>cfg.wip}>{tasks.length}{cfg.wip?' / '+cfg.wip:''}</small></h3>
        {cfg.wip>0&&active>cfg.wip&&<div className="yw-limit">{w.t('Ліміт перевищено','Превышен лимит','Above work limit','חריגה מהמגבלה')} · +{active-cfg.wip}</div>}
        {tasks.map(row=><article key={row.id} data-work-record data-work-record-label={row.title} draggable={!row.launchFollowup&&!w.action.busy&&canDrop(w,key,id)}
          onDragStart={e=>{w.dragging(row);e.dataTransfer.setData('text/plain',row.id);e.dataTransfer.effectAllowed='move'}}
          onDragEnd={()=>{w.dragging(null);hover('')}} data-selected={w.selected.some(t=>t.id===row.id)}>
          <div className="yw-taskbar"><SelectRow w={w} row={row}/><Reward item={row}/><Menu w={w} row={row}/></div>
          <RowName w={w} row={row}/>
          <div className="yw-board-meta">{extras.filter(k=>value(row,k,w.today)!==''&&!(k==='estimate'&&!row.minutes)&&!(k==='percent'&&!row.steps))
            .map(k=><Inline key={k+'/'+row.revision} w={w} row={row} field={k}/>)}</div>
          {key==='status'&&!row.launchFollowup&&<select value={row.status} aria-label={word('status')+' · '+row.title}
            disabled={w.action.busy} onChange={e=>w.apply(row,{status:e.target.value})}>
            {Object.entries(planStatus).map(([id,name])=><option key={id} value={id}>{ui(name)}</option>)}</select>}
        </article>)}
        {key==='priority'&&<button type="button" className="yw-quick" onClick={()=>w.create({card:{priority:id as Task['priority']}})}><Plus size={14}/>{word('title')}</button>}
        {!tasks.length&&<small>{word('noResults')}</small>}
      </section>
    })}</div>
  </div>)}</div>
}
export function Bulk({w}:{w:Workspace}){
  const {t,selected,action,failed,plan}=w
  const [k,key]=useState('status'),[next,set]=useState('')
  const keys=['status','priority','tags','due','estimate',...plan.canManage?['owner','sprint']:[],
    ...w.fields.filter(f=>['choice','check'].includes(f.kind)).map(f=>'f:'+f.id)]
  const list=k==='tags'?[]:choices(k,plan,w.fields,w.all)
  const valid=!!next.trim()&&!(k==='estimate'&&Number(next)<0)
  if(!selected.length&&!failed.length&&!w.notice)return null
  return <div className="yw-mass" data-bulk>
    {!!selected.length&&<>
      <b>{t('Вибрано','Выбрано','Selected','נבחרו')} · {selected.length}</b>
      <select aria-label={t('Змінити поле','Изменить поле','Change field','שינוי שדה')} disabled={action.busy} value={k} onChange={e=>{key(e.target.value);set('')}}>
        {keys.map(id=><option value={id} key={id}>{fieldTitle(id,w.fields)}</option>)}</select>
      {list.length?<select value={next} disabled={action.busy} aria-label={fieldTitle(k,w.fields)} onChange={e=>set(e.target.value)}>
        <option value="">—</option>{list.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>:
        <input disabled={action.busy} value={next} maxLength={40} type={k==='estimate'?'number':k==='due'?'date':'text'} aria-label={fieldTitle(k,w.fields)}
          onChange={e=>set(e.target.value)}/>}
      <button type="button" className="ym-btn ym-primary" disabled={!valid||action.busy} onClick={()=>{
        const label=fieldTitle(k,w.fields)+' → '+w.label(k,next)
        if(selected.length>1&&!window.confirm(label+' · '+selected.length+'?'))return
        void w.bulk(row=>k==='tags'?{card:{tags:[...new Set([...row.tags,next.trim()])]}}:
          patch(row,k,w.fields.find(f=>f.id===customId(k))?.kind==='check'?next==='true':next))
      }}>{t('Застосувати','Применить','Apply','החלה')}</button>
    </>}
    {w.notice&&<span role="status">{w.notice}</span>}
    {!!failed.length&&<span className="ym-warning" role="alert">{t('Залишилися невнесені зміни','Остались несохранённые изменения','Remaining changes','שינויים שנותרו')} · {failed.length}</span>}
    <button type="button" disabled={action.busy} aria-label={word('cancel')} className="ym-icon" onClick={()=>w.pick([])}><X size={16}/></button>
  </div>
}
