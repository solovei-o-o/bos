import type {Language,Job} from './journey.ts'
import type {Score,WindowHours} from './workday.ts'

export type AgendaItem=Pick<Job,'id'|'title'|'day'|'start'|'status'|'revision'>&Score
export type Receipt=AgendaItem&{closed:string;due:string}
export type WorkLog={date:string;completed:number;points:number;onTime:number;items:Receipt[];advice?:DayNote}
export type WorkCounts={open:number;late:number;due:number;active:number;urgent:number;blocked:number;needed:number}
export type DayNote={summary:string;plan:string;tip:string}
export type Review={available:boolean;language:Language|null;revision:number;digest:string;
  state:'none'|'busy'|'failed'|'ready'|'changed';retry:number;at:string|null;auto:boolean;note:DayNote|null}
export type Daily={
  date:string;hours:WindowHours[];slot:WindowHours|null;counts:WorkCounts;history:WorkLog[];focus:AgendaItem[];blocker:AgendaItem|null
  recommendation:DayNote;review:Review
}
// The model sees only this closed set of metrics. Keep identifiers, task text,
// the user's instructions, calendars, messages and source records out.
export type DailyFacts={date:string;language:Language;counts:WorkCounts;workday:boolean
  week:Pick<WorkLog,'completed'|'points'|'onTime'>[]
  queue:{tier:Score['tier'];urgent:boolean;active:boolean;deadline:'overdue'|'today'|'later'}[]}
