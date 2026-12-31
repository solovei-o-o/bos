import {blankStep,common,template,handles,inspect,approvals,moneyCycles,type Step,type Verb,type Issue,type Cycle} from '../../../lib/enterprise/graph.ts'
import {organizationTemplate,evaluateOrganization,type RoleIssue,type RoleNode} from '../../../lib/enterprise/organization.ts'
import {cyclesFor,labelsFor,stageLabels} from './labels.ts'
import type {Diagram,Kind,T,Home} from './model.ts'

export const width=220,height=106
export type Block=Step|RoleNode
export type Port='parent'|'inherits'|'next'|'otherwise'
export type Edge={from:string;to:string;port:Port}
export type Link={id:string;port:Port}
export const isRole=(node:Block):node is RoleNode=>'grants' in node
export const nodes=(body:Diagram):Block[]=>body.cycle==='organization'?body.roles:body.steps
export const first=(body:Diagram)=>body.cycle==='organization'?body.roles[0]?.id:body.start
const roles=(body:Diagram)=>body.cycle==='organization'
export function create(kind:Kind,t:T):Diagram{
  const title=cyclesFor(t)[kind]
  if(kind==='organization')return organizationTemplate(title,[t('Керівник','Руководитель','Lead','ראש צוות'),
    t('Ініціатор','Инициатор','Requester','מבקש'),t('Виконавець','Исполнитель','Operator','מבצע')])
  const labels=labelsFor(t),stages=stageLabels(t)
  return template(kind,title,(v,i)=>v==='stage'?stages[i]:labels[v])
}
export function normalize(spec:Diagram){
  const tidy=(s:string)=>s.replace(/\s+/gu,' ').trim()
  const b={title:tidy(spec.title),summary:tidy(spec.summary)}
  return spec.cycle==='organization'?{...spec,...b,roles:spec.roles.map(r=>({...r,title:tidy(r.title)}))}:
    {...spec,...b,steps:spec.steps.map(s=>({...s,title:tidy(s.title),note:tidy(s.note)}))}
}
export function edges(body:Diagram):Edge[]{
  const out:Edge[]=[]
  if(body.cycle==='organization'){
    for(const n of body.roles)for(const port of ['parent','inherits'] as const){
      if(n[port])out.push({from:n[port],to:n.id,port})
    }
  }else for(const s of body.steps)for(const port of ['next','otherwise'] as const){
    if(s[port])out.push({from:s.id,to:s[port],port})
  }
  return out
}
export function patch(body:Diagram,id:string,attrs:Partial<Step>|Partial<RoleNode>):Diagram{
  return body.cycle==='organization'?{...body,roles:body.roles.map(n=>n.id===id?{...n,...attrs}:n)}:
    {...body,steps:body.steps.map(n=>n.id===id?{...n,...attrs}:n)}
}
export function add(body:Diagram,after:string|undefined,op:Verb,t:T){
  const members=nodes(body),ids=new Set(members.map(n=>n.id))
  const fresh=(base:string)=>{
    let i=1
    while(ids.has(base+i))i++
    ids.add(base+i);return base+i
  }
  const id=fresh(roles(body)?'role':'s')
  const anchor=members.find(n=>n.id===after)??members.at(-1)
  const pos=(x:number,y:number)=>{
    if(x>30900||y>30900){x=56;y=60}
    let i=0
    while(members.some(n=>Math.abs(n.x-x)<width+24&&Math.abs(n.y-y)<height+22)){
      x=56+(i%3)*298;y=60+Math.floor(i/3)*198;i++
    }
    return {x,y}
  }
  if(body.cycle==='organization'){
    const node:RoleNode={id,title:t('Роль','Роль','Role','תפקיד')+' '+id.slice(4),parent:anchor?.id??'',inherits:'',unit:'',
      grants:[],members:[],...pos(anchor?.x??56,(anchor?.y??-138)+198)}
    return {id,body:{...body,roles:[...body.roles,node]}}
  }
  const label=labelsFor(t)
  const a=anchor&&!isRole(anchor)&&anchor.op!=='stop'?anchor:null
  const p=pos(a?a.x+298:56,a?.y??60)
  const node={...blankStep(id,op,label[op]),...p,next:op==='stop'?'':a?.next??''}
  const steps=body.steps.map(n=>n.id===a?.id?{...n,next:id}:n)
  steps.push(node)
  if(op==='branch'){
    node.otherwise=fresh('s')
    if(!node.next){
      node.next=fresh('s')
      steps.push({...blankStep(node.next,'task',label.task),...pos(p.x+298,p.y)})
    }
    const end={...blankStep(node.otherwise,'stop',label.stop),...pos(p.x,p.y+198)}
    steps.push(end)
  }
  return {id,body:{...body,start:body.start||id,steps}}
}
export function remove(body:Diagram,node:Block):Diagram{
  const id=node.id
  if(body.cycle==='organization')return {...body,roles:body.roles.filter(r=>r.id!==id).map(r=>({...r,
    parent:r.parent===id?'':r.parent,inherits:r.inherits===id?'':r.inherits}))}
  const next=isRole(node)||node.next===id?'':node.next
  return {...body,start:body.start===id?next:body.start,steps:body.steps.filter(s=>s.id!==id).map(s=>({...s,
    next:s.next===id?next:s.next,otherwise:s.otherwise===id?'':s.otherwise}))}
}
export const choices=(cycle:Cycle):Verb[]=>[...common,...cycle==='funnel'?['stage' as const]:[]]
export function arrange(body:Diagram):Diagram{
  // Preserve all edges (including branches and disconnected drafts).
  const sorted:Block[]=[],seen=new Set<string>(),all=nodes(body)
  function visit(id?:string){
    const n=all.find(node=>node.id===id)
    if(!n||seen.has(n.id))return
    seen.add(n.id);sorted.push(n)
    if(!isRole(n)){visit(n.next);visit(n.otherwise)}
    else all.filter(r=>isRole(r)&&r.parent===id).forEach(c=>visit(c.id))
  }
  if(body.cycle==='organization')body.roles.filter(n=>!n.parent).forEach(n=>visit(n.id))
  else visit(body.start)
  all.forEach(n=>visit(n.id))
  let diagram=body
  for(const [i,n] of sorted.entries()){
    const row=Math.floor(i/3)
    const col=row%2?2-i%3:i%3
    diagram=patch(diagram,n.id,{x:56+col*298,y:60+row*198})
  }
  return diagram
}
export function checkDesign(body:Diagram,home:Home){
  if(body.cycle==='organization'){
    const units=home.records.cards.filter(c=>c.kind==='unit'&&c.state==='active').map(c=>c.id)
    return evaluateOrganization(body,home.seats,units)
  }
  return {issues:inspect(body,new Set(home.roles.map(r=>r.id))),access:[],effective:[]}
}
export type Problem=Issue|RoleIssue
export const refFor=(issue:Problem)=>('role' in issue?issue.role:'step' in issue?issue.step:undefined)
export function rule(s:Block){
  if(isRole(s))return 'role'
  if(s.op==='stage')return 'stage'
  if(approvals.includes(s.op))return 'approval'
  if(s.op==='branch')return 'branch'
  if(s.op==='stop')return 'stop'
  if(['prepare','post','release','report'].includes(handles[s.op]))return 'finance'
  return 'task'
}
export function requiresFinance(kind:Kind){return kind!=='organization'&&moneyCycles.includes(kind)}
export function issueDetails(t:T,key:Problem['code']):string{
  return ({
    empty:t('Додайте перший блок','Добавьте первый блок','Add a block','הוסיפו בלוק'),
    entry:t('Вкажіть початок','Укажите начало','Choose a starting point','בחרו התחלה'),
    missing:t('Відсутній крок','Нет шага','Step not found','חסר שלב'),
    loop:t('Замкнений маршрут','Цикл переходов','Circular route','מסלול מעגלי'),
    disconnected:t('Немає шляху до блоку','Нет пути к шагу','Unreachable step','שלב מנותק'),
    invalid_route:t('Недозволений перехід','Недопустимый переход','Invalid link','מעבר שגוי'),
    verb:t('Невідповідна операція','Несовместимая операция','Unsupported operation','פעולה לא מתאימה'),
    sequence:t('Не можна пропустити обов’язковий крок або змінити порядок.','Нельзя пропустить контрольный шаг.','Required steps must run in order.','יש לבצע את שלבי החובה לפי הסדר.'),
    no_exit:t('Немає успішного виходу','Нет успешного выхода','No successful exit','חסר מסלול סיום'),
    decision:t('Оберіть два різні виходи','Укажите два разных выхода','Choose two distinct paths','בחרו שני מסלולים שונים'),
    role:t('Перевірте роль, її учасників і права','Проверьте роль, состав и права','Check role, members and grants','בדקו תפקיד והרשאות'),
    access:t('Жоден виконавець не має доступу до цього кроку. Перевірте права і пристрої.','Ни у кого нет доступа к шагу. Проверьте права и устройства.','No assignee can perform this step. Check access and devices.','אף מבצע לא יכול לבצע שלב זה. בדקו גישה ומכשירים.'),
    sod:t('Конфлікт повноважень','Конфликт полномочий','Conflicting duties','ניגוד סמכויות'),
    manager:t('Перевірте керівника','Проверьте руководителя','Check manager','בדקו את המנהל'),
    manager_loop:t('Цикл у підпорядкуванні','Цикл подчинения','Circular reporting line','כפיפות מעגלית'),
    grant_loop:t('Цикл успадкування','Цикл наследования','Circular inheritance','ירושה מעגלית'),
    inherits:t('Немає батьківської ролі','Нет исходной роли','Missing source role','תפקיד מקור חסר'),
    ceiling:t('Фінансовий доступ надається через IAM','Финансовый доступ задаётся через IAM','Finance access requires IAM','גישה לכספים מחייבת IAM'),
    member:t('Учасник неактивний','Участник неактивен','Inactive member','משתמש לא פעיל'),
    unit:t('Підрозділ неактивний','Подразделение неактивно','Inactive unit','יחידה לא פעילה'),
    title:t('Назва ролі має бути унікальною','Название роли должно быть уникальным','Use unique role names','נדרש שם ייחודי'),
    orphan:t('Діючий процес втратить виконавця','Текущий процесс останется без исполнителя','A running process would lose its executor','לתהליך ייחסר מבצע')
  } satisfies Record<Problem['code'],string>)[key]
}
