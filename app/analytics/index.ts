import {resolveSiteActor} from '../server/accounts.ts';
import {authorizeMutation,boundMutationBody,deniedResponse,privateHeaders,RequestDenied} from '../server/identity.ts';
import {purgeOldUsage,readPreferences,readUsabilitySummary,savePreferences} from './service.ts';
const screen='',script='',styles=''
export {readUsabilitySummary,purgeOldUsage};
export {isMeasuredWrite,observeWorkflow} from './native.ts';

const documents = new Map([
  ['/insights',{body:screen,type:'text/html'}],
  ['/insights.js',{body:script,type:'text/javascript'}], ['/insights.css',{body:styles,type:'text/css'}],
]);
export async function handleUsability(request:Request,env:Cloudflare.Env):Promise<Response|null> {
  const path=new URL(request.url).pathname, document=documents.get(path);
  if (!document && !['/api/usability/me','/api/usability/summary'].includes(path)) return null;
  try {
    if (document && !['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    if (!env.DB) throw new RequestDenied(503,'usage_storage','Сховище недоступне.');
    const actor=await resolveSiteActor(request,env);
    if (document) {
      await actor.validate(env.DB);
      return new Response(request.method==='HEAD'?null:document.body,{headers:{...privateHeaders,
        'Content-Type':document.type+'; charset=utf-8','Content-Security-Policy':"default-src 'self'; object-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'"}});
    }
    if(path==='/api/usability/me' && request.method==='GET') {
      return Response.json(await readPreferences(env.DB,actor),{headers:privateHeaders});
    }
    if(path==='/api/usability/me' && request.method==='PUT') {
      authorizeMutation(request,env);
      const bounded=await boundMutationBody(request,512);
      const data=await bounded.json().catch(()=>null);
      return Response.json(await savePreferences(env.DB,actor,data),{headers:privateHeaders});
    }
    if (path==='/api/usability/summary' && request.method==='GET') {
      return Response.json(await readUsabilitySummary(env.DB,actor),{headers:privateHeaders});
    }
    return new Response(null,{status:405,headers:{...privateHeaders,Allow:path.endsWith('/me')?'GET, PUT':'GET'}});
  } catch(error) {
    if (path==='/insights' && error instanceof RequestDenied && error.status===401) {
      return new Response(null,{status:302,headers:{...privateHeaders,Location:'/crm?returnTo=%2Finsights'}});
    }
    return deniedResponse(error);
  }
}
