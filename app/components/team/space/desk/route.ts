import type {TextRange} from './thread-matches'
import type {Channel} from '../cloud'
import type {Subject} from '../orbit/conversations'
import type {Board} from '../orbit/board-data'
import type {Lens} from '../orbit/projector'
import {stationKey} from '../orbit/conversations'
export const routes=['thread','search','dashboards','apps','connectors','mcp'] as const
export type DeskPage=typeof routes[number]
const boards:Board[]=['plan','dot','activity','team','links','wins','traffic','leads','finance','expenses','standards']
export const localClients=['codex','openclaw','hermes','qwencode'] as const
export type LocalClient=typeof localClients[number]
export type Scope={room?:Subject;overview?:boolean;board?:Board;thread?:string;metric?:number;channel?:Channel}
export type Desktop=Scope&{page:DeskPage;spatial?:true;query?:string;angle?:Lens;client?:LocalClient;service?:string;anchor?:number;span?:TextRange;app?:string;origin?:Desktop}
export function initialDesk():Desktop|undefined{
  const q=new URLSearchParams(location.search)
  if(q.has('room')||history.state?.bosTerminal||location.hash.startsWith('#bos-live='))return
  const page=routes.find(item=>item===q.get('desk'))
  if(page==='dashboards'&&q.get('report')==='overview')return {page,overview:true}
  if(page)return {page,board:page==='dashboards'?boards.find(b=>b===q.get('report')):undefined,room:page==='thread'?stationKey(q.get('topic') as Subject):undefined}
}
export function pageAddress(desktop?:Desktop){
  const u=new URL(location.href)
  u.searchParams.delete('desk')
  u.searchParams.delete('topic')
  u.searchParams.delete('report')
  if(desktop){
    u.searchParams.delete('room')
    u.searchParams.delete('panel')
    u.searchParams.set('desk',desktop.page)
    if(desktop.page==='dashboards'&&(desktop.overview||desktop.board))u.searchParams.set('report',desktop.overview?'overview':desktop.board!)
    if(desktop.page==='thread'&&desktop.room)u.searchParams.set('topic',desktop.room)
  }
  return u.pathname+u.search+u.hash
}
