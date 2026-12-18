import {googleClickIds,metaPhoneConsentVersion} from './garage-conversion-intake.ts';
import {RequestDenied} from './identity.ts';
import type {GarageChatHandoff,GarageChatRoute,ChatMeasurementConsent,ChatMetaConsent,ChatGoogleConsent} from './garage-chat-access.ts';

export type Role='visitor'|'manager';
export type Input=Record<string,unknown>;
export type Photo={id:string,type:string,size:number};
type Message={id:string,clientId?:string,role:Role|'bot',text:string,photo:Photo|null,createdAt:string};
type Contact={name:string,phone:string};
type Call={id:string,state:string,reason:string,createdAt:string,updatedAt:string};
type Signal={id:number,callId:string,from:Role,type:string,data:Input};
export type ChatState={
  id:string,route:GarageChatRoute,attribution:Record<string,string>,issue:string,createdAt:string,updatedAt:string,
  messages:Message[],signals:Signal[],call:Call|null,contact:Contact|null,serviceContact:(Contact&{zip:string,consentCapturedAt:string,textVersion:string})|null,
  feedback:{helpful:boolean,createdAt:string}|null,handoff:GarageChatHandoff,
  measurement?:ChatMeasurementConsent|null,metaMeasurement?:ChatMetaConsent|null,googleMeasurement?:ChatGoogleConsent|null,
  visitorSeen:number,managerSeen:number,visitorConnected:boolean,managerConnected:boolean,
  hadRequest:boolean,hadAnswer:boolean,hadConnection:boolean,hadManagerReply:boolean,
};

