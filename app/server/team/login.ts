import {beginFederated,enabled,finishFederated} from './login-keys/oidc.ts'
import {authenticateKey,begin,share,finish as keyFinish} from './login-keys/webauthn.ts'
import {supported} from './login-keys/keys.ts'
import {startSlack,finishSlack} from './slack/grant.ts'
import {fullWorkspace} from '../../lib/team-roles.ts';
import {createHash,randomBytes} from 'node:crypto';
import { z } from 'zod';
import { validTab } from '../../lib/tab-session.ts';
import { resolveSiteActor } from '../accounts.ts';
import { authorizeMutation, boundMutationBody, deniedResponse, privateHeaders, readNativeSiteIdentity } from '../identity.ts';
import { domain, fail, forbidden, input, json, memberKey, sha, type TeamEnv } from './access.ts';
import { exchange, googleActor, googleConfigured, googleScopes, grantsConfigured, saveGrant, verifyGoogle, type Purpose } from './google.ts';
import {finishLink,linkProof} from './external-accounts.ts';
import { cookie, cookieValue, openSession, teamCookie } from './session.ts';

const random=()=>randomBytes(32).toString('base64url');
const start='/api/team/auth/start', googleReturn='/team-auth/google', nativeReturn='/team-auth/chatgpt', finish='/team-auth/finish';
const options='/api/team/auth/options';
const stateName=(state:string)=>'__Host-yud-'+state.slice(0,16);
function nativeSite(env:TeamEnv){
  const url=URL.parse(env.TEAM_CHATGPT_SITE??'');
  return url?.protocol==='https:' && url.hostname.endsWith('.chatgpt.site') && url.origin===env.TEAM_CHATGPT_SITE &&
    url.origin===env.LEADGEN_SITE_ORIGIN?url.origin:null;
}
const redirect=(path:string,headers:string[]=[])=>{
  const h=new Headers({...privateHeaders,Location:path,'Referrer-Policy':'no-referrer'});
  for(const value of headers)h.append('Set-Cookie',value);
  return new Response(null,{status:303,headers:h});
};
const config=z.object({provider:z.enum(['google','chatgpt']),purpose:z.enum(['login','link','calendar','mirror','mail','directory','docs']),
  tab:z.string().refine(s=>!s||validTab(s))}).strict();
type Flow={state:string;origin:string;tab:string;browser:string;provider:'google'|'chatgpt';purpose:Purpose|'link';member_id:string|null;
  session:string|null;nonce:string;verifier:string;email:string|null;subject:string|null;handoff:string|null};

