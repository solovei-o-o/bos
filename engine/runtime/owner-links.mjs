import {createECDH,randomBytes} from 'node:crypto'
import {resolveSiteActor,authorizeConnectorChange} from './core.mjs'
import {canCheck,checkInfra,probeTag} from './infrastructure.mjs'
import {logOperation} from './suite.mjs'

// Write-only fields. Even a verified owner has to provide new credentials to
// replace an account. Never combine an old secret with a different endpoint.
const field=(name,label,kind='id',optional=false)=>({name,label,kind,optional})
const secret=(name,label,optional=false)=>field(name,label,'secret',optional)
const file=(name,label,optional=false)=>field(name,label,'json',optional)
const flag=name=>field(name,'','flag',true)
const builtIn={
  google:[field('TEAM_GOOGLE_CLIENT_ID','Client ID'),secret('TEAM_GOOGLE_CLIENT_SECRET','Client secret'),field('TEAM_GOOGLE_DOMAIN','Workspace domain','domain',true)],
  sharedMail:[field('LEADGEN_MS_MAIL_TENANT_ID','Tenant ID'),field('LEADGEN_MS_MAIL_CLIENT_ID','Application ID'),
    secret('LEADGEN_MS_MAIL_CLIENT_SECRET','Client secret')],
  slack:[field('BOS_SLACK_TEAM_ID','Workspace ID'),field('BOS_SLACK_CLIENT_ID','Client ID'),secret('BOS_SLACK_CLIENT_SECRET','Client secret')],
  apple:[field('BOS_APPLE_SERVICE_ID','Services ID'),field('BOS_APPLE_TEAM_ID','Team ID'),field('BOS_APPLE_KEY_ID','Key ID'),
    field('BOS_APPLE_KEY','Private key · .p8','pem')],
  openai:[field('BOS_OPENAI_CLIENT_ID','Client ID'),secret('BOS_OPENAI_CLIENT_SECRET','Client secret',true),
    field('BOS_OPENAI_AUTH_METHOD','OAuth','method',true)],
  model:[field('ASTRA_MODEL','Model ID'),secret('ASTRA_API_KEY','OpenAI API key')],
  wallet:[field('TEAM_REOWN_PROJECT_ID','Reown Project ID')],
  push:[field('TEAM_PUSH','Contact email','contact')],
  watch:[secret('TEAM_TRONGRID_KEY','TronGrid API key')],
  calls:[field('BOS_TURN_URLS','TURN URI · turns:relay.example.org:5349'),secret('BOS_TURN_SECRET','TURN shared secret')],
  whatsapp:[field('LEADGEN_WA_PHONE_ID','Phone number ID'),secret('LEADGEN_WA_ACCESS_TOKEN','Access token'),
    field('LEADGEN_WA_GRAPH_VERSION','Graph API version'),field('LEADGEN_WA_LANGUAGE','Locale · en_US'),
    field('LEADGEN_WA_TEMPLATE','Template', 'id',true),field('LEADGEN_WA_TICKET_TEMPLATE','Ticket template','id',true)],
  phone:[file('LEADGEN_SIP_ROUTES','SIP routes',true),file('LEADGEN_WEBRTC_GATEWAY','WebRTC gateway',true),
    file('LEADGEN_WEBRTC_PROJECT_LINES','WebRTC lines',true)],
  telnyx:[file('LEADGEN_TELNYX','Gateway'),field('LEADGEN_TELNYX_HIDDEN_CALL_IDS','Excluded call IDs','id',true),
    field('LEADGEN_TELNYX_ROUND_ROBIN_USERS','Users','id',true)],
  shift:[file('LEADGEN_SHIFT_PROVIDER_KEYS','Shift sender keys')],
  monitor:[file('LEADGEN_PHONE_MONITOR_KEYS','Telemetry sender keys')],
  recordings:[secret('VOICEMOM_API_KEY','VoiceMOM API key'),secret('VOICEMOM_RECORDINGS_RELAY_TOKEN','Recordings relay token',true)],
  github:[field('BOS_GIT_REPOSITORY','Repository · owner/name'),secret('BOS_GIT_TOKEN','Read-only token')],
  cloudflare:[field('BOS_CF_ACCOUNT','Account ID'),field('BOS_CF_ZONE','Zone ID','id',true),
    field('BOS_CF_WORKER','Worker · name / ID','id',true),field('BOS_CF_D1','D1 · database UUID','id',true),secret('BOS_CF_TOKEN','API token · read only')],
  dynadot:[field('BOS_DYNADOT_DOMAIN','Domain','domain'),secret('BOS_DYNADOT_KEY','API key'),secret('BOS_DYNADOT_SECRET','API secret')],
  browser:[field('BOS_CUSTOM_URLS','Public HTTPS pages')],
  clickup:[file('LEADGEN_CLICKUP_CONFIG','Lists'),flag('BOS_CLICKUP_SYNC')],
  conversions:[file('GARAGE_CONVERSION_ROUTES','Meta / Google Ads',true),file('META_LEAD_ADS_ROUTES','Meta Lead Ads',true),flag('BOS_CONVERSION_DELIVERY')],
  webhooks:[field('LEADGEN_WEBHOOK_HOSTS','hooks.example.com,app.example.org','domain'),flag('BOS_EVENT_DELIVERY')],
}
const returns={google:'/team-auth/google',sharedMail:'/api/core/shared-mail/oauth/callback',slack:'/team-auth/slack',
  apple:'/team-auth/apple',openai:'/team-auth/openai'}
