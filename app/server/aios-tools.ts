import {z} from 'zod';
import type {ResolvedSiteActor} from './accounts.ts';
import {RequestDenied} from './identity.ts';
import {readMyAiosJob,cancelMyAiosJob} from './aios-agent.ts';
import {readAnswerAvailability} from './aios-availability.ts';

export async function handleAiosJob(req:Request,db:D1Database,a:ResolvedSiteActor){
  const url=new URL(req.url);
  if(url.pathname==='/api/core/aios/availability'){
    if(req.method!=='GET')throw new RequestDenied(405,'aios_method','Use GET.');
    return Response.json(await readAnswerAvailability(db,a),{headers:{'Cache-Control':'private, no-store'}});
  }
  if(url.pathname!=='/api/core/aios/job')return null;
  try{
    if(req.method==='GET')return Response.json(await readMyAiosJob(db,a,Object.fromEntries(url.searchParams)));
    if(req.method==='POST')return Response.json(await cancelMyAiosJob(db,a,await req.json()));
    throw new RequestDenied(405,'aios_method','Unsupported method.');
  }catch(error){
    if(error instanceof z.ZodError||error instanceof SyntaxError)throw new RequestDenied(422,'aios_input','Check the question identifier.');
    throw error;
  }
}
