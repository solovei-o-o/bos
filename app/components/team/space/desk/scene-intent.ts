import {queryOf,type Query} from '../../../../lib/discovery'
import {clientName} from '../../../../lib/frontier'
import type {words} from '../../../../lib/journey'
import {localClients,type LocalClient} from './route'

export type SceneShortcut='level'|'settings'|'rewards'|'agents'
export type Visit=(kind:SceneShortcut,client?:LocalClient)=>void
type Place={kind:SceneShortcut;label:string;client?:LocalClient}

const titles={
  agents:['Агенти в 3D','Агенты в 3D','Agents in 3D','סוכנים בתלת־ממד'],
  rewards:['Місії та нагороди','Миссии и награды','Missions and rewards','משימות ופרסים'],
  level:['Рівень і здібності','Уровень и способности','Level and skills','רמה ויכולות'],
  settings:['Вигляд і звуки','Вид и звуки','Appearance and sound','תצוגה ושמע']
} as const
const names=new Map((Object.keys(titles) as SceneShortcut[]).flatMap(kind=>titles[kind].map(label=>[queryOf(label).input,kind] as const)))

// Presentation requests only. A visit never creates a grant, starts a client,
// sends a prompt, or changes the character. Multiple client names are ambiguous.
export function sceneIntent(q:Query,w:ReturnType<typeof words>,guided:boolean):Place|undefined{
  const visit=(kind:SceneShortcut)=>{
    const [uk,ru,en,he]=titles[kind]
    return {kind,label:w(uk,ru,en,he)}
  }
  const named=names.get(q.input)
  if(named)return visit(named)
  const all=(...tokens:string[])=>q.terms.every(t=>tokens.includes(t))
  const clients=guided?localClients.filter(c=>q.has(c)):[]
  if(clients.length===1){
    const client=clients[0]
    if(all(client,'agent','self','mcp',...(client==='qwencode'?['code']:[])))
      return {kind:'agents',client,label:clientName[client]}
  }
  if(q.has('agent')&&(!guided||!q.has('connector'))&&all('agent','space','mcp','self','connector'))
    return visit('agents')
  if(q.has('rewards')&&all('rewards','progress','self','dot','day','today'))
    return visit('rewards')
  if(q.has('progress')&&!/(?:^| )(?:xp|хр)(?: |$)/u.test(q.input)&&all('progress','self','dot'))
    return visit('level')
  if(q.has('appearance')&&all('appearance','connector','space','self'))
    return visit('settings')
}
