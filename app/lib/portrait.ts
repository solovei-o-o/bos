export const themes=['role','goals','writing','preferences'] as const
export type Theme=typeof themes[number]
export const switches=['remember','recent','work','attachments'] as const
export type MemoryFlag=typeof switches[number]
export type MemoryItem={id:string;area:Theme;text:string;enabled:boolean;until:string|null;updated:string}
export type Memories={flags:Record<MemoryFlag,boolean>;items:MemoryItem[]}
export type MyContext=Memories&{revision:number}
export type Highlight={id:string;day:string;note:string;revision:number}
export const periods=['all','milestone','task','crm','chat','agent','finance','meeting','access'] as const
export type Period=typeof periods[number]
export type CareerEvent={key:string;at:string;kind:Exclude<Period,'all'>;code:string;title:string|null;link?:string;amount?:number;highlight?:Highlight}
export type CareerPage={events:CareerEvent[];next:string|null}
export const qualities=['completion','timing','steps','complex','urgent','sprints'] as const
export type Quality=typeof qualities[number]
export type Career={
  album:number[];badge:number|null;revision:number;since:string|null;first:string|null;today:string;days:{day:string;count:number}[]
  qualities:Record<Quality,number>;active:number;xp:number
  models:{engine:string;requests:number;completed:number;measured:number;input:number|null;output:number|null}[]
  pins:Highlight[];chats:number;meetings:number
}
