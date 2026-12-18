export const zapPath='/v1/leads';
export const maxQuestions=20;
export type ZapSettings={
  fullName:boolean; lastName:boolean; email:boolean; zip:boolean; address:boolean;
  attribution:boolean; questions:string[];
};
export type ZapForm = {
  id:string; name:string; zapId?:string; title?:string; pageId?:string; formName?:string; settings:ZapSettings;
};
export type ZapSource={
  id:string; project:string; name:string; forms:ZapForm[];
};
export type ZapDraft={sourceId:string; formId:string; title:string; zapId:string; settings:ZapSettings};
export type ZapState='registered'|'pending'|'approved'|'paused';
export type ZapCheck=ZapDraft & {
  id:string; revision:number; config:number; approval:ZapState; active:boolean;
  buyer:string; source:string; project:string; lastLiveAt:string|null;
  receipt:{id:string; receivedAt:string; fields:string[]}|null;
};
export type ZapOverview={sources:ZapSource[]; checks:ZapCheck[]; endpoint:string|null};
export type ZapMutation=
  | {action:'connect';draft:ZapDraft}
  | {action:'edit';id:string;revision:number;title:string;settings:ZapSettings}
  | {action:'remove';id:string;revision:number}
  | {action:'clear';id:string;revision:number;receiptId:string};
export type ZapReview={
  id:string; revision:number; title:string; zapId:string; formId:string; member:string;
  project:string; source:string; approval:ZapState; receivedAt:string|null;
  reviewedAt:string|null; active:boolean; settings:ZapSettings;
};
export const defaultZapSettings=():ZapSettings=>({
  fullName:false,lastName:true,email:true,zip:false,address:false,attribution:true,questions:[],
});

export function parseZapId(text:string) {
  // Rebuild external URLs from the numeric Classic Zap ID. Never navigate to pasted text.
  const value=text.trim();
  if(/^[1-9]\d{0,19}$/.test(value))return value;
  return /^https:\/\/zapier\.com\/(?:editor|app\/zaps)\/([1-9]\d{0,19})(?:[/?#][^\s\\]*)?$/i.exec(value)?.[1]??'';
}
export function zapMappings(s:ZapSettings){
  const items=[
    ['facebook_form_id','Form ID'],['facebook_lead_id','Lead ID'],
    s.fullName?['full_name','Full name']:['fname','First name'],
    ...(!s.fullName&&s.lastName?[['lname','Last name']]:[]),['phone','Phone number'],
  ];
  if(s.email)items.push(['email','Email']);
  if(s.zip)items.push(['zip','ZIP / Postal code']);
  if(s.address)items.push(['address','Street address']);
  s.questions.forEach((question,i)=>items.push(['q'+(i+1),'Q'+(i+1)+' · '+question]));
  if(s.attribution)items.push(['utm_campaign','Campaign name or ID'],['creative','Ad name or ID']);
  return items.map(([name,label])=>({name,label,optional:name==='utm_campaign'||name==='creative'}));
}
export function missingFields(settings:ZapSettings,fields:string[]){
  return zapMappings(settings).filter(m=>!m.optional&&!fields.includes(m.name));
}
export const zapEditor=(id:string)=>'https://zapier.com/editor/'+id;
export const zapHistory=(id:string)=>'https://zapier.com/app/history?root_id='+id;
