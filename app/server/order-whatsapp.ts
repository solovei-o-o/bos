import {ticketFields,type WorkerTicket} from '../lib/field-order.ts';

export type WhatsAppEnvironment = {
  LEADGEN_WA_PHONE_ID?: string; LEADGEN_WA_ACCESS_TOKEN?: string; LEADGEN_WA_TEMPLATE?: string;
  LEADGEN_WA_TICKET_TEMPLATE?: string;
  LEADGEN_WA_LANGUAGE?: string; LEADGEN_WA_GRAPH_VERSION?: string;
};
export function whatsAppReady(env: WhatsAppEnvironment) {
  return /^\d{5,30}$/.test(env.LEADGEN_WA_PHONE_ID || '') && !!env.LEADGEN_WA_ACCESS_TOKEN
    && /^[a-z0-9_]{1,120}$/.test(env.LEADGEN_WA_TICKET_TEMPLATE || env.LEADGEN_WA_TEMPLATE || '') && /^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(env.LEADGEN_WA_LANGUAGE || '')
    && /^v\d{1,2}\.\d$/.test(env.LEADGEN_WA_GRAPH_VERSION || '');
}

// Existing link templates use one parameter. The ticket template has nine named lines and the worker's link.
export async function sendOrderTemplate(env: WhatsAppEnvironment, phone: string, url: string, transport: typeof fetch = fetch, ticket?: WorkerTicket) {
  if(!whatsAppReady(env)||!/^\+[1-9]\d{7,14}$/.test(phone)||(env.LEADGEN_WA_TICKET_TEMPLATE&&!ticket))return 'failed';
  const values=env.LEADGEN_WA_TICKET_TEMPLATE&&ticket
    ? [...ticketFields.map(([,key])=>(ticket[key]||'—').replace(/\s+/gu,' ')),url] : [url];
  try {
    const response = await transport('https://graph.facebook.com/'+env.LEADGEN_WA_GRAPH_VERSION+'/'+env.LEADGEN_WA_PHONE_ID+'/messages',{
      method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+env.LEADGEN_WA_ACCESS_TOKEN,'Content-Type':'application/json'},
      body:JSON.stringify({messaging_product:'whatsapp',to:phone.slice(1),type:'template',template:{name:env.LEADGEN_WA_TICKET_TEMPLATE||env.LEADGEN_WA_TEMPLATE,language:{code:env.LEADGEN_WA_LANGUAGE},components:[{type:'body',parameters:values.map(text=>({type:'text',text}))}]}}),
    });
    if(!response.ok) return response.status >= 500 ? 'unknown' : 'failed';
    const data=await response.json() as {messages?:{id?:string}[]};
    return data.messages?.[0]?.id ? 'accepted' : 'unknown';
  } catch { return 'unknown'; }
}
