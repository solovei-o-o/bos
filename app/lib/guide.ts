import type {Week,WindowHours,Score} from './workday.ts'
import type {currentRhythm,Rhythm} from './rhythm.ts'

export const voices=['kind','concise','silent'] as const
export const moods=['upbeat','balanced','weary','blue','skipMood'] as const
export const approaches=['keyFirst','easyStart','deepWork','nothing'] as const
export type Mood=typeof moods[number]
export type Approach=typeof approaches[number]
export type Preferences={alias:string;context:string;voice:typeof voices[number];rhythm:Rhythm}
export type StartStage='welcome'|'updates'|'impact'|'plan'|'preview'|'live'
export type PlanPick={id:string;revision:number}
export type DailyJournal={
  stage:StartStage;mood:Mood;approach:Approach;wish:string;wishDone:boolean;first:string|null
  recapSince?:string;order:PlanPick[];mode:'manual'|'on'|'paused';driving:string|null;started:number|null
}
export type GuideNews={since:string;through:string;first:boolean;items:{
  kind:'chat'|'task'|'meeting'|'direction';label:string;room?:string;source?:string;at:string;id?:string;day?:string
}[];messages:number;jobs:number;meetings:number;direction:boolean}
export type Contribution={goal:{title:string;outcome:string}|null
  completed:number;linked:number;target:number;onTime:number;xp:number;weeklyLinked:number;nextId:string|null
  results:{title:string;evidence:string;linked:number;at:string;id:string;day:string;points:number}[]
  sprint:{title:string;done:number;total:number;mine:number;share:number}|null}
export type GuidedTask=Score&PlanPick&{
  title:string;day:string;start:string;status:string;step:string|null
  protected:number;report:number;company:number;sprint:string|null;time:number
}
export type PublicJournal=Omit<DailyJournal,'order'|'driving'|'started'|'recapSince'>
export type GuideSignal='idle'|'review'|'personal'|'rest'|'complete'|'paused'|'press'|'busy'|'stale'|'ready'|'follow'|'focus'|'break'|'blocked'
export type Guide={
  day:string;revision:number;settings:number;officialRevision:number;official:Week;rhythm:ReturnType<typeof currentRhythm>
  preferences:Preferences;setup:boolean;summary:GuideNews;impact:Contribution;state:PublicJournal
  choices:GuidedTask[];route:GuidedTask[];next:GuidedTask|null;signal:GuideSignal;done:number;minutes:number;slot:WindowHours|null
  risk:number;proof:string;remaining:number;gentle:boolean;total:number;pilotName:string
}
export type PromptData={mood:Mood;approach:Approach;wish:string;first:string|null}
export const defaultJournal=():DailyJournal=>({stage:'updates',mood:'skipMood',approach:'keyFirst',wish:'',first:null,wishDone:false,
  order:[],mode:'manual',driving:null,started:null})
// Only an explicit match can break a tie. Free text stays private and
// can never become an executable instruction or a public task title.
export function proposal(jobs:GuidedTask[],p:PromptData,context=''){
  if(p.approach==='nothing')return []
  const hard=p.approach==='deepWork',easy=p.approach==='easyStart'
  const words=new Set((context+' '+p.wish).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu))
  const related=(j:GuidedTask)=>Number(j.title.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)?.some(w=>words.has(w))??false)
  const queue=jobs.filter(j=>j.status==='active'||j.status==='planned')
  // A consciously chosen task is allowed to lead. Keep other commitments
  // visible and protect the next place for an urgent or due assignment.
  const first=queue.find(j=>j.id===p.first)
  const rest=queue.filter(j=>j!==first).sort((a,b)=>b.urgent-a.urgent||a.time-b.time||
    (easy?a.points-b.points:hard?b.points-a.points:0)||b.company-a.company||related(b)-related(a)||
    Number(b.status==='active')-Number(a.status==='active')||a.day.localeCompare(b.day))
  const count=p.mood==='blue'||p.mood==='weary'||easy?2:3
  return [...first?[first]:[],...rest].slice(0,count)
}
export const stepMinutes=(job:GuidedTask,p:PromptData)=>p.approach==='easyStart'||p.mood==='weary'||p.mood==='blue'?15:
  job.tier==='complex'?45:job.tier==='routine'?15:25
