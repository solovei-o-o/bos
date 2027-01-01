export type Side='staff'|'client'
export type Role=Side|'service'
export type Language='uk'|'ru'|'en'|'he'
export type Words=(uk:string,ru:string,en:string,he:string)=>string
export type Topic='home'|'messages'|'documents'|'decisions'|'terminal'|'portfolio'|'orders'|'ledger'|'alerts'
  |'payments'|'activity'|'bonds'|'accounts'|'watchlist'|'lab'
export type Route=Topic|'care'|'greeting'|'browser'|'tools'|'assistant'|'team'|'device'
export type Endpoint='visit'|'clients'|'client'
export type Input=Record<string,unknown>
export type Send=<T=unknown>(action:string,body?:Input,signal?:AbortSignal)=>Promise<T>
export type Run=<T=unknown>(action:string,body?:Input)=>Promise<T|undefined>
export type Brand={mark:string;tone:string;company:string;enabled:boolean;headline:string;intro:string;trading:boolean}
export type Reception=Brand & {revision:number;url:string;source:string|null;sources:{id:string;name:string;project:string}[]}
export type Employee={id:string;name:string}
export type Lead={id:string;first:string;last:string;project:string;source:string;status:string}
export type Case={
  id:string;lead?:string;name:string;title:string;stage:string;created:string;updated:string;manager:string|null
  managerId?:string;mine?:boolean;online?:boolean;lastSeen?:string|null;source?:string;desk?:string;status?:string
  registered?:string;leadRevision?:number;revision?:number;nextStep?:string;followAt?:string|null;disabled?:boolean
}
export type Overview=Case & {canCooperate?:boolean;waitingSince?:string;unread:number;open:number;awaiting:boolean;ringing:boolean;last?:{kind:string;side:Role;at:string;excerpt:string}}
export type Inquiry={room:string|null;take:boolean;lead:Lead;leadRevision:number}
export type DeskFilter={order:string;archive:string;advisor?:string}
export type Inbox=Brand & {canFilter?:boolean;directory?:Employee[];waiting?:{count:number;asOf:number;buckets:[number,number,number,number]};origin?:Inquiry|null;focused?:{id:string;lead:string};cases:Overview[];claim?:string;leads:Lead[];more:boolean;moreLeads:boolean;settings?:Reception}
export type Timeline={seq:number;side:Role;mine:boolean;visibility:'shared'|'staff';label:string;at:string;kind:string
  body:{id?:string;kind?:string;state?:string;title?:string;text?:string;target?:Topic;choices?:string[];rate?:number;when?:string;media?:'video'|'audio'
    manager?:string;reason?:string;seconds?:number;stage?:string;hash?:string;revision?:number;pages?:number;reply?:number}}
export type ResultLink={id:string;kind:'document'|'meeting';revision:number;name:string;starts?:string;hash?:string;cancelled?:boolean}
export type Decision={link?:ResultLink;assessment?:'helpful'|'improve';id:string;initiator:Side;question:string;choices:string[];choice:number|null;result:string|null;reason:string|null
  rate:number|null;feedback:string|null;state:'proposed'|'chosen'|'review'|'changes'|'accepted'|'declined'|'withdrawn';revision:number;created:string;updated:string}
export type Reference={id:string;title:string;pages:number;hash:string}
export type FileInfo=Reference & {bytes:number;label:string;side:Side;created:string}
export type Draft={title:string;body:string;file:string|null;revision:number;preview:string;updated:string}
export type DocumentInfo={id:string;revision:number;issued:string;title:string;hash:string;status:'pending'|'returned'|'signed'|'superseded';signedAt:string|null}
export type Stroke=number[][]
export type Version=Omit<DocumentInfo,'title'|'signedAt'>&{
  content:{company:string;customer:string;title:string;body:string;issuer:string;attachment:Reference|null;revision:number;issued:string}
  receipt:null|{payload:{signedBy:string;at:string;strokes:Stroke[];hash:string};signature:string;algorithm:string;publicKey:string}
}
export type Brief={id:string;client:import('../../lib/frontier').Client;prompt:string;read:number|null;created:number;expires:number;answer:string|null}
export type Appointment={id:string;revision:number;subject:string;slots:string[];minutes:number;starts:string|null;ends:string|null;available:boolean[]}
export type Advice={id:string;revision:number;expires:number;body:{button:string;target:Topic;title:string;text:string}}
export type Clock={zone:string|null;version:number;record:number;estimate:string[]}
export type Detail={clock?:Clock;browse?:{window?:{phase:'invited'|'active';by:string;id:string;url?:string;requested?:boolean}};care?:{count?:number;guide?:Advice};appointment?:Appointment|null;brief?:Brief|null;case:Case;brand:Brand;readByOther:number;events:Timeline[];more:boolean;decisions:Decision[]
  self:{side:Side;label:string;composer?:string;canAssign:boolean;canDisable:boolean;canInvite:boolean;managers?:Employee[];hasKey?:boolean;personal:{body:string;revision:number}}
  files:FileInfo[];documents:DocumentInfo[];draft?:Draft;seal?:string;transport:'local'|'relay'|'off'}
export type Channel='guide'|'call'
export type Mirror={narrow:boolean;blocks:[string,number,number,number,number][]}
export type GuideTopic=Topic|'care'
export type Signal={busy?:boolean;id:string;phase:'request'|'connecting'|'live';caller:string;live?:number;opened:number;expires:number;
  surface?:GuideTopic;focus?:{id:string;target:GuideTopic;anchor?:string};preview?:Mirror;followed?:string;incoming:boolean;outgoing:boolean;media:'audio'|'video'|null;
  sdp?:RTCSessionDescriptionInit;rtc?:RTCConfiguration;peerMuted?:boolean}
export type Pulse={transport:Detail['transport'];call:Signal|null;guide:Signal|null}
export type DeskProps={send:Send;run:Run;loading:boolean;d:Detail;show:(to:Route)=>void;warn:(message:string)=>void}
