import {SaxesParser} from 'saxes';
import ICAL from 'ical.js';
import {zonedTime} from '../../lib/team-calendar.ts';
import {fail,sha} from './access.ts';
import {compact,escapeIcs,fold} from './calendar.ts';
import {providerOptions,providerText} from './provider.ts';

const root='https://caldav.icloud.com/';
const unavailable=()=>fail(502,'icloud_response','iCloud не підтвердив операцію. Перевірте календар і спробуйте ще раз.');
const blocked=()=>fail(403,'icloud_access','iCloud відхилив доступ. Перевірте пароль для програми та права на цей календар.');
export type AppleLogin={email:string;password:string};
export type Collection={id:string;name:string;url:string;canCreate:boolean};
type Item={id:string;title:string;starts:string;ends:string;link:string|null};
type Element={tag:string;content:string;children:Element[];name?:string};

// Do not send Basic credentials to a user-supplied host or a generic redirect.
// Resolve only the fixed iCloud service and its HTTPS CalDAV shards.
export function appleUrl(value:string,base=root){
  const url=URL.parse(value,base);
  if(!url||url.protocol!=='https:'||url.port||url.username||url.password||url.hash||url.search||
    !/^(?:p\d{1,3}-)?caldav\.icloud\.com$/.test(url.hostname))throw unavailable();
  return url.href;
}
function xml(text:string){
  const doc:Element={tag:'root',content:'',children:[]},stack=[doc];
  const parser=new SaxesParser({xmlns:true});
  let nodes=0;
  parser.on('doctype',()=>{throw unavailable();});
  parser.on('opentag',node=>{
    if(++nodes>25000||stack.length>40)throw unavailable();
    const element={tag:node.local,content:'',children:[],name:node.attributes.name?.value};
    stack.at(-1)!.children.push(element);stack.push(element);
  });
  parser.on('closetag',()=>{stack.pop();});
  const add=(s:string)=>{stack.at(-1)!.content+=s;};
  parser.on('text',add);parser.on('cdata',add);
  try{parser.write(text).close();}catch{throw unavailable();}
  if(doc.children[0]?.tag!=='multistatus')throw unavailable();
  return doc.children[0].children.filter(x=>x.tag==='response');
}
const child=(node:Element|undefined,tag:string)=>node?.children.find(x=>x.tag===tag);
const prop=(node:Element,tag:string)=>node.children.filter(e=>e.tag==='propstat'&&/\s200(?:\s|$)/.test(child(e,'status')?.content??''))
  .map(row=>child(child(row,'prop'),tag)).find(Boolean);
const href=(node?:Element)=>child(node,'href')?.content.trim();
const ns='xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"';
const properties=(tags:string)=>'<?xml version="1.0" encoding="utf-8"?><d:propfind '+ns+'><d:prop>'+tags+'</d:prop></d:propfind>';
async function dav(user:AppleLogin,path:string,method:'PROPFIND'|'REPORT'|'PUT',body:string,depth='0'){
  const token=Buffer.from(user.email+':'+user.password,'utf8').toString('base64');
  let url=appleUrl(path);
  for(let i=0;i<3;i++){
    const write=method==='PUT';
    const headers:Record<string,string>={Authorization:'Basic '+token,'Content-Type':write?'text/calendar; charset=utf-8':'application/xml; charset=utf-8'};
    if(write)headers['If-None-Match']='*';
    else headers.Depth=depth;
    const res=await fetch(url,{...providerOptions,method,headers,signal:AbortSignal.timeout(15000),body});
    const next=res.headers.get('location');
    if(!write&&next&&[301,302,307,308].includes(res.status)){
      await res.body?.cancel();url=appleUrl(next,url);continue;
    }
    if(res.status===401||res.status===403)throw blocked();
    if(write&&[200,201,204].includes(res.status))return {url,rows:[]};
    if(res.status!==207)throw unavailable();
    const rows=xml(await providerText(res,write?500000:3_000_000));
    if(write)throw unavailable();
    return {url,rows};
  }
  throw unavailable();
}