export async function loginEntry(request:Request,env:TeamEnv){
  const {pathname,origin}=new URL(request.url);
  if(pathname===begin||pathname===share||pathname===keyFinish)return authenticateKey(request,env)
  if(pathname!==start&&pathname!==options)return null;
  if(pathname===options){
    if(request.method!=='GET')throw fail(405,'method','Потрібен GET.');
    return json({...enabled(env,new URL(request.url)),google:!!env.DB&&googleConfigured(env),chatgpt:!!env.DB&&!!nativeSite(env),...supported(env,new URL(request.url))?{passkey:true}:null});
  }
  if(request.method!=='POST')throw fail(405,'method','Потрібен POST.');
  if(!env.DB)throw fail(503,'sso_setup','Сховище облікових записів не під’єднане.');
  authorizeMutation(request,env);
  const p=await input(await boundMutationBody(request,2048),z.union([config,z.object({provider:z.enum(['apple','openai']),purpose:z.enum(['link','login']),tab:z.string().refine(s=>!s||validTab(s))}).strict(),z.object({
    provider:z.literal('slack'),purpose:z.literal('messages'),tab:z.string().refine(s=>!s||validTab(s))}).strict()]));
  if(env.BOS_SITES_SESSION&&!(p.provider==='slack'&&p.purpose==='messages'||p.provider==='google'&&!['login','link'].includes(p.purpose)))throw forbidden();
  if(p.provider==='slack')return startSlack(request,env,p.tab)
  if(p.provider==='apple'||p.provider==='openai')return beginFederated(request,env,p.provider,p.purpose,p.tab)
  const db=env.DB;
  const site=nativeSite(env);
  if(p.provider==='chatgpt'&&(!site||!['login','link'].includes(p.purpose))||p.provider==='google'&&!googleConfigured(env))
    throw fail(503,'sso_setup','Вхід ще не підключено адміністратором.');
  let member=null,session=null;
  if(p.purpose!=='login'){
    if(p.purpose!=='link'&&!grantsConfigured(env))throw forbidden();
    const user=await resolveSiteActor(request,env);
    if(p.purpose==='directory'&&!fullWorkspace(user)||user.role==='supervisor'&&p.purpose!=='link')throw forbidden();
    const token=env.BOS_SITES_SESSION||cookieValue(request,teamCookie);
    if(!token)throw forbidden();
    member=memberKey(user);session=p.purpose==='link'?await linkProof(db,user,env,token,p.provider):sha(token);
  }
  const state=random(),browser=random(),nonce=random(),verifier=random();
  await db.batch([
    db.prepare('DELETE FROM lg_team_login_state WHERE expires<=?').bind(Date.now()),
    db.prepare(`INSERT INTO lg_team_login_state(state,origin,tab,browser,verifier,nonce,provider,purpose,member_id,session,expires)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`).bind(sha(state),origin,p.tab,sha(browser),verifier,nonce,p.provider,p.purpose,member,session,Date.now()+600000),
  ]);
  let url:string;
  if(p.provider==='chatgpt'){
    url=site+'/signin-with-chatgpt?return_to='+encodeURIComponent(nativeReturn+'?state='+state);
  }else{
    const params=new URLSearchParams({client_id:env.TEAM_GOOGLE_CLIENT_ID!,response_type:'code',state,nonce,
      redirect_uri:origin+googleReturn,scope:['openid','email',...googleScopes(p.purpose==='link'?'login':p.purpose)].join(' '),hd:domain(env),
      code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',
      ...(member&&p.purpose!=='link'?{access_type:'offline',prompt:'consent select_account'}:{prompt:'select_account'})});
    url='https://accounts.google.com/o/oauth2/v2/auth?'+params;
  }
  return Response.json({url},{headers:{...privateHeaders,'Set-Cookie':cookie(stateName(state),browser,600)}});
}

