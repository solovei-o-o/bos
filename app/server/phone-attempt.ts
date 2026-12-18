import {createHash} from 'node:crypto'

// Keep the wire format used by idempotent dial requests and by the CDR repair job identical.
export function dialFingerprint(requestId:string,phone:string,mode:'browser'|'softphone'|'auto',
  domain:string,gateway:string|undefined,extension:string|null) {
  const route=JSON.stringify([mode,domain,gateway,extension])
  return createHash('sha256').update(JSON.stringify([requestId,phone,route])).digest('hex')
}

export function matchesVoiceMomAttempt(row:{request_id:string;operator_id:string;phone:string;extension:string;payload_hash:string},
  gateway?:string) {
  const {request_id:id,phone,extension,payload_hash:hash}=row
  if(!id.startsWith('phone:'+row.operator_id+':'))return false
  // Old dials signed only the request ID. Never reuse that format for a new authorization.
  if(hash===createHash('sha256').update(id).digest('hex'))return true
  for(const mode of ['browser','softphone'] as const) {
    if(hash===dialFingerprint(id,phone,mode,'192.0.2.83',undefined,extension))return true
    if(gateway&&hash===dialFingerprint(id,phone,mode,'192.0.2.83',gateway,extension))return true
  }
  return false
}
