'use client'
import {useState} from 'react'
import {ArrowLeft,Check,ChevronRight,Crown,FolderPlus,Hash,Info,LogOut,Megaphone,MessageSquarePlus,Pencil,Search,ShieldCheck,Trash2,UserPlus,Users,X} from 'lucide-react'
import {accents,canManage,chatTarget,type Accent,type ChatFolder,type ChatTarget,type Conversation,type DialogList,
  type RoomInfo,type RosterMember,type Space} from '../../../lib/messenger'
import type {SpaceId} from '../../../lib/team'
import {words} from '../../../lib/journey'
import {currentLocale} from '../../i18n/core'
import {Modal,refresh,send,State,team,useAction,useLoad} from '../tools'
import {Avatar,chats,display,notifyInbox,pretty,useInboxRefresh} from './common'
import './spaces.css'

export const say=(...args:Parameters<ReturnType<typeof words>>)=>words(currentLocale())(...args)
const titleFor=(kind:Space['kind']|'folder')=>({
  group:say('Нова група','Новая группа','New group','קבוצה חדשה'),
  channel:say('Новий канал','Новый канал','New channel','ערוץ חדש'),
  topic:say('Нова тема','Новая тема','New topic','נושא חדש'),
  folder:say('Нова папка','Новая папка','New folder','תיקייה חדשה')
})[kind]
const icons={group:Users,channel:Megaphone,topic:Hash,folder:FolderPlus}
const shades=()=>[say('Фіолетовий','Фиолетовый','Violet','סגול'),say('Блакитний','Голубой','Sky','תכלת'),
  say('Бірюзовий','Бирюзовый','Teal','טורקיז'),say('Рожевий','Розовый','Rose','ורוד'),
  say('Бурштиновий','Янтарный','Amber','ענבר'),say('Індиго','Индиго','Indigo','אינדיגו')]
export const roomType=(space:Space)=>space.kind==='channel'?say('Канал','Канал','Channel','ערוץ'):
  space.kind==='topic'?say('Тема','Тема','Topic','נושא'):say('Група','Группа','Group','קבוצה')
export const roomDetail=(space:Space)=>roomType(space)+' · '+(space.kind==='channel'?
  say('Підписники','Подписчики','Subscribers','מנויים'):say('Учасники','Участники','Members','חברים'))+' '+space.count
const membersLabel=(kind:string)=>kind==='channel'?say('Підписники','Подписчики','Subscribers','מנויים'):say('Учасники','Участники','Members','משתתפים')
const save=()=>say('Зберегти','Сохранить','Save','שמירה')
const removeName=()=>say('Видалити','Удалить','Remove','הסרה')
const cancel=()=>say('Скасувати','Отменить','Cancel','ביטול')
const inviteLabel=()=>say('Додати учасників','Добавить участников','Add members','הוספת חברים')
export const manageLabel=()=>say('Про чат','О чате','Chat info','פרטי הצ׳אט')
const endpoint=team+'spaces'
const sync=()=>{notifyInbox();refresh()}
type Open=(to?:ChatTarget)=>void

