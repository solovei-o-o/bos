export type WorkState='planned'|'active'|'blocked'|'done'
export type Beacon='focus'|'free'|'talk'
export type SpatialCard={id:string;title:string;day:string;status:WorkState;revision:number;updated:string;waiting:string[]}
export type Partner={id:string;revision:number;label:string;role:string;unread:number;beacon?:Beacon;card?:SpatialCard}
export type Floor={peers:Partner[];mine:SpatialCard[];shared?:Beacon;more:boolean}
