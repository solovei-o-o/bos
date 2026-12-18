import {recordAnswerRunnerHeartbeat} from './aios-availability.ts';
import {z} from 'zod';
import {readAiosQueue,claimAiosQuestion,finishAiosQuestion,type AnswerProcessor} from './aios-agent.ts';
import {boundMutationBody,normalizedEmail,privateHeaders,RequestDenied} from './identity.ts';

export const answerRunnerPath='/api/internal/aios/answer';
export type AnswerRunnerEnvironment={AIOS_ANSWER_RUNNER_KEY?:string;LEADGEN_OWNER_EMAIL?:string;DB?:D1Database};
const hexKey=/^[a-f0-9]{64}$/;
const denied=()=>new RequestDenied(401,'aios_runner_auth','Answer service authentication required.');
const unavailable=()=>new RequestDenied(503,'aios_runner_unavailable','Answer service unavailable.');

function authenticate(request:Request,env:AnswerRunnerEnvironment){
  const supplied=request.headers.get('X-AIOS-Answer-Key')??'',expected=env.AIOS_ANSWER_RUNNER_KEY??'';
  if(!hexKey.test(supplied)||!hexKey.test(expected))throw denied();
  let mismatch=0;
  for(let i=0;i<64;i++)mismatch|=expected.charCodeAt(i)^supplied.charCodeAt(i);
  if(mismatch!==0)throw denied();
}

// This capability has no browser login, membership or grants. The answer broker additionally
// fences each claim and delivery against the existing workspace owner pin and the original employee.
async function processor(db:D1Database,env:AnswerRunnerEnvironment):Promise<AnswerProcessor>{
  const workspaceId='leadgen-sites-v1',email=normalizedEmail(env.LEADGEN_OWNER_EMAIL);
  if(!email)throw unavailable();
  const readPin=(current:D1Database)=>current.prepare('SELECT subject FROM lg_owner_chatgpt_identity WHERE workspace_id=? AND email=?')
    .bind(workspaceId,email).first<{subject:string}>();
  const pin=await readPin(db);
  if(!pin?.subject)throw unavailable();
  return {workspaceId,userId:pin.subject,email,role:'admin',appRole:'owner',
    async validate(current){
      if(normalizedEmail(env.LEADGEN_OWNER_EMAIL)!==email||(await readPin(current))?.subject!==pin.subject)throw unavailable();
    }};
}

const leaseInput=z.object({id:z.guid(),leaseId:z.guid()}).passthrough();
async function brokerLease(input:Record<string,unknown>,actor:AnswerProcessor,secret:string){
  const parsed=leaseInput.safeParse(input);
  if(!parsed.success)throw new RequestDenied(422,'aios_runner_input','Invalid request or lease.');
  // A rotated service key or owner pin cannot complete an outstanding claim. Only the
  // caller's nonce travels back to the runner; the broker's receipt stays inside the CRM.
  const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const payload=JSON.stringify(['answer-v1',actor.workspaceId,actor.userId,actor.email,parsed.data.id,parsed.data.leaseId]);
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(payload))).slice(0,16);
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const h=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}

export async function handleAnswerRunner(request:Request,env:AnswerRunnerEnvironment){
  authenticate(request,env);
  if(request.method!=='POST')throw new RequestDenied(405,'aios_runner_method','Use POST.');
  if(request.headers.has('Origin')||request.headers.has('Sec-Fetch-Site')||new URL(request.url).search)
    throw new RequestDenied(403,'aios_runner_channel','Service requests only.');
  if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/json')
    throw new RequestDenied(415,'aios_runner_json','Use JSON.');
  const limited=await boundMutationBody(request,16_384);
  const data=await limited.json().catch(()=>null);
  if(!data||typeof data!=='object'||Array.isArray(data))throw new RequestDenied(422,'aios_runner_input','Invalid request.');
  const {action,...input}=data as Record<string,unknown>;
  if(!env.DB)throw unavailable();
  const actor=await processor(env.DB,env);
  let result;
  switch(action){
    case 'queue':
      result=await readAiosQueue(env.DB,actor,input);
      await recordAnswerRunnerHeartbeat(env.DB,actor.workspaceId);
      break;
    case 'claim':{
      const leaseId=await brokerLease(input,actor,env.AIOS_ANSWER_RUNNER_KEY!);
      const claimed=await claimAiosQuestion(env.DB,actor,{...input,leaseId});
      result={...claimed,leaseId:input.leaseId};
      break;
    }
    case 'finish':{
      const leaseId=await brokerLease(input,actor,env.AIOS_ANSWER_RUNNER_KEY!);
      result=await finishAiosQuestion(env.DB,actor,{...input,leaseId},'aios');
      if(!result.replayed)await recordAnswerRunnerHeartbeat(env.DB,actor.workspaceId);
      break;
    }
    default:throw new RequestDenied(422,'aios_runner_action','Unknown answer service operation.');
  }
  return Response.json(result,{headers:privateHeaders});
}