export function deny(status:number,code:string,message:string):never {throw new RequestDenied(status,code,message);}
export const bad=(message:string)=>deny(400,'invalid_input',message);
const conflict=(message:string)=>deny(409,'call_state',message);
export function tags(input:unknown) {
  const result:Record<string,string>={};
  if(!input || typeof input!=='object')return result;
  for(const key of ['cid','utm_source','utm_medium','utm_campaign','utm_content','utm_term','subid','campaign_id','gad_campaignid','ad_group_id','ad_id']){
    const value=(input as Input)[key];
    if(typeof value==='string'&&value.trim()&&new TextEncoder().encode(value).length<=128&&!/[\u0000-\u001f\u007f]/.test(value))result[key]=value.trim();
  }
  return result;
}
export function contact(body:Input):Contact {
  const name=typeof body.name==='string'?body.name.trim():'',phone=typeof body.phone==='string'?body.phone.trim():'';
  if(!name||name.length>80||/[\u0000-\u001f\u007f]/.test(name))bad('Enter your name (up to 80 characters).');
  if(phone.length>40||!/^\+?[\d ().-]+$/.test(phone)||!/^\d{7,15}$/.test(phone.replace(/\D/g,'')))bad('Enter a valid phone number.');
  return {name,phone};
}
const contactWords=new Set(('a an the my our me i it is we are to for at on in of some and can could would will you please hi hey hello there good morning afternoon evening thanks thank yes no ok okay help assistance need want like id call calling back callback phone reach speak talk manager agent someone technician appointment service services garage door doors estimate quote привіт дякую').split(' '));
function description(text:string) {
  const words=text.toLowerCase().match(/[\p{L}]+/gu)||[];
  return !!words.some(w=>w.length>=2&&!contactWords.has(w))&&!/^\S+@\S+\.\S+$/.test(text)&&!/^(my name is|my phone( number)? is|you can reach me (at|on))\b[^.,;!?]{0,65}[.!]?$/i.test(text);
}
export function newThread(id:string,route:GarageChatRoute,attribution:Record<string,string>,configured:boolean):ChatState {
  const now=new Date().toISOString();
  return {id,route,attribution,issue:'',createdAt:now,updatedAt:now,messages:[{id:crypto.randomUUID(),role:'bot',text:'What is happening with your garage door? Describe the problem in a few words. You can also attach a photo.',photo:null,createdAt:now}],signals:[],call:null,contact:null,serviceContact:null,feedback:null,
    handoff:{configured,eligible:false,state:'unqualified',qualifiedAt:null,externalId:null,error:null,receipt:null,outcome:null},
    visitorSeen:0,managerSeen:0,visitorConnected:false,managerConnected:false,hadRequest:false,hadAnswer:false,hadConnection:false,hadManagerReply:false};
}
function end(state:ChatState,next:string,reason:string,now:string) {
  Object.assign(state.call!,{state:next,reason,updatedAt:now});state.signals=[];state.updatedAt=now;
}
export function expire(s:ChatState,nowMs=Date.now()) {
  const c=s.call;if(!c)return false;
  const age=nowMs-Date.parse(c.updatedAt), now=new Date(nowMs).toISOString();
  if(c.state==='requested'&&age>300000)end(s,'missed','request_timeout',now);
  else if(c.state==='ringing'&&age>45000)end(s,'missed','ring_timeout',now);
  else if(c.state==='accepted'&&nowMs-Math.min(s.visitorSeen,s.managerSeen)>75000)end(s,'ended','connection_lost',now);
  else return false;
  return true;
}
export function checkIce(s:ChatState,role:Role,id:unknown) {
  const c=s.call;
  if(!c||c.id!==id||!((role==='manager'&&c.state==='requested')||c.state==='ringing'||c.state==='accepted'))conflict('This call is no longer available.');
}
export function addMessage(s:ChatState,role:Role,body:Input,photo:Photo|null) {
  const text=typeof body.text==='string'?body.text.trim():'';
  if(text.length>2000||(!text&&!photo))bad('Write a message up to 2,000 characters or attach a photo.');
  const key=body.clientId;
  if(key!=null&&(typeof key!=='string'||!/^[a-z\d_-]{1,100}$/i.test(key)))bad('Invalid message reference.');
  if(key&&s.messages.some(m=>m.role===role&&m.clientId===key))return false;
  if(s.messages.length>=300)deny(409,'conversation_full','The message limit has been reached.');
  if(photo&&s.messages.filter(m=>m.photo).length>=12)bad('This conversation already contains 12 photos.');
  const now=new Date().toISOString();
  s.messages.push({id:photo?.id||crypto.randomUUID(),role,text,photo,createdAt:now,...(typeof key==='string'?{clientId:key}:{})});
  if(role==='manager')s.hadManagerReply=true;
  if(role==='visitor'&&!s.issue){
    if(description(text))s.issue=text;
    s.messages.push({id:crypto.randomUUID(),role:'bot',text:s.issue?'Thanks for describing the problem. You can keep chatting or request a manager to call you here on this page.':'Please describe what the door or opener is doing so the manager knows how to help.',createdAt:now,photo:null});
  }
  // Keep capacity for incoming audio negotiation, consent, and manager controls
  // even when the chat contains many high-byte text messages.
  if(new TextEncoder().encode(JSON.stringify(s.messages)).length>900000)
    deny(409,'conversation_full','This conversation reached its message storage limit.');
  s.updatedAt=now;return true;
}
export function serviceContact(s:ChatState,b:Input) {
  if(!s.issue)conflict('Describe the garage door issue first.');
  if(b.consent!==true||typeof b.zip!=='string'||!/^\d{5}$/.test(b.zip.trim()))bad('Provide your five-digit ZIP code and confirm service follow-up consent.');
  const zip=(b.zip as string).trim(),identity=contact('name'in b||'phone'in b?b:s.contact||{});
  if(s.serviceContact?.phone===identity.phone&&s.serviceContact.name===identity.name&&s.serviceContact.zip===zip){
    if(s.metaMeasurement && b.metaPhoneConsentVersion===null){s.metaMeasurement=null;s.updatedAt=new Date().toISOString();return true;}
    if(s.googleMeasurement && b.googleConsent===false){s.googleMeasurement=null;s.updatedAt=new Date().toISOString();return true;}
    if(s.measurement && b.measurementConsent===false){s.measurement=null;s.updatedAt=new Date().toISOString();return true;}
    return false;
  }
  if(s.handoff.qualifiedAt)conflict('The service contact details have already been qualified.');
  const now=new Date().toISOString();
  if(!s.route.isTest && s.route.chatgptPixelId && b.measurementConsent===true) {
    const click=b.oppref;
    const oppref=typeof click==='string' && click.trim() && !/[\u0000-\u001f\u007f]/.test(click) &&
      new TextEncoder().encode(click).length<=512 ? click : undefined;
    s.measurement={eventId:s.measurement?.eventId??crypto.randomUUID(),pixelId:s.route.chatgptPixelId,capturedAt:now,...(oppref?{oppref}:{})};
  } else s.measurement=null;
  if(!s.route.isTest && s.route.metaPixelId && b.metaPhoneConsentVersion===metaPhoneConsentVersion){
    const fbclid=typeof b.fbclid==='string' && /^[A-Za-z0-9_.~-]{1,512}$/.test(b.fbclid)?b.fbclid:undefined;
    s.metaMeasurement={metaPhoneConsentVersion,metaPixelId:s.route.metaPixelId,capturedAt:now,...(fbclid?{fbclid}:{})};
  } else s.metaMeasurement=null;
  if(!s.route.isTest && s.route.googleAdsDestination && b.googleConsent===true){
    const clicks=googleClickIds.safeParse(b.googleClicks);
    s.googleMeasurement={destination:s.route.googleAdsDestination,capturedAt:now,clicks:clicks.success?clicks.data:{}};
  } else s.googleMeasurement=null;
  s.serviceContact={...identity,zip,consentCapturedAt:now,textVersion:'garage-service-followup-v1'};s.contact??=identity;s.handoff.eligible=true;s.updatedAt=now;return true;
}