function deny(status,code){
  return Response.json({code},{status})
}
const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
export async function ownerLinks(req,instance){
  const {env,settings,inventory}=instance
  const packages=new Set(inventory?.catalog()??[])
  const catalog={...builtIn,...Object.fromEntries(Array.from(packages,id=>[id,inventory.forms[id]]))}
  const canVerify=id=>packages.has(id)||canCheck(id)
  const tag=id=>packages.has(id)?inventory.serviceTag(env,id,inventory.binding(id)):probeTag(env,id)
  const actor=await resolveSiteActor(req,env)
  await actor.validate(env.DB)
  if(actor.appRole!=='owner'||actor.mobileGrant)return deny(403,'owner_required')
  if(new URL(req.url).search)return deny(400,'invalid_query')
  const lastCheck=id=>{
    if(!canVerify(id))return
    const row=env.DB.handle.prepare('SELECT * FROM bos_link_checks WHERE provider=?').get(id)
    if(row&&row.fingerprint===tag(id)){
      const saved=JSON.parse(row.resources)
      return {at:row.checked_at,...(packages.has(id)?saved:{resources:saved})}
    }
  }
  // ChatGPT seats use anonymized identifiers. An optional Workspace address
  // pins the owner's provider consent without granting a second login.
  const fieldsFor=id=>id==='google'&&env.BOS_SITES_SESSION
    ?[...catalog[id],field('TEAM_GOOGLE_OWNER_EMAIL','Owner Workspace email','id',true)]:catalog[id]
  const view=()=>Response.json({revision:settings.revision(),providers:Object.entries(catalog).map(([id,fields])=>({
    id,internal:packages.has(id)&&inventory.internal(id)||undefined,fields:fieldsFor(id),checked:lastCheck(id),verifiable:canVerify(id),callback:Object.hasOwn(returns,id)?env.LEADGEN_SITE_ORIGIN+returns[id]:null,
    configured:packages.has(id)?!!inventory.binding(id):fields.some(f=>f.kind!=='flag'&&!!env[f.name]&&f.name!=='TEAM_GOOGLE_DOMAIN'),
    automatic:fields.some(f=>f.kind==='flag'&&env[f.name]==='enabled'),
  }))})
  if(req.method==='GET')return view()
  if(req.method!=='POST')return deny(405,'unsupported_method')
  const input=await req.json().catch(()=>null)
  if(!record(input)||Object.keys(input).some(key=>!['id','revision','action','fields','password'].includes(key))||
     typeof input.id!=='string'||!Object.hasOwn(catalog,input.id)||!['save','remove','verify'].includes(input.action)||input.action==='verify'&&!canVerify(input.id)||
     typeof input.password!=='string'||input.password.length>128||!record(input.fields))return deny(422,'invalid_connection')
  if(input.revision!==settings.revision())return deny(409,'stale_settings')
  const db=env.DB.handle
  const credential=()=>env.BOS_STEP_UP?env.BOS_STEP_UP(actor):db.prepare("SELECT version,salt,verifier FROM lg_password_credentials WHERE workspace_id=? AND member_id='owner' AND owner_user_id=? AND owner_email=?")
    .get(actor.workspaceId,actor.userId,env.LEADGEN_OWNER_EMAIL)
  const secret=credential()
  if(!secret||!await authorizeConnectorChange(env.DB,input.password,secret))return deny(403,'confirmation_required')
  input.password=''
  const fields=fieldsFor(input.id),clear=fields.map(f=>f.name),patch={}
  for(const [key,value] of Object.entries(input.fields)){
    const f=fields.find(t=>t.name===key)
    if(input.action!=='save'||!f||typeof value!=='string'||!value.trim()||value.length>=64000||
       (f.kind==='flag'&&value!=='enabled')||(!['pem','json'].includes(f.kind)&&/[\p{Cc}\p{Cs}]/u.test(value)))
      return deny(422,'invalid_connection')
    patch[key]=value.trim()
  }
  if(input.action==='save'&&(fields.some(f=>!f.optional&&!Object.hasOwn(patch,f.name))||
    !fields.some(f=>f.kind!=='flag'&&Object.hasOwn(patch,f.name))))return deny(422,'invalid_connection')
  if(patch.TEAM_GOOGLE_OWNER_EMAIL){
    const email=patch.TEAM_GOOGLE_OWNER_EMAIL.toLowerCase()
    if(!/^[^\s@]{1,64}@[a-z\d.-]+\.[a-z]{2,24}$/.test(email)||email.length>254||
       !patch.TEAM_GOOGLE_DOMAIN||email.split('@')[1]!==patch.TEAM_GOOGLE_DOMAIN)return deny(422,'invalid_connection')
    patch.TEAM_GOOGLE_OWNER_EMAIL=email
  }
  if(input.id==='push'&&input.action==='save'){
    const key=createECDH('prime256v1')
    key.generateKeys()
    const privateKey=key.getPrivateKey().toString('hex').padStart(64,'0')
    patch.TEAM_PUSH=JSON.stringify({publicKey:key.getPublicKey('base64url','uncompressed'),
      privateKey:Buffer.from(privateKey,'hex').toString('base64url'),subject:'mailto:'+patch.TEAM_PUSH,sealKey:randomBytes(32).toString('hex')})
  }
  await actor.validate(env.DB)
  if(credential()?.version!==secret.version||settings.revision()!==input.revision)return deny(409,'stale_settings')
  try{
    const verify=input.action==='verify'
    const addon=packages.has(input.id)
    const binding=addon&&input.action==='save'?inventory.prepare(input.id,patch):null
    const apply=verify?null:addon?settings.binding(input.id,binding):settings.prepare(clear,patch)
    let resources
    if(canVerify(input.id)&&input.action!=='remove'){
      if(verify&&(addon?!inventory.binding(input.id):!clear.some(key=>env[key])))return deny(422,'invalid_connection')
      // Verify an explicit selection without sending unrelated settings, even
      // to a test transport. Recheck authority after network I/O.
      const saved=addon?inventory.binding(input.id):Object.fromEntries(clear.map(key=>[key,env[key]]))
      resources=addon?await inventory.inspectService(input.id,verify?saved:binding,instance.serviceFetch):
        await checkInfra(input.id,verify?saved:patch,instance.infrastructureFetch)
      await actor.validate(env.DB)
      if(credential()?.version!==secret.version||settings.revision()!==input.revision)return deny(409,'stale_settings')
      if(addon?!resources?.metric:!resources?.length){
        db.transaction(()=>{
          if(verify)db.prepare('DELETE FROM bos_link_checks WHERE provider=?').run(input.id)
          logOperation(db,actor,'bos.link.unverified.'+input.id)
        }).immediate()
        return deny(424,'access_unverified')
      }
    }
    db.transaction(()=>{
      // Retain one point of comparison only for the same verified binding.
      // A replacement or removal starts a new history, even for the same ID.
      if(addon&&verify){
        const prev=lastCheck(input.id)
        if(prev?.metric&&prev.metric.kind===resources.metric.kind)
          resources.prior={at:prev.at,metric:prev.metric}
      }
      logOperation(db,actor,'bos.link.'+input.action+'.'+input.id)
      if(apply)apply()
      if(canVerify(input.id)){
        db.prepare('DELETE FROM bos_link_checks WHERE provider=?').run(input.id)
        if(resources)db.prepare('INSERT INTO bos_link_checks VALUES(?,?,?,?)')
          .run(input.id,tag(input.id),new Date().toISOString(),JSON.stringify(resources))
      }
    }).immediate()
  }catch(e){
    if(e?.safe)return deny(422,'invalid_connection')
    throw e
  }
  return view()
}
