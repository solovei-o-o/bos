import type { ReviewSummary } from '../../lib/shift-review'
import { reviewRange } from '../../lib/shift-period'

export const managerTopics=['followUp','missed','leads','notes','sound','inbound'] as const
export type ManagerTopic=typeof managerTopics[number]

// Only aggregate counts and the LA period leave the report. No customer, agent,
// line, desk or campaign text is interpolated into the English draft.
export function managerMessage(data:ReviewSummary,topic:ManagerTopic) {
  const greeting=data.agentId?'Hi!':'Hi team!'
  const range=data.period?reviewRange(data).la:data.day
  const {withoutCall,toCheck,notes}=data.totals
  const issues={
    missed:toCheck===1
      ?'1 caller has a missed call with no callback showing in the CRM.'
      :toCheck+' callers have missed calls with no callback showing in the CRM. Repeat calls to the same desk count once.',
    leads:withoutCall===1
      ?'1 new lead has no outbound call linked to it.'
      :withoutCall+' new leads have no outbound call linked to them.',
    notes:notes===1
      ?'1 lead is missing a comment from the last caller.'
      :notes+' leads are missing comments from the last caller.',
  }
  const reminders={
    missed:'Please check Calls → Missed calls. Did you call back? If you did, please add the outcome in Comments. If anything is still pending, let me know.',
    leads:'Please review the new leads in the CRM and check if anyone has already contacted them. Add the outcome in Comments and flag anything that’s blocking you.',
    notes:'Please leave a comment after every call, even if no one answers. Include the outcome and the next step. If it was voicemail, please say so.',
    sound:'If a call cuts out, please check your headset and microphone, close any extra CRM tabs, and check the line status in Phone. Send me the time in LA and any error message you see. Please keep customer details out of the chat.',
    inbound:'When the incoming call appears, click Answer and allow microphone access if prompted. To review missed calls, go to Calls → Missed calls. Marking a call as seen doesn’t call the customer back.',
    followUp:'Please review the latest calls and leads in the CRM. Add a comment after each attempt, even if there was no answer, and let me know if anything needs my attention.',
  }
  if(!data.telnyx||topic==='sound'||topic==='inbound')return greeting+' '+reminders[topic]
  const counts={missed:toCheck,leads:withoutCall,notes}
  const rows=(['missed','leads','notes'] as const)
    .filter(kind=>counts[kind]>0&&(topic==='followUp'||topic===kind))
    .map(kind=>issues[kind])
  if(!rows.length)return greeting+' '+reminders[topic]
  const next=topic!=='followUp'?reminders[topic]
    :'Please check these in the CRM and add the outcome in Comments, even if there was no answer. Let me know if anything is still pending.'
  return [greeting+' Quick CRM check for '+range+' (LA time).','',...rows.map(row=>'• '+row),'',next].join('\n')
}
