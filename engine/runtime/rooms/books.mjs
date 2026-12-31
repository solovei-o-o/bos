import {time,requireThat,available,uid,current,single} from './base.mjs'
import {total,multiply,exact} from './markets.mjs'

export const account=(ctx,id)=>available(typeof id==='string'&&ctx.db.prepare('SELECT * FROM bos_practice_books WHERE person=? AND id=?').get(ctx.person,id))
export const books=ctx=>ctx.db.prepare(`SELECT b.id,b.label,b.cash,b.fee,b.slip,b.revision FROM bos_practice_books b
  LEFT JOIN bos_coaching c ON c.room=? WHERE b.person=?
  ORDER BY CASE b.id WHEN c.main THEN 0 WHEN c.trial THEN 1 ELSE 2 END,b.created,b.id`).all(ctx.room?.id??null,ctx.person)
export const pending=(db,id)=>db.prepare(`SELECT * FROM bos_practice_orders WHERE book=? AND status='open' ORDER BY created,id`).all(id)
export const holding=(db,id,symbol)=>db.prepare('SELECT * FROM bos_practice_holdings WHERE book=? AND symbol=?').get(id,symbol)??{units:0,basis:0}
export const reserved=list=>list.reduce((v,o)=>v+(o.side==='buy'?o.reserve:0),0)
export const locked=(list,symbol)=>list.reduce((v,o)=>v+(o.side==='sell'&&o.symbol===symbol?o.units:0),0)
export function post(db,book,{operation=uid(),kind,symbol=null,units=0,price=null,delta,basis=0,capital=0,gain=0,fee=0}){
  const after=book.cash+delta
  requireThat(exact(after,1e12,0),409,'cash_limit')
  requireThat([delta,basis,capital,gain,units,fee].every(Number.isSafeInteger)&&delta+basis+fee===capital+gain,409,'unbalanced')
  current(db.prepare('UPDATE bos_practice_books SET cash=?,revision=revision+1 WHERE id=? AND revision=?')
    .run(after,book.id,book.revision).changes===1)
  db.prepare(`INSERT INTO bos_practice_journal(book,operation,kind,symbol,units,price,delta,basis,capital,gain,fee,balance,created)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(book.id,operation,kind,symbol,units,price,delta,basis,capital,gain,fee,after,time())
  book.cash=after;book.revision++
}
export function createBook(ctx,b){
  const {db}=ctx
  requireThat(single(b.label,40)&&exact(b.opening,100_000_000,0)&&b.paper===true)
  requireThat(books(ctx).length<20,409,'book_limit')
  current(!books(ctx).some(row=>row.label.toLowerCase()===b.label.toLowerCase()))
  const id=uid()
  db.prepare('INSERT INTO bos_practice_books(id,person,label,cash,created) VALUES(?,?,?,0,?)').run(id,ctx.person,b.label,time())
  post(db,account(ctx,id),{kind:'open',delta:b.opening,capital:b.opening})
  return {id}
}
export function funds(ctx,book,b){
  requireThat(exact(b.cents,100_000_000)&&b.confirm===true&&b.paper===true)
  const operation=uid(),delta=b.kind==='add'?b.cents:-b.cents
  requireThat(['add','remove','transfer'].includes(b.kind))
  requireThat(book.cash+delta>=reserved(pending(ctx.db,book.id)),409,'not_enough_cash')
  const target=b.kind==='transfer'?account(ctx,b.to):null
  current(!target||target.id!==book.id)
  post(ctx.db,book,{kind:target?'out':b.kind,operation,delta,capital:delta})
  if(target)post(ctx.db,target,{kind:'in',operation,delta:-delta,capital:-delta})
  return {id:operation}
}
export function journal(db,book,before,limit=40){
  requireThat(exact(before,Number.MAX_SAFE_INTEGER))
  return db.prepare(`SELECT seq,operation,kind,symbol,units,price,delta,basis,capital,gain,fee,balance,created
    FROM bos_practice_journal WHERE book=? AND seq<? ORDER BY seq DESC LIMIT ?`).all(book.id,before,limit)
}
export function overview(db,book,tape,at){
  const list=pending(db,book.id)
  const holdings=db.prepare('SELECT symbol,units,basis FROM bos_practice_holdings WHERE book=? AND units>0 ORDER BY symbol').all(book.id)
    .map(h=>{
      const price=tape.price(h.symbol,at),value=total(price,h.units),free=h.units-locked(list,h.symbol)
      return {...h,price,value,pnl:value-h.basis,free,average:multiply(h.basis,10000000000,h.units)}
    })
  const j=db.prepare(`SELECT coalesce(sum(delta),0) cash,coalesce(sum(basis),0) basis,coalesce(sum(capital),0) capital,
    coalesce(sum(gain),0) gain,coalesce(sum(fee),0) fees,count(*) postings FROM bos_practice_journal WHERE book=?`).get(book.id)
  const holdMap=new Map(holdings.map(h=>[h.symbol,h]))
  const symbols=db.prepare(`SELECT symbol,sum(basis) basis,sum(units) units FROM bos_practice_journal
    WHERE book=? AND symbol IS NOT NULL GROUP BY symbol`).all(book.id)
  const value=holdings.reduce((v,h)=>v+h.value,0),basis=holdings.reduce((v,h)=>v+h.basis,0)
  const equity=book.cash+value,free=book.cash-reserved(list)
  const balanced=free>=0&&j.cash===book.cash&&basis===j.basis&&j.cash+basis+j.fees===j.capital+j.gain&&
    holdings.every(h=>h.free>=0)&&symbols.every(s=>(holdMap.get(s.symbol)?.basis??0)===s.basis&&(holdMap.get(s.symbol)?.units??0)===s.units)
  return {holdings,totals:{...j,balanced,equity,free,value,net:equity-j.capital,unrealized:value-basis},
    orders:[...list,...db.prepare("SELECT * FROM bos_practice_orders WHERE book=? AND status!='open' ORDER BY updated DESC LIMIT 35").all(book.id)],
    journal:journal(db,book,Number.MAX_SAFE_INTEGER)}
}
