// The workspace holds only opted-in turns, never an API key or a local transcript.
export const agentPath='/api/team/connected-agent'
export const providers=['codex','research','claude'] as const
export type Provider=typeof providers[number]
export const providerName:Record<Provider,string>={codex:'ChatGPT · Codex',research:'Codex · Web',claude:'Claude'}
export type TurnState='waiting'|'running'|'done'|'failed'|'cancelled'|'expired'
export type Turn={
  id:string;engine:Provider;state:TurnState;prompt:string;context:string;answer:string|null;model:string|null
  input:number|null;output:number|null;cached:number|null;requested:number;started:number|null;finished:number|null
}
export type Brain={model:string;persistent:boolean}
export type Availability={brain?:Brain;device:string|null;engines:Provider[];seen:number|null;work?:'auto'|'paused'}
export type Connected=Availability&{messages:Turn[];earlier:boolean;attachments?:boolean}
export type Usage={engine:Provider;requests:number;completed:number;observed:number;input:number|null;output:number|null;
  cached:number|null;average:number|null;running:number;member:string;name:string}
export const maxPrompt=900
export const maxContext=1640
export const ttl=70000
export const queueAge=2*60*1000
export const timeout=12*60*1000
