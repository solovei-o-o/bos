import {readPrivate} from './private-records.ts'
import {companyBreak,initialRhythm,preferenceWeek} from '../../lib/rhythm.ts'
import type {Preferences} from '../../lib/guide.ts'
import type {Team} from './access.ts'
import {who} from './astra.ts'
import {readHours} from './scores.ts'

export function defaults():Preferences{return {alias:'',context:'',voice:'kind',rhythm:initialRhythm()}}
export async function planningHours(t:Team){
  const [hours,prefs]=await Promise.all([readHours(t),t.db.prepare(
    'SELECT settings_revision settings,prefs_json prefs FROM lg_astra_guides WHERE workspace_id=? AND member_id=? AND identity=?')
    .bind(t.workspace,t.key,who(t)).first<{settings:number;prefs:string}>()])
  const r=prefs?readPrivate<Preferences>(t,'preferences',prefs.settings,prefs.prefs).rhythm:initialRhythm()
  return {...hours,week:preferenceWeek(r,hours.week),settings:prefs?.settings??0,pause:r.custom?r.pause:companyBreak}
}
