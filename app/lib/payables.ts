import type {Currency} from './team.ts'

export const kinds=['invoice','receipt','payment','order','other'] as const
export type DocKind=typeof kinds[number]
export const formats=['application/pdf','image/png','image/jpeg'] as const
export type Support={id:string;type:typeof formats[number];name:string;kind:DocKind;size:number;uploaded:string;by:string;checksum:string}
export const stages=['missing','hold','review','approved','verify','settled'] as const
export type Phase=typeof stages[number]
export const issues=['amount','currency','receipt','invoiceFile','receiptFile','beneficiary','sharedInvoice'] as const
export type Issue=typeof issues[number]
export const actions=['submit','clarify','accept','attach','confirm','return','reverse','cancel'] as const
export type Event=typeof actions[number]
export type Review={vendor:string;invoice:string;order:string;issued:string;received:string;receipt:string;
  invoiceAmount:string;receivedAmount:string;currency:Currency;beneficiary:string;costCenter:string;
  invoiceFile:string|null;receiptFile:string|null;memo:string}
export type Proof={day:string;reference:string;file:string|null;amount:string;currency:Currency;transfer:string|null}
export type Person={key:string;name:string}
export type Approval=Review&{maker:Person;issues:Issue[];reason:string;proof:Proof|null;submittedBy:Person|null;controller:Person|null;
  verifier:Person|null;booked:string|null;settled:string|null}
export type EventRow={action:Event;at:string;person:string;revision:number;reason:string;digest:string;previous:string}
export type Account='payable'|'bank'|'wallet'|'expense'|'media'
export type Posting={id:string;request:string;revision:number;day:string;debit:Account;credit:Account;amount:string;currency:Currency;
  reverses:string|null;by:string;at:string}
export type Transaction={id:string;time:number;tx:string;sender:string;recipient:string;amount:string}
export type Payable={id:string;askRevision:number;purpose:string;currency:Currency;amount:string;category:string;department:string;due:string;name:string;
  revision:number;stage:Phase;updated:string;maker:string|null;issues:Issue[];reason:string;reference:string|null;account:string|null;
  mine:boolean;late:boolean;canFile:boolean;canDecide:boolean;canPay:boolean;canVerify:boolean}
export type Dossier=Omit<Payable,'reference'|'account'>&{
  documents:Support[];invoice:Approval|null;trail:EventRow[];transactions:Transaction[];entries:Posting[];canReverse:boolean;canCancel:boolean;full:boolean}
export type Queue={rows:Payable[];totals:{code:Currency;outstanding:string;late:string;ready:string;count:number}[];
  counts:Record<Phase,number>;late:number;next:number;total:number;page:number;more:boolean;today:string}
export const periodActions=['lock','endorse','reopen','decline'] as const
export type Monthly={month:string;state:'open'|'checking'|'closed'|'reopening';revision:number;canEndorse:boolean;proposedBy:string|null;
  events:{action:typeof periodActions[number];reason:string;at:string;by:string}[]
  lockedByLater:boolean;pending:number;totals:{code:Currency;debit:string;credit:string;booked:string;settled:string;balance:string;opening:string}[];
  hash:string;entries:Posting[];more:boolean;count:number;page:number}
export const pre='/api/team/payables'
export const caseLink=(id:string)=>'/crm?view=finance&show=payables&item='+encodeURIComponent(id)
