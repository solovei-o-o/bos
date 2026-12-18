import type {ChatTarget} from './messenger.ts'

// Local routing preferences only. No content is copied to a team thread.
export type ChatSource={
  provider:'telegram'|'slack';room:string;epoch:string;version:number;name:string;group:boolean
  to?:ChatTarget;at?:number;preview?:string;unread?:number;hidden?:boolean
}
export type ChatSources={
  rows:ChatSource[];telegram?:boolean;slack?:boolean;trouble?:('telegram'|'slack')[]
}
export const sourceKey=(r:Pick<ChatSource,'provider'|'epoch'|'room'>)=>[r.provider,r.epoch,r.room].join('.')
export type OutsideLine={at:string;source:ChatSource;id:string;author:string;mine:boolean;text:string;edited:boolean}
