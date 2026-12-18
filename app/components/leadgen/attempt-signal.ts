import { attemptSignalPath,safeSignalReason,type SignalStage } from '../../lib/shift-review'
import { api,jsonBody } from '../api'

/** Fire and forget. Neither failures nor diagnostic requests may gate a real dial. */
export function attemptSignal(projectId:string|undefined,id:string,stage:SignalStage,code?:string) {
  const reason=stage==='blocked'?safeSignalReason(code):undefined
  if(!projectId)return
  void api(attemptSignalPath,{method:'POST',keepalive:true,...jsonBody({projectId,id,stage,reason})}).catch(()=>{})
}