// Called only by the outer Worker, before tab selection strips native headers.
// On a custom domain the single-use challenge returns to the initiating browser.
// Only the canonical Sites gateway may assert ChatGPT identity. Neither a raw
// loopback header nor a custom-domain header can authenticate a user.
type VerifiedLogin={idToken:string;nonce:string;tab:string}
export async function loginCallback(request:Request,env:TeamEnv,
  resolveOther?:(verified:VerifiedLogin,email:string,subject:string,closed:Response)=>Promise<Response|null>){
  const url=new URL(request.url),path=url.pathname;
  if(path==='/team-auth/apple'||path==='/team-auth/openai')return finishFederated(request,env,path.endsWith('apple')?'apple':'openai')
  if(path==='/team-auth/slack')return finishSlack(request,env)
  if(![nativeReturn,googleReturn,finish].includes(path))return null;
  if(request.method!=='GET'||!env.DB)return deniedResponse(forbidden());
  const state=url.searchParams.get('state')||'';
  const db=env.DB;
  if(!/^[\w-]{43}$/.test(state))return deniedResponse(forbidden());
  if(path===nativeReturn){
    if(url.origin!==nativeSite(env))return deniedResponse(forbidden());
    try{
      const identity=readNativeSiteIdentity(request,env);
      const handoff=random();
      const flow=await db.prepare(`UPDATE lg_team_login_state SET subject=?,email=?,handoff=?
        WHERE state=? AND provider='chatgpt' AND expires>? AND handoff IS NULL RETURNING origin`)
        .bind(identity.userId,identity.email,sha(handoff),sha(state),Date.now()).first<{origin:string}>();
      if(!flow||![env.LEADGEN_SITE_ORIGIN,env.LEADGEN_CUSTOM_ORIGIN].includes(flow.origin))throw forbidden();
      return redirect(flow.origin+finish+'?'+new URLSearchParams({state,handoff}));
    }catch{return redirect('/crm?signin=denied');}
  }
  if(![env.LEADGEN_CUSTOM_ORIGIN,env.LEADGEN_SITE_ORIGIN].includes(url.origin))return deniedResponse(forbidden());
  const name=stateName(state), clear=cookie(name,'',0);
  let returnTo='/crm';
  try{
    const browser=cookieValue(request,name),native=path===finish;
    if(!browser)throw forbidden();
    const flow=await db.prepare(`DELETE FROM lg_team_login_state WHERE state=? AND origin=? AND provider=? AND browser=?
      AND expires>? AND (provider='google' OR handoff=?) RETURNING *`)
      .bind(sha(state),url.origin,native?'chatgpt':'google',sha(browser),Date.now(),sha(url.searchParams.get('handoff')??'')).first<Flow>();
    if(!flow||env.BOS_SITES_SESSION&&(native||['login','link'].includes(flow.purpose)))throw forbidden();
    if(flow.purpose==='link'){
      returnTo='/crm?view=profile';
      const session=cookieValue(request,teamCookie+(flow.tab?'-'+flow.tab:''));
      if(!session||!flow.member_id)throw forbidden();
      const current=await resolveSiteActor(new Request(url.origin+'/api/team/identity',{headers:{cookie:teamCookie+'='+session}}),env);
      if(memberKey(current)!==flow.member_id)throw forbidden();
      if(current.role==='supervisor')returnTo='/supervisor?account=1';
      let email=flow.email,subject=flow.subject;
      if(native){
        if(!nativeSite(env)||!email||!subject)throw forbidden();
      }else{
        const code=url.searchParams.get('code');
        if(!code||code.length>4096)throw forbidden();
        const grant=await exchange(env,{code,code_verifier:flow.verifier,redirect_uri:url.origin+googleReturn,grant_type:'authorization_code'});
        const verified=await verifyGoogle(grant.id_token??'',env,flow.nonce);
        email=verified.email;subject=verified.sub;
      }
      const result=await finishLink(db,current,env,session,flow.session,flow.provider,email,subject);
      return redirect(returnTo+(result==='requested'?'&requested=google':'&linked='+flow.provider),[clear]);
    }
    if(native){
      if(!nativeSite(env)||!flow.email||!flow.subject)throw forbidden();
      const identity=new Request(env.LEADGEN_SITE_ORIGIN!+'/api/leadgen/session',{headers:{
        'oai-authenticated-user-id':flow.subject,'oai-authenticated-user-email':flow.email}});
      const actor=await resolveSiteActor(identity,env,{nativeOnly:true});
      return redirect('/crm',[clear,await openSession(env,actor,'chatgpt',flow.subject,flow.email,flow.tab)]);
    }
    if(flow.purpose!=='login'){
      returnTo='/crm?view='+(flow.purpose==='mirror'?'calendar&mirror=setup':flow.purpose);
      const token=env.BOS_SITES_SESSION||cookieValue(request,teamCookie+(flow.tab?'-'+flow.tab:''));
      if(!flow.member_id||!token||sha(token)!==flow.session)throw forbidden();
      const current=await resolveSiteActor(env.BOS_SITES_SESSION?request:new Request(url,{headers:{cookie:teamCookie+'='+token}}),env);
      if(memberKey(current)!==flow.member_id)throw forbidden();
    }
    const code=url.searchParams.get('code');
    if(!code||code.length>4096)throw forbidden();
    const token=await exchange(env,{code,code_verifier:flow.verifier,redirect_uri:url.origin+googleReturn,grant_type:'authorization_code'});
    const {email,sub}=await verifyGoogle(token.id_token??'',env,flow.nonce);
    // Only a browser-bound, consumed sign-in can be routed to a sibling
    // directory. Never forward a code, an access grant or a profile link.
    if(resolveOther&&flow.purpose==='login'&&!flow.member_id&&!flow.session){
      const other=await resolveOther({idToken:token.id_token!,nonce:flow.nonce,tab:flow.tab},
        email,sub,redirect('/crm?signin=denied',[clear]))
      if(other)return other
    }
    const actor=await googleActor(env,email,sub,flow.member_id);
    if(flow.purpose!=='login'){
      await actor.validate(db);
      await saveGrant(env,memberKey(actor),flow.purpose,sub,token);
      return redirect(returnTo,[clear]);
    }
    return redirect('/crm',[clear,await openSession(env,actor,'google',sub,email,flow.tab)]);
  }catch{
    return redirect(returnTo==='/crm'?'/crm?signin=denied':returnTo+'&connect=denied',[clear]);
  }
}
