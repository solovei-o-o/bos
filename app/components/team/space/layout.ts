import type {XYZ,Art} from './kit'

// The object shelf and its accessible list always page together.
export const shelfSize=5
export type SceneName='core'|'workspace'
export type Shape='nucleus'|'sales'|'traffic'|'trading'|'office'|'links'|'access'|'notes'|'agenda'|'ledger'|'tasks'|'focus'|'team'|'agent'
export type Mount={tip:XYZ;center:XYZ;dock:XYZ;footprint:number}
export type World={
  spots:Mount[]
  bounds:XYZ[]
  at:number
  slope:number
  paint:(seconds:number,delta:number,selected:number,still:boolean,yaw:number,pulse?:string)=>void
  // Only for the walk-in lens, not compact or classic layouts. Anchors are
  // world points: the HTML hit targets and 3D models share a projection.
  deck?:(depth:number,seat:number,dt:number,still:boolean,time:number,controls:boolean,hall:number)=>import('three').Vector3[]
}
export type Assembly=(art:Art,shapes:Shape[])=>World
// Matching DOM and materials keep the same location identifiable in 2D and 3D.
export const colours=['#b9a4ff','#ffb88b','#7ed5fc','#76f1cb','#94acff','#e9aafa','#ffdd84']
export const offices:XYZ[]=[[0,0,0],[-4.16,0,-2.27],[0,0,-2.27],[4.16,0,-2.27],[-4.16,0,2.27],[0,0,2.27],[4.16,0,2.27]]
export const platforms:XYZ[]=[[0,0,0],[-3.75,0,-3.89],[3.75,0,-3.89],[6,0,0],[3.75,0,3.89],[-3.75,0,3.89],[-6,0,0]]
export const angle=2*Math.PI