function Directory({rows,choose,selected,peers}:{rows:Conversation[];choose:(r:Conversation)=>void;selected?:string[];peers:boolean}){
  const [q,search]=useState('')
  const list=rows.filter(r=>(!peers||'peer' in r.to)&&display(r).toLowerCase().includes(q.toLowerCase().trim()))
  const find=peers?say('Знайти колегу','Найти коллегу','Find a teammate','חיפוש עמית'):say('Знайти чат','Найти чат','Find chat','חיפוש צ׳אט')
  return <section className="yc-directory">
    <label className="yc-search"><Search size={16}/><input type="search" value={q} placeholder={find} aria-label={find} onChange={e=>search(e.target.value)}/></label>
    {!!selected?.length&&<div className="yc-picked">{rows.filter(r=>selected.includes(chatTarget(r.to))).map(r=>
      <button key={chatTarget(r.to)} type="button" onClick={()=>choose(r)}><bdi>{display(r)}</bdi><X size={13}/></button>)}</div>}
    <div className="yc-people">{list.map(r=>{
      const key=chatTarget(r.to),checked=selected?.includes(key)
      return <button type="button" key={key} data-select-chat={key} aria-pressed={checked} onClick={()=>choose(r)}>
        <Avatar row={r}/><bdi>{display(r)}</bdi>{selected?<i>{checked&&<Check size={16}/>}</i>:<ChevronRight size={16}/>}
      </button>
    })}
    {!list.length&&<p>{say('Збігів немає','Совпадений нет','No results','אין תוצאות')}</p>}</div>
  </section>
}
function Design({title,set,description,describe,accent,pick,kind}:{title:string;set:(value:string)=>void;description:string;describe:(value:string)=>void;
  accent:Accent;pick:(a:Accent)=>void;kind:Space['kind']|'folder'}){
  const Icon=icons[kind]
  return <>
    <div className="yc-design">
      <i className="im-avatar" data-accent={accent}><Icon size={26}/></i>
      <label>{say('Назва','Название','Name','שם')}<input name="title" maxLength={kind==='folder'?40:64} value={title}
        placeholder={titleFor(kind)} onChange={e=>set(e.target.value)} required autoComplete="off"/></label>
    </div>
    {kind!=='folder'&&<>
      <div className="yc-shades">{accents.map((a,i)=><button key={a} type="button" data-accent={a} title={shades()[i]} aria-label={shades()[i]}
        aria-pressed={accent===a} onClick={()=>pick(a)}>{accent===a&&<Check size={16}/>}</button>)}</div>
      <label>{say('Опис','Описание','Description','תיאור')}<input name="description" value={description} maxLength={360}
        placeholder={say('Для чого цей чат','Для чего этот чат','What this chat is for','מטרת הצ׳אט')} onChange={e=>describe(e.target.value)}/></label>
    </>}
  </>
}
type Flow=Space['kind']|'folder'|'invite'|'edit'
export function NewChat({close,open,initial,space,info,folder}:{close:()=>void;open:Open;initial?:Flow;space?:Space;info?:RoomInfo;folder?:ChatFolder}){
  const [mode,step]=useState(initial)
  const [id]=useState(()=>crypto.randomUUID())
  const [title,set]=useState(folder?.title??(mode==='edit'?space?.title:undefined)??'')
  const [description,describe]=useState(mode==='edit'?space?.description??'':'')
  const [accent,pick]=useState<Accent>(space?.accent??'violet')
  const [writers,limit]=useState(space?.writers==='admins')
  const [selection,select]=useState<string[]>(folder?.targets??[])
  const [removing,remove]=useState(false)
  const contacts=mode!=='topic'&&mode!=='edit'
  const directory=useLoad<DialogList>(contacts?chats+'?limit=400':null)
  const rows=(directory.data?.rows??[]).filter(r=>!info?.members.some(m=>'peer' in r.to&&r.to.peer===m.peer))
  const picked=rows.filter(r=>selection.includes(chatTarget(r.to))).map(r=>r.to)
  const toggle=(row:Conversation)=>{
    const key=chatTarget(row.to)
    select(old=>old.includes(key)?old.filter(s=>s!==key):[...old,key])
  }
  const kind=mode==='edit'||mode==='invite'?space!.kind:mode
  const action=useAction(sync)
  const settings={title:title.trim(),description:description.trim(),accent}
  const head=space?{room:space.id,revision:space.revision}:undefined
  const apply=()=>action.run(async()=>{
    if(mode==='folder'){
      await send(team+'folders',removing?{id:folder!.id,revision:folder!.revision,action:'remove'}:
        {action:'save',id:folder?.id??id,revision:folder?.revision??0,title,targets:picked})
      close()
      return
    }
    const payload=mode==='edit'?{...head,action:'edit',...settings,writers:writers?'admins':'all'}:mode==='invite'?
      {...head,action:'invite',members:picked}:mode==='topic'?{...head,id,action:'topic',...settings}:
      {...settings,id,action:'create',kind,members:picked}
    const {room}=await send<{room:SpaceId}>(endpoint,payload)
    close()
    if(mode!=='edit'&&mode!=='invite')open({room})
  })
  const name=mode==='edit'||folder?say('Редагувати','Изменить','Edit','עריכה'):mode==='invite'?inviteLabel():
    mode?titleFor(mode):say('Новий чат','Новый чат','New chat','צ׳אט חדש')
  return <Modal key={mode??'new'} title={name} onClose={close} busy={action.busy}>
    <div className="yc-panel">
      {!!mode&&!initial&&<button type="button" className="ym-link" onClick={()=>{step(undefined);select([]);set('');describe('');action.clear()}}>
        <ArrowLeft size={15}/>{say('Назад','Назад','Back','חזרה')}</button>}
      {!mode?<><div className="yc-launch">{(['group','channel','folder'] as const).map(k=>{
        const Icon=icons[k]
        return <button key={k} type="button" data-create-space={k} onClick={()=>step(k)}>
          <Icon size={20}/><span>{titleFor(k)}</span></button>
      })}</div>
        <State query={directory}/>
        {directory.data&&<Directory rows={rows} peers choose={r=>{close();open(r.to)}}/>}
      </>:<form className="yc-editor" onSubmit={e=>{e.preventDefault();void apply()}}>
        {kind&&mode!=='invite'&&<Design {...{title,set,description,describe,accent,pick,kind}}/>}
        {mode==='edit'&&kind!=='channel'&&<label className="yc-toggle"><input type="checkbox" checked={writers} onChange={e=>limit(e.target.checked)}/>
          {say('Пишуть лише адміністратори','Пишут только администраторы','Only admins can post','רק מנהלים יכולים לפרסם')}</label>}
        {contacts&&<>
          <p className="yc-sub">{mode==='folder'?say('Папку бачите тільки ви.','Папку видите только вы.','Only you can see this folder.','רק לך יש גישה לתיקייה.'):
            kind==='channel'?say('Публікують адміністратори. Підписники бачать усі дописи й можуть реагувати.',
              'Публикуют администраторы. Подписчики видят все записи и могут реагировать.',
              'Admins publish. Subscribers can read all posts and react.','מנהלים מפרסמים. מנויים יכולים לקרוא ולהגיב לכל הפוסטים.'):
            say('Доступ лише за запрошенням. Учасникам буде видно всю історію чату.',
              'Доступ по приглашению. Участники увидят всю историю чата.',
              'Invite only. Members can see the full chat history.','בהזמנה בלבד. כל היסטוריית הצ׳אט גלויה לחברים.')}</p>
          <State query={directory}/>
          {directory.data&&<Directory rows={rows} selected={selection} peers={mode!=='folder'} choose={toggle}/>}
        </>}
        {mode==='topic'&&<p className="yc-sub">{say('Тему бачать усі учасники групи','Тема доступна всем участникам группы',
          'Visible to everyone in the group','גלוי לכל חברי הקבוצה')} · <bdi>{space!.title}</bdi></p>}
        {action.feedback}
        <div className="yc-bottom">
          {folder&&<button type="button" className="ym-btn im-danger" onClick={()=>remove(!removing)}>{removing?cancel():removeName()}</button>}
          <button type="submit" className={'ym-btn '+(removing?'im-danger':'ym-primary')} disabled={action.busy||!removing&&(
            mode!=='invite'&&!title.trim()||((mode==='folder'||mode==='invite')&&!picked.length)||contacts&&!directory.data)}>
            {removing?<><Trash2 size={15}/>{say('Видалити папку','Удалить папку','Remove folder','מחיקת התיקייה')}</>:
              <><Check size={16}/>{mode==='invite'?inviteLabel():folder||mode==='edit'?save():say('Створити','Создать','Create','יצירה')}</>}
          </button>
        </div>
      </form>}
    </div>
  </Modal>
}

