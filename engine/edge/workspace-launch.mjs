import {privateJson} from '../runtime/private-response.mjs'
import {deny} from './bridge.mjs'
import {workspaceKit,pluginFor} from './workspace-plugin.mjs'
import {workspaceVersion} from '../../app/lib/workspace-version.mjs'
import {installPlan} from '../../app/lib/openai-catalog.mjs'
import {automatic} from './installation.mjs'

export const setupPath='/api/bos/workspace-config'
export async function launch(req,msg,principal,env,bound){
  if(msg.method!=='POST'||msg.origin!==env.BOS_PUBLIC_URL||msg.host!==env.BOS_MACHINE_ORIGIN&&bound)return deny(403)
  const d=await req.json().catch(()=>null)
  if(!d||typeof d!=='object'||Object.keys(d).length!==1||!['status','kit'].includes(d.op))return deny(400)
  const owner=principal.p.role==='owner'
  if(d.op==='kit'&&!owner)return deny(403)
  if(d.op==='kit'&&!bound)return deny(409)
  if(d.op==='kit'){
    const files=workspaceKit(msg.company,env.BOS_PUBLIC_URL,env.BOS_MACHINE_ORIGIN)
    return privateJson({version:workspaceVersion,files})
  }
  const plan=installPlan()
  return privateJson({version:workspaceVersion,mode:bound?automatic(env)?'first-owner':'pinned':'disabled',
    signed:true,dot:bound,owner,origin:env.BOS_PUBLIC_URL,
    ...(owner?{server:pluginFor(env.BOS_PUBLIC_URL),vendor:{developer:plan.developer,observed:plan.observed,candidates:plan.standard.length,
      setup:plan.prerequisites,review:plan.availability}}:{})})
}
