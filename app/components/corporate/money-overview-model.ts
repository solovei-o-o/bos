import type {FinanceReport} from './finance-types';
import type {PaymentCalendar,PlannedPayment} from './payment-types';

export function inMoneyBranch(id:string,selected:string,nodes:FinanceReport['nodes']):boolean {
  if(!selected)return true;
  let current:string|null=id;
  const seen=new Set<string>();
  while(current&&!seen.has(current)){
    if(current===selected)return true;
    seen.add(current);
    current=nodes.find(node=>node.id===current)?.parentId??null;
  }
  return false;
}

export function selectedMoneyPlans(rows:PlannedPayment[],currency:string,branch:string,nodes:FinanceReport['nodes']){
  return rows.filter(row=>row.currency===currency&&row.state==='planned'&&inMoneyBranch(row.nodeId,branch,nodes));
}

export function sumMoney(values:number[]):number{
  let total=0;
  for(const value of values){
    if(!Number.isSafeInteger(value)||!Number.isSafeInteger(total+value))throw new Error('finance_total_out_of_range');
    total+=value;
  }
  return total;
}

export function moneyCalendarTotalsKey(totals:PaymentCalendar['totals']):string{
  const currencies=new Set<string>();
  for(const row of totals){
    if(currencies.has(row.currency)||!Number.isSafeInteger(row.planned)||!Number.isSafeInteger(row.recorded)||row.planned<0||row.recorded<0)throw new Error('Invalid calendar totals.');
    currencies.add(row.currency);
  }
  return JSON.stringify([...totals].sort((a,b)=>a.currency.localeCompare(b.currency)).map(row=>[row.currency,row.planned,row.recorded]));
}

export function assertMoneyCalendarComplete(rows:PlannedPayment[],totals:PaymentCalendar['totals']):void{
  const actual=new Map<string,PaymentCalendar['totals'][number]>();
  for(const row of rows){
    if(row.state==='cancelled')continue;
    const current=actual.get(row.currency)??{currency:row.currency,planned:0,recorded:0};
    current[row.state]=sumMoney([current[row.state],row.amountMinor]);
    actual.set(row.currency,current);
  }
  if(moneyCalendarTotalsKey([...actual.values()])!==moneyCalendarTotalsKey(totals))throw new Error('Calendar rows do not reconcile with its totals.');
}