type Confirm={action:'leave'|'close'|'role'|'remove';target?:{peer:string;revision:number};role?:RosterMember['role'];name:string;detail:string}
export function SpaceInfo({room,close,open}:{room:SpaceId;close:()=>void;open:Open}){
  const [mode,step]=useState<Flow>(),[pending,ask]=useState<Confirm>()
  const query=useLoad<RoomInfo>(endpoint+'?room='+room,9000)
  const action=useAction(sync)
  useInboxRefresh(query.revalidate)
  const data=query.data,s=data?.space
  if(!data||!s)return <Modal title={manageLabel()} onClose={close}><State query={query}/></Modal>
  const root=s.parent??room
  const visit=(id:SpaceId)=>{close();open({room:id})}
  const change=(p:Confirm)=>action.run(async()=>{
    await send(endpoint,{action:p.action,room,revision:s.revision,target:p.target,role:p.role})
    ask(undefined)
    if(p.action==='leave'||p.action==='close'){close();open(s.parent?{room:s.parent}:undefined)}
  })
  const manager=canManage(s),creator=s.role==='creator'
  const Icon=icons[s.kind]
  if(mode&&manager)return <NewChat space={s} info={data} initial={mode} open={open}
    close={()=>{step(undefined);query.revalidate()}}/>
  const end=creator||s.kind==='topic'?say('Закрити для всіх','Закрыть для всех','Close for everyone','סגירה לכולם'):
    say('Вийти з чату','Покинуть чат','Leave chat','יציאה מהצ׳אט')
  const memberAction=(m:RosterMember,role?:RosterMember['role'])=>{
    const name=role==='creator'?say('Передати керування','Передать управление','Transfer ownership','העברת בעלות'):
      role==='admin'?say('Зробити адміністратором','Сделать администратором','Make admin','מינוי למנהל'):
      role==='member'?say('Зняти права адміністратора','Снять права администратора','Remove admin rights','הסרת הרשאות ניהול'):removeName()
    return <button key={role??'kick'} className="ym-link" type="button" onClick={()=>ask({name,detail:pretty(m.label),
      action:role?'role':'remove',role,target:{peer:m.peer,revision:m.revision}})}>{name}</button>
  }
  return <Modal title={manageLabel()} busy={action.busy} onClose={close}>
    <div className="yc-panel">
      <section className="yc-design">
        <i className="im-avatar" data-accent={s.accent}><Icon size={28}/></i>
        <div><strong><bdi>{s.title}</bdi></strong><p className="yc-sub">{roomDetail(s)}</p></div>
        {manager&&<button type="button" className="ym-icon" aria-label={say('Редагувати','Изменить','Edit','עריכה')} onClick={()=>step('edit')}><Pencil size={17}/></button>}
      </section>
      {s.description&&<p dir="auto">{s.description}</p>}
      {pending?<div className="yc-prompt">
        <Info size={18}/><strong>{pending.name} · <bdi>{pending.detail}</bdi></strong>
        {pending.action==='close'&&<p>{say('Чат та його теми стануть недоступними всім учасникам.',
          'Чат и его темы станут недоступны всем участникам.','The chat and its topics will be unavailable to all members.','הצ׳אט והנושאים שלו לא יהיו זמינים לאף חבר.')}</p>}
        {action.feedback}
        <div className="yc-bottom">
          <button type="button" className="ym-btn" onClick={()=>ask(undefined)}>{cancel()}</button>
          <button type="button" className="ym-btn ym-primary" data-confirm-space onClick={()=>void change(pending)} disabled={action.busy}>
            {say('Підтвердити','Подтвердить','Confirm','אישור')}</button>
        </div>
      </div>:<>
        {s.kind!=='channel'&&<div className="yc-topics">
          {s.parent&&<button className="ym-btn" type="button" onClick={()=>visit(root)}><ArrowLeft size={15}/>
            {say('До групи','В группу','Back to group','חזרה לקבוצה')}</button>}
          {data.topics.map(topic=><button className="ym-btn" key={topic.id} type="button" aria-pressed={topic.id===room} onClick={()=>visit(topic.id)}>
            <Hash size={15}/><bdi>{topic.title}</bdi></button>)}
          {manager&&!s.parent&&<button className="ym-btn" type="button" onClick={()=>step('topic')} data-create-space="topic">
            <MessageSquarePlus size={15}/>{titleFor('topic')}</button>}
        </div>}
        {manager&&!s.parent&&<button type="button" className="ym-btn yc-add" onClick={()=>step('invite')}>
          <UserPlus size={17}/>{inviteLabel()}</button>}
        {!s.parent&&<div className="yc-roster">
          <strong>{membersLabel(s.kind)}</strong>
          {data.members.map(m=>{
            const btns=manager&&!m.me&&m.role!=='creator'&&(creator||m.role!=='admin')
            const label=<><i>{m.role==='creator'?<Crown size={15}/>:m.role==='admin'?<ShieldCheck size={16}/>:pretty(m.label).slice(0,1).toUpperCase()}</i>
              <bdi>{pretty(m.label)}</bdi>
              <small>{m.role==='creator'?say('Власник','Владелец','Owner','בעלים'):
                m.role==='admin'?say('Адмін','Админ','Admin','מנהל'):m.me?say('Ви','Вы','You','אני'):''}</small>
              {btns&&<ChevronRight size={15}/>}</>
            return btns?<details key={m.peer}>
              <summary>{label}</summary>
              <div>
                {creator&&[memberAction(m,m.role==='admin'?'member':'admin'),memberAction(m,'creator')]}
                {memberAction(m)}
              </div>
            </details>:<div key={m.peer} className="yc-item">{label}</div>
          })}
        </div>}
        {action.feedback}
        {(!s.parent||manager)&&<button className="ym-btn im-danger" type="button" onClick={()=>ask({
          action:creator||s.parent?'close':'leave',name:end,detail:s.title})}><LogOut size={16}/>{end}</button>}
      </>}
    </div>
  </Modal>
}
