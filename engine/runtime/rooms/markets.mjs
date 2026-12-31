import {requireThat,one} from './base.mjs'
import {instruments} from './instruments.mjs'

const table=new Map(instruments.map(([id,name,group,country,price],i)=>[id,{id,name,group,country,price,i}]))
export function find(symbol){
  return requireThat(table.get(symbol))
}
export const exact=(n,max=1e12,min=1)=>Number.isSafeInteger(n)&&n>=min&&n<=max

// Everything that touches a balance is integer USD cents. Prices and
// quantities are millionths. Round half up with arbitrary-precision products.
export function multiply(x,y,divisor){
  const d=BigInt(divisor)
  const result=Number((BigInt(x)*BigInt(y)+d/2n)/d)
  requireThat(exact(result,Number.MAX_SAFE_INTEGER,0),422,'too_large')
  return result
}
export const total=(price,units)=>multiply(price,units,10_000_000_000)
export function commission(gross,bps){return multiply(gross,bps,10000)}
// Independent, replayable path for each practice instrument, sampled at
// five-second intervals. The personal scenario never changes another book.
export function priceAt(m,at){
  const t=Math.floor(at/5000)*5
  const k=m.i*15.817
  const change=.008*Math.sin(t/290+k)+.006*Math.sin(t/96+k+.4)+.0019*Math.sin(t/22+k*.4)
    +.021*Math.sin(t/4700+k*.3)+.033*Math.cos(t/60000+k*5)+.01*Math.cos(t/970+k*.5)
    +.00076*Math.cos(t*1.49+k)
  return Math.max(1,Math.round(m.price*(1+change)))
}
export function prices(db,book){
  const prefs=book?db.prepare('SELECT * FROM bos_practice_preferences WHERE book=?').all(book.id):[]
  const map=new Map(prefs.map(row=>[row.symbol,row]))
  const price=(symbol,at)=>map.get(symbol)?.scenario??priceAt(find(symbol),at)
  return {map,price}
}
export function marketList(tape,now){
  return Array.from(table.values(),m=>{
    const p=tape.map.get(m.id)
    return {symbol:m.id,name:m.name,group:m.group,country:m.country,price:tape.price(m.id,now),previous:priceAt(m,now-86400000),
      pinned:!!p?.watch,scenario:!!p?.scenario,alert:p?.alert??null,direction:p?.direction??null,hit:p?.hit??null}
  })
}
export function candles(tape,symbol,period,at){
  const m=find(symbol)
  requireThat(one(period,['1m','15m','1h','1d']))
  const step={'1m':60,'15m':900,'1h':3600,'1d':86400}[period]*1000,last=Math.floor(at/step)*step
  return Array.from({length:84},(_,i)=>{
    const start=last+(i-83)*step,until=Math.min(at,start+step)
    const open=priceAt(m,start),close=i===83?tape.price(symbol,at):priceAt(m,until)
    const points=[open,close]
    for(let k=1;k<=11;k++)points.push(priceAt(m,start+(until-start)*k/12))
    return [start,open,Math.max(...points),Math.min(...points),close]
  })
}