export function controlCall(s:ChatState,role:Role,b:Input) {
  const now=new Date().toISOString(), c=s.call, action=b.action;
  if(action==='request'){
    if(role!=='visitor'||!s.issue)conflict('The visitor must describe the issue before requesting a call.');
    const identity=contact(b);
    if(c&&['requested','ringing','accepted'].includes(c.state)){
      if(c.state==='requested'&&s.contact?.name===identity.name&&s.contact.phone===identity.phone)return false;
      conflict('There is already an active call.');
    }
    s.contact=identity;s.call={id:crypto.randomUUID(),state:'requested',reason:'',createdAt:now,updatedAt:now};
    s.visitorConnected=false;s.managerConnected=false;s.hadRequest=true;s.updatedAt=now;s.signals=[];return true;
  }
  if(!c||c.id!==b.callId)return conflict('This call is no longer current.');
  if(action==='ring'&&role==='manager'&&c.state==='requested')Object.assign(c,{state:'ringing',updatedAt:now});
  else if(action==='accept'&&role==='visitor'&&c.state==='ringing'){
    Object.assign(c,{state:'accepted',updatedAt:now});s.managerSeen=s.visitorSeen=Date.now();s.hadAnswer=true;
  }else if(action==='decline'&&((role==='visitor'&&c.state==='ringing')||(role==='manager'&&c.state==='requested')))end(s,'declined','participant_declined',now);
  else if(action==='cancel'&&(c.state==='ringing'||(role==='visitor'&&c.state==='requested')))end(s,'cancelled','participant_cancelled',now);
  else if(action==='end'&&c.state==='accepted')end(s,'ended','participant_ended',now);
  else if(action==='end'&&c.state==='ringing')end(s,role==='manager'?'cancelled':'declined',role==='manager'?'participant_cancelled':'participant_declined',now);
  else if((action==='end'&&c.state==='ended')||(action==='cancel'&&c.state==='cancelled')||(action==='decline'&&c.state==='declined'))return false;
  else return conflict('This call has changed. Check its current status.');
  s.updatedAt=now;return true;
}
export function signal(s:ChatState,role:Role,b:Input) {
  if(!s.call||s.call.state!=='accepted'||b.callId!==s.call.id)return conflict('This call is no longer accepting signals.');
  if(s.managerConnected&&s.visitorConnected)return false;
  const type=b.type,data=b.data;
  if(!data||typeof data!=='object'||Array.isArray(data))return bad('Invalid call signal.');
  const d=data as Input;let wire:Input;
  if(type==='candidate'){
    if(typeof d.candidate!=='string'||d.candidate.length>4096)bad('Invalid ICE candidate.');
    for(const key of ['sdpMid','usernameFragment'])if(d[key]!=null&&(typeof d[key]!=='string'||(d[key] as string).length>256))bad('Invalid ICE field.');
    if(d.sdpMLineIndex!=null&&(!Number.isSafeInteger(d.sdpMLineIndex)||Number(d.sdpMLineIndex)<0||Number(d.sdpMLineIndex)>65535))bad('Invalid media index.');
    wire=Object.fromEntries(['candidate','sdpMid','sdpMLineIndex','usernameFragment'].filter(k=>k in d).map(k=>[k,d[k]]));
  }else{
    if(type!==(role==='manager'?'offer':'answer')||d.type!==type||typeof d.sdp!=='string'||!d.sdp.startsWith('v=0')||new TextEncoder().encode(d.sdp).length>65536)bad('Invalid audio session description.');
    wire={type,sdp:d.sdp};
  }
  const same=s.signals.filter(x=>x.from===role&&x.type===type);
  if(same.some(x=>JSON.stringify(x.data)===JSON.stringify(wire)))return false;
  if(type!=='candidate'&&same.length)conflict('Session description already received.');
  if(type==='answer'&&!s.signals.some(x=>x.type==='offer'))conflict('Wait for the call offer.');
  if(s.signals.length>=180)bad('Signal limit reached.');
  s.signals.push({id:s.signals.length+1,callId:s.call.id,from:role,type:String(type),data:wire});
  if(new TextEncoder().encode(JSON.stringify(s.signals)).length>850000)bad('Signal storage limit reached.');
  return true;
}
export function summary(s:ChatState) {
  const {id,issue,contact,attribution,createdAt,updatedAt,call,handoff,feedback,serviceContact,hadRequest,hadAnswer,hadConnection,hadManagerReply}=s;
  const lastMessage=s.messages.findLast(m=>m.role!=='bot')||null;
  return {id,issue,contact,attribution,createdAt,updatedAt,call,handoff,feedback,serviceContact,hadRequest,hadAnswer,hadConnection,hadManagerReply,lastMessage,messageCount:s.messages.length,
    ...(s.route.channelId?{channelId:s.route.channelId}:{})};
}
export function detail(s:ChatState,role:Role,activeCallId?:unknown) {
  const {id,issue,contact,attribution,createdAt,updatedAt,call,feedback,serviceContact,messages,signals}=s;
  const receipt=s.handoff.receipt as {qualityStatus?:string;isTest?:boolean}|null;
  const peerSignals=call?.state==='accepted'&&call.id===activeCallId?signals.filter(item=>item.from!==role):[];
  return {id,issue,contact,attribution,createdAt,updatedAt,call,feedback,serviceContact,messages,signals:peerSignals,canRate:s.hadConnection||s.hadManagerReply,...(role==='manager'?{handoff:s.handoff,...(s.route.channelId?{channelId:s.route.channelId}:{})}:{measurementAvailable:!s.route.isTest && !!s.route.chatgptPixelId,
    metaMeasurementAvailable:!s.route.isTest && !!s.route.metaPixelId,
    googleMeasurementAvailable:!s.route.isTest && !!s.route.googleAdsDestination,
    measurementReady:!!(s.measurement || s.googleMeasurement) && s.handoff.state==='received' && receipt?.qualityStatus==='valid' && receipt.isTest===false})};
}
