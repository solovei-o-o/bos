export function amountToMinor(raw:string) {
  const value=raw.trim().replace(',','.');
  if (!value) return null;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value)) throw new Error('invalid_amount');
  const [units,cents='']=value.split('.');
  const result=Number(units)*100+Number(cents.padEnd(2,'0'));
  if (result>100_000_000_000) throw new Error('invalid_amount');
  return result;
}
export function grossMargin(price:number|null,cost:number|null) {
  if (price===null || cost===null) return null;
  const minor=price-cost;
  return {minor,basisPoints:price===0?null:Math.round(minor*10_000/price)};
}