export async function discover(user:AppleLogin){
  const entry=await dav(user,root,'PROPFIND',properties('<d:current-user-principal/>'));
  const principal=entry.rows[0]&&href(prop(entry.rows[0],'current-user-principal'));
  if(!principal)throw blocked();
  const info=await dav(user,appleUrl(principal,entry.url),'PROPFIND',properties('<c:calendar-home-set/>'));
  const home=info.rows[0]&&href(prop(info.rows[0],'calendar-home-set'));
  if(!home)throw unavailable();
  const names='<d:resourcetype/><d:displayname/><d:current-user-privilege-set/><c:supported-calendar-component-set/>';
  const calendars=await dav(user,appleUrl(home,info.url),'PROPFIND',properties(names),'1');
  const options:Collection[]=[];
  for(const item of calendars.rows){
    if(!child(prop(item,'resourcetype'),'calendar'))continue;
    const components=prop(item,'supported-calendar-component-set');
    if(components&&!components.children.some(c=>c.tag==='comp'&&c.name==='VEVENT'))continue;
    const location=href(item);
    if(!location)continue;
    const url=appleUrl(location.endsWith('/')?location:location+'/',calendars.url);
    const permissions=prop(item,'current-user-privilege-set');
    const canCreate=!permissions||permissions.children.some(p=>['all','write','bind'].some(action=>child(p,action)));
    const name=prop(item,'displayname')?.content.trim().slice(0,150)||'iCloud '+(options.length+1);
    options.push({id:sha(url),name,url,canCreate});
  }
  if(!options.length)throw fail(422,'icloud_empty','У цьому iCloud немає доступних календарів зустрічей.');
  return options.slice(0,100);
}

export async function appleEvents(user:AppleLogin,collection:Collection,from:string,to:string){
  const bounds='start="'+compact(from)+'" end="'+compact(to)+'"';
  const xml='<?xml version="1.0" encoding="utf-8"?><c:calendar-query '+ns+'>'+
    '<d:prop><c:calendar-data><c:expand '+bounds+'/></c:calendar-data></d:prop>'+
    '<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range '+bounds+
    '/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>';
  const {rows}=await dav(user,collection.url,'REPORT',xml,'1');
  const events:Item[]=[];
  let skipped=0;
  for(const row of rows){
    const data=prop(row,'calendar-data')?.content;
    if(!data){skipped++;continue;}
    try{
      const cal=new ICAL.Component(ICAL.parse(data));
      for(const node of cal.getAllSubcomponents('vevent')){
        const event=new ICAL.Event(node,{strictExceptions:false});
        if(node.getFirstPropertyValue('status')==='CANCELLED')continue;
        if(event.isRecurring()||!event.startDate||!event.uid||events.length>=500){skipped++;continue;}
        const zone=String(node.getFirstProperty('dtstart')?.getParameter('tzid')||'Europe/Kyiv');
        function time(date:typeof event.startDate){
          if(date.isDate)return date.toString();
          return date.zone.tzid==='floating'?zonedTime(date.toString(),zone):date.toJSDate().toISOString();
        }
        const starts=time(event.startDate),ends=time(event.endDate);
        if(starts>=ends){skipped++;continue;}
        const link=URL.parse(String(node.getFirstPropertyValue('url')||''));
        events.push({id:sha(collection.id+event.uid+starts),starts,ends,title:event.summary?.slice(0,250)||'iCloud',
          link:link?.protocol==='https:'?link.href:null});
      }
    }catch{skipped++;}
  }
  return {rows:events.map(e=>({...e,provider:'icloud' as const})),skipped};
}

export async function createAppleEvent(user:AppleLogin,collection:Collection,event:Item){
  if(!collection.canCreate)throw blocked();
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//bOS//Calendar//UK','CALSCALE:GREGORIAN','BEGIN:VEVENT',
    'UID:'+event.id+'@workspace.invalid','DTSTAMP:'+compact(new Date().toISOString()),'DTSTART:'+compact(event.starts),
    'DTEND:'+compact(event.ends),'SUMMARY:'+escapeIcs(event.title),...(event.link?['URL:'+escapeIcs(event.link)]:[]),
    'END:VEVENT','END:VCALENDAR',''];
  await dav(user,appleUrl(event.id+'.ics',collection.url),'PUT',lines.map(fold).join('\r\n'));
}
