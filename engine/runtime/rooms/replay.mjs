// Deterministic training runs independent of the book, holdings or private
// scenario. Each decision uses only bars that closed before its fill.
import {one,requireThat} from './base.mjs'
import {candles,exact,find,priceAt,commission,total} from './markets.mjs'
export function replay(b,at){
  const {symbol,period,rule,fee,stop}=b
  requireThat(one(rule,['hold','cross'])&&one(period,['1m','15m','1h','1d'])&&exact(fee,200,0)&&exact(stop,2500,0))
  const m=find(symbol)
  const bars=candles({price:(_,t)=>priceAt(m,t)},symbol,period,at).slice(0,-1)
  const initial=1_000_000,events=[],line=[]
  let cash=initial,units=0,entry=0,peak=cash,worst=0,fees=0,stopped=false
  const sell=(index,price,reason)=>{
    const gross=total(price,units),cost=commission(gross,fee)
    cash+=gross-cost;fees+=cost
    events.push({index,reason,price,units,fee:cost,cash})
    units=entry=0
  }
  const mean=(index,count)=>bars.slice(index-count,index).reduce((s,x)=>s+x[4],0)/count
  for(let i=0;i<bars.length;i++){
    const [ts,open,,low,close]=bars[i]
    const enter=rule==='hold'||i>=12&&mean(i,4)>mean(i,12)
    if(!enter&&units)sell(i,open,'exit')
    if(!units&&enter&&!stopped&&i<bars.length-1){
      // Budget is at most 50% of available cents. Quantities round down.
      units=Number((BigInt(Math.floor(cash/2))*10000000000n)/BigInt(open))
      const gross=total(open,units),cost=commission(gross,fee)
      entry=open
      cash-=gross+cost;fees+=cost
      events.push({index:i,reason:'enter',price:open,units,fee:cost,cash})
    }
    const limit=stop?Math.floor(entry*(10000-stop)/10000):0
    if(units&&low<=limit){
      sell(i,Math.min(open,limit),'stop')
      stopped=true
    }
    if(units&&i===bars.length-1)sell(i,close,'end')
    const equity=cash+total(close,units)
    peak=Math.max(peak,equity)
    worst=Math.max(worst,Math.round(10000*(peak-equity)/peak))
    line.push([ts,close,equity])
  }
  return {line,events,terms:{rule,period,symbol,fee,stop},scores:{initial,cash,net:cash-initial,fees,worst,orders:events.length}}
}
