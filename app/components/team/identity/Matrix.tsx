import {useMemo,useState} from 'react'
import {CirclePause,Eye,LockKeyhole,Minus,Monitor,Pencil,ShieldCheck} from 'lucide-react'
import {calculate,features,type Feature,type User} from '../../../lib/identity/access'
import {labels,role,sections,type T,type Catalog} from './labels'
import {Pager} from './controls'

type Column=Feature|'remoteAI'
type View={t:T;users:User[];data:Catalog;pick:(key:string,device?:string)=>void}
const size=14
const columns:Column[]=[...features,'remoteAI']
const symbol=[Minus,Eye,Pencil] as const

// One row per possible sign-in path. An unmanaged browser cannot contribute to
// counts if the account requires proof. Never take the maximum across devices.
export function Matrix({t,users,data,pick}:View){
  const l=labels(t),names={...sections(t),remoteAI:l.fields.remoteAI}
  const [col,focus]=useState<Column>('agents'),[level,show]=useState('all')
  const [cursor,page]=useState(0)
  const people=useMemo(()=>{
    const map=new Map<string,typeof data.devices>()
    for(const seat of data.devices){
      if(seat.status!=='approved')continue
      if(!map.has(seat.member))map.set(seat.member,[])
      map.get(seat.member)!.push(seat)
    }
    const group=new Map<string,string[]>()
    for(const g of data.groups)for(const id of g.members){
      if(!group.has(id))group.set(id,[])
      group.get(id)!.push(g.name)
    }
    return users.flatMap(user=>{
      const devices=map.get(user.id)??[]
      const all=calculate(data,user)
      const choices=devices.map(d=>({d:d.id,label:d.name,e:calculate(data,user,d.id)}))
      if(!devices.length||!all.requiresProof)choices.push({d:'',label:devices.length?
        t('Інші браузери','Другие браузеры','Other browsers','דפדפנים אחרים'):
        t('Без прив’язки','Без привязки','No pairing','ללא שיוך'),e:all})
      return choices.map(({d,label,e})=>{
        const rights={...e.rights,remoteAI:e.fields.includes('remoteAI')&&e.rights.agents===2?2:0}
        const status=e.blocked==='device'?t('Чекає на прив’язку','Ожидает привязки','Requires pairing','נדרש שיוך'):
          e.blocked==='conflict'?t('Способи входу несумісні','Методы входа несовместимы','Sign-in conflict','התנגשות כניסה'):
          e.blocked?l.disabled:''
        return {user,groups:group.get(user.id)??[],d,label,e,rights,status}
      })
    })
  },[users,data,t,l.disabled])
  const filter=(r:typeof people[number])=>level==='blocked'?r.status:!r.status&&
    (level==='yes'?r.rights[col]>0:level==='no'?r.rights[col]===0:level==='work'?r.rights[col]===2:true)
  const matched=level==='all'?people:people.filter(filter)
  const total=new Set(matched.map(row=>row.user.id)).size
  const p=Math.min(cursor,Math.max(0,Math.ceil(matched.length/size)-1))
  const legend=[...l.levels]
  const anyone=t('Усі','Все','All','הכול')
  function choose(f:Column){
    if(f==='remoteAI'||f==='people'||f==='leads')if(level==='work')show('yes')
    focus(f);page(0)
  }
  return <section className="ia-matrix" data-iam-matrix>
    <div className="ep-between">
      <div className="ep-row ia-lookup">
        <select value={col} data-iam-column aria-label={t('Функція','Функция','Function','פעולה')}
          onChange={ev=>choose(ev.target.value as Column)}>
          {columns.map(f=><option value={f} key={f}>{names[f]}</option>)}
        </select>
        <select value={level} data-iam-permission aria-label={l.permissions}
          onChange={ev=>{show(ev.target.value);page(0)}}>
          <option value="all">{anyone}</option>
          <option value="yes">{t('Є доступ','Есть доступ','Allowed','גישה מותרת')}</option>
          {!['people','leads','remoteAI'].includes(col)&&<option value="work">{l.levels[2]}</option>}
          <option value="no">{l.levels[0]}</option>
          <option value="blocked">{t('Вхід недоступний','Вход недоступен','Cannot sign in','הכניסה חסומה')}</option>
        </select>
      </div>
      <div className="ep-row"><span aria-live="polite" className="ia-total" data-iam-matches={total}>
        {l.team} · {total} / {users.length}</span>
        <Pager t={t} page={p} pages={Math.ceil(matched.length/size)} select={page}/>
      </div>
    </div>
    <div className="ep-row ia-legend">{symbol.map((Mark,i)=><small key={i}>
      <span className="ia-mark" data-right={i}><Mark size={14}/></span>{legend[i]}</small>)}
      <small><ShieldCheck size={15}/>{t('Можна передавати моделі','Можно передавать модели','Model calls allowed','ניתן לפנות למודל')}</small>
    </div>
    {matched.length?<div className="ia-table-room" tabIndex={0} role="region" aria-label={l.permissions}>
      <table>
        <thead><tr>
          <th scope="col">{l.team}</th><th scope="col">{l.browsers}</th>
          {columns.map(f=><th key={f} scope="col" data-focus={col===f}><button type="button" aria-pressed={col===f}
            onClick={()=>choose(f)}>{f==='remoteAI'?t('Зовнішній ШІ','Внешний ИИ','Cloud AI','AI חיצוני'):names[f]}</button></th>)}
        </tr></thead>
        <tbody>
          {matched.slice(p*size,(p+1)*size).map(r=>{
            const {user:u,d,e,status,groups}=r
            const tags=[role(t,u.role),...groups].join(' · ')
            return <tr key={u.id+'/'+d} data-iam-seat={u.id} data-iam-browser={d}>
              <th scope="row"><button type="button" aria-label={u.name+' · '+r.label} onClick={()=>pick(u.id,d)}>
                <strong dir="auto">{u.name}</strong><small title={tags} dir="auto">{tags}</small>
              </button></th>
              <td><button type="button" onClick={()=>pick(u.id,d)}>
                <strong dir="auto">{d&&<Monitor size={13}/>} {r.label}</strong>
                <small>{l.fronts[e.front]}{e.scope==='mine'?' · '+l.mine:''}</small>
              </button></td>
              {status?<td className="ia-denied" colSpan={columns.length}>
                <span>{e.blocked==='device'?<LockKeyhole size={15}/>:<CirclePause size={15}/>}{status}</span>
              </td>:columns.map(f=>{
                const level=r.rights[f],cloud=f==='remoteAI'&&level===2
                const Mark=cloud?ShieldCheck:symbol[level]
                const description=names[f]+' · '+(cloud?t('Дозволено','Разрешено','Allowed','מותר'):legend[level])
                return <td key={f} data-focus={col===f} data-cap={f} data-level={level}>
                  <span className="ia-mark" role="img" data-right={level} title={description} aria-label={description}><Mark size={15}/></span>
                </td>
              })}
            </tr>
          })}
        </tbody>
      </table>
    </div>:<p>{t('За цими умовами нікого не знайдено.','Никого не найдено.','No matches.','אין תוצאות.')}</p>}
    <small>{t('Натисніть ім’я або браузер, щоб пояснити доступ. У процесах діють також ролі Studio.',
      'Выберите имя или браузер для пояснения. В процессах также действуют роли Studio.',
      'Choose a name or browser to see the rules. Studio roles also apply within a process.',
      'יש לבחור שם או דפדפן להצגת הכללים. בתהליכים חלים גם תפקידי Studio.')}</small>
  </section>
}
