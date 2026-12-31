import type { Config } from './telnyx-gateway.ts'
import { telnyxMediaProof } from './telnyx-gateway.ts'

// Keep phone syntax in sync with phoneNumber() used by lead playback. The lead
// and desk ids are mandatory even when a phone is shared by several contacts.
const digits="replace(replace(replace(replace(replace(replace(trim(l.phone),'+',''),'(',''),')',''),'-',''),'.',''),' ','')"
const currentPhone=`CASE WHEN trim(l.phone) NOT GLOB '*[^+0-9(). -]*'
  AND (length(${digits})=10 OR length(${digits})=11 AND substr(${digits},1,1)='1')
  AND substr(${digits},-10,1) BETWEEN '2' AND '9'
  THEN '+1'||substr(${digits},-10) END`
const mom=`EXISTS(SELECT 1 FROM lg_shift_outbound_attempts v
  JOIN lg_agent_shift_calls a ON a.workspace_id=v.workspace_id AND a.call_id=v.call_id AND a.user_id=v.user_id
    AND a.project_id=v.project_id AND a.direction='outbound'
  WHERE v.workspace_id=l.workspace_id AND v.project_id=l.project_id AND v.lead_id=l.id
    AND v.phone=${currentPhone} AND v.checked_final=1 AND v.provider_call_id IS NOT NULL AND a.verified_answered=1)`

// This is an evidence filter. Never query a provider or mint playback tickets
// while listing leads. A verified VoiceMOM answer alone does not prove playable audio.
export function mediaFilter(kind:'with'|'without'|'telnyx'|'voicemom',config:Config|null) {
  const values:string[]=[]
  const clauses:string[]=[]
  if(config&&kind!=='voicemom'){
    clauses.push(`EXISTS(SELECT 1 FROM lg_telnyx_calls c
      WHERE c.workspace_id=l.workspace_id AND c.provider_id=? AND c.project_id=l.project_id AND c.lead_id=l.id
        AND c.remote_number=${currentPhone} AND ${telnyxMediaProof})`)
    values.push(config.providerId, JSON.stringify(config.hiddenCallIds))
  }
  if(kind!=='telnyx')clauses.push(mom)
  const match=clauses.length?clauses.join(' OR '):'0'
  return {sql:`(l.is_test=0 AND ${kind==='without'?'NOT ':''}(${match}))`,values}
}
