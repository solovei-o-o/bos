import {buyingPath} from './buying';

export const buyerFinanceHistoryPath=buyingPath+'/finance-history';
export type BuyerFinanceHistory={
  currency:'USD';
  funding:{id:string;name:string;fundedMinor:number;feeMinor:number;setupMinor:number;spentMinor:number;balanceMinor:number}[];
  topups:{id:string;fundingId:string;day:string;amountMinor:number}[];
  spend:{id:string;fundingId:string;sourceId:string;sourceName:string;project:string;day:string;label:string;amountMinor:number;revision:number}[];
  snapshots:{id:string;reportId:string;version:number;kind:string;occurredAt:string;from:string|null;to:string|null;fundingId:string|null;
    legacyTopupId:string|null;topupMinor:number|null;feeMinor:number|null;setupMinor:number|null;spendMinor:number|null;balanceAfterMinor:number|null}[];
};
