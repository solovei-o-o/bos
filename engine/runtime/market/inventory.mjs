import {privateConnectors} from './private.mjs'
import {forms,inspectService,serviceTag} from './services.mjs'
import {foundations,fullPackages,resolveSelection,packageChanges,selection} from '../core.mjs'
import {resolveSiteActor,authorizeConnectorChange} from '../core.mjs'
import {logOperation} from '../suite.mjs'

// Persist the resolved allow-list. A newly released app is not silently
// enrolled in an office whose owner previously chose a custom inventory.
export function normalized(input){
  try{
    const {apps,connectors}=resolveSelection(input)
    return selection([],apps,connectors)
  }catch{throw Object.assign(Error('Invalid bOS package selection'),{safe:true})}
}

export function makeInventory(c){
  let last,active,apps,routes=new Map()
  function marker(id){
    const target=routes.get(id)
    return target&&target.host+'@'+target.ipv4
  }
  function state(){
    if(!active||last!==c.packages){
      active=resolveSelection(c.packages===undefined?fullPackages():c.packages)
      last=c.packages
      apps=Object.freeze([...foundations,...active.apps])
    }
    return active
  }
  return {
    forms,
    loadPrivate:file=>{routes=privateConnectors(file)},
    internal:id=>routes.has(id),
    prepare:(id,fields)=>routes.has(id)?{...fields,privateRoute:marker(id)}:fields,
    serviceTag(env,id,value){
      if(value&&value.privateRoute===marker(id))return serviceTag(env,id,value)
    },
    inspectService(id,value,fetcher){
      const {privateRoute,...fields}=value
      if(privateRoute!==marker(id))return null
      return inspectService(id,fields,fetcher,routes.get(id))
    },
    state,apps:()=>{state();return apps},
    allows:id=>{state();return apps.includes(id)},
    catalog:()=>state().connectors,
    binding:id=>Object.hasOwn(c.serviceBindings??{},id)?c.serviceBindings[id]:undefined,
  }
}

const deny=(status,code)=>Response.json({code},{status,headers:{'Cache-Control':'private, no-store'}})
export async function officePackages(req,instance){
  const {env,inventory,settings}=instance
  const actor=await resolveSiteActor(req,env)
  await actor.validate(env.DB)
  if(actor.appRole!=='owner'||actor.mobileGrant)return deny(403,'owner_required')
  if(new URL(req.url).search)return deny(400,'invalid_query')
  const db=env.DB.handle
  const view=()=>Response.json({revision:settings.revision(),installed:inventory.state(),
    linked:inventory.catalog().filter(id=>!!inventory.binding(id))},{headers:{'Cache-Control':'private, no-store'}})
  if(req.method==='GET')return view()
  if(req.method!=='POST')return deny(405,'unsupported_method')
  const body=await req.json().catch(()=>null)
  if(!body||typeof body.password!=='string'||body.password.length>128||typeof body.revision!=='string'||
     !body.packages||Object.keys(body).length!==3)return deny(422,'invalid_package')
  if(body.revision!==settings.revision())return deny(409,'stale_settings')
  let next
  try{next=resolveSelection(body.packages)}catch{return deny(422,'invalid_package')}
  const diff=packageChanges(inventory.state(),next)
  const credential=()=>db.prepare("SELECT version,salt,verifier FROM lg_password_credentials WHERE workspace_id=? AND member_id='owner' AND owner_user_id=? AND owner_email=?")
    .get(actor.workspaceId,actor.userId,env.LEADGEN_OWNER_EMAIL)
  const proof=credential()
  if(!proof||!await authorizeConnectorChange(env.DB,body.password,proof))return deny(403,'confirmation_required')
  body.password=''
  await actor.validate(env.DB)
  if(proof.version!==credential()?.version||body.revision!==settings.revision())return deny(409,'stale_settings')
  if(diff.removed.some(id=>!!inventory.binding(id)))return deny(409,'disconnect_first')
  if(!diff.added.length&&!diff.removed.length)return view()
  try{
    const apply=settings.selection(body.packages)
    db.transaction(()=>{
      // This ledger carries allow-listed package IDs only, never provider data.
      for(const id of diff.added)logOperation(db,actor,'bos.install.'+id)
      for(const id of diff.removed)logOperation(db,actor,'bos.uninstall.'+id)
      apply()
    }).immediate()
  }catch(e){if(e?.safe)return deny(409,'stale_settings');throw e}
  return view()
}
