import type {Person} from './payables.ts'

export const funds='/api/team/treasury'
export const tronNetwork='tron:0x2b6653dc'
export const accountPath=(slot:number)=>"m/44'/195'/"+slot+"'/0/0"
export const orderStates=['proposed','cleared','quoted','dispatch','sent','uncertain','rejected','checking','void'] as const
export type OrderStage=typeof orderStates[number]
export type WalletProof={source:'core'|'connect';family:string;slot:number;created:string}
export type Wallet={id:string;name:string;address:string;active:boolean;checked:string|null;balance:string|null;link:WalletProof|null}
export type Treasury={workspace:string;seat:string;wallets:Wallet[];projectId:string|null;canSign:boolean;transfersEnabled:boolean}
export type Challenge={message:string;nonce:string;expires:number;token:string}
export type Details={source:WalletProof['source'];address:string;name:string;family:string;slot:number;since:string}
export type PaymentFields={sender:string;recipient:string;amount:string;fee:number;block:string;timestamp:number;expiration:number}
export type Quote=PaymentFields&{tx:string}
export type Order={id:string;revision:number;wallet:string;request:string;state:OrderStage;sender:string;recipient:string;amount:string;
  vendor:string;invoice:string;fee:number;created:string;updated:string;expires:number;proposed:Person;reviewer:Person|null;tx:string|null;
  quote:Quote|null;reason:string;onChain:boolean;canApprove:boolean;canCancel:boolean;canSign:boolean;canReview:boolean;canRelease:boolean}
export type Orders={orders:Order[];enabled:boolean}
