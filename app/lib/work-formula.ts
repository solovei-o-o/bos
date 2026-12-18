import {custom,customId,value,type Field,type Settings,type Task} from './work-views.ts'

export type Formula={id:string;name:string;unit:string;expr:string;args:string[]}
export const operands=['estimate','tracked','percent','points','blockers','days','remaining','steps','doneSteps'] as const
export const variable=(i:number)=>String.fromCharCode(65+i)
export const formulaKey=(id:string)=>custom('calc-'+id)
export const derived=(key:string)=>key.startsWith('f:calc-')
export const physical=(key:string)=>!!customId(key)&&!derived(key)
export const bindings=(fields:Field[])=>[...operands,...fields.filter(f=>
  !f.archived&&['number','money'].includes(f.kind)&&!derived(custom(f.id))).map(f=>custom(f.id))]
type NumberOrEmpty=number|null
type Getter=(values:NumberOrEmpty[])=>NumberOrEmpty
const checked=(n:number)=>Number.isFinite(n)&&Math.abs(n)<=1e14?n:null

// A small arithmetic language, with no property access, eval, JavaScript or
// dynamic calls. Parse once per column. A blank is different from zero.
export function compile(expr:string,arity:number):Getter|null {
  if(!expr.trim()||expr.length>180||arity<1||arity>8||!/^[\d.A-Za-z+(),*/ \-]+$/u.test(expr))return null
  const parts=expr.toUpperCase().match(/(?:\d+(?:\.\d+)?|\.\d+)|[A-Z]+|[^ ]/gu)??[]
  if(parts.length>110)return null
  let pos=0,hasInput=false
  const take=()=>parts[pos++]??''
  function need(token:string){if(take()!==token)throw Error('syntax')}
  function factor(depth:number):Getter{
    if(depth>12)throw Error('depth')
    const next=take()
    if(next==='('){const x=expression(depth+1);need(')');return x}
    if(next==='-'||next==='+'){
      const x=factor(depth+1)
      return values=>{const n=x(values);return n===null?null:next==='-'?-n:n}
    }
    if(/^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(next)&&checked(Number(next))!==null)return ()=>Number(next)
    if(/^[A-H]$/u.test(next)){
      const index=next.charCodeAt(0)-65
      if(index>=arity)throw Error('index')
      hasInput=true
      return values=>values[index]??null
    }
    if(!['ABS','ROUND','MIN','MAX'].includes(next))throw Error('syntax')
    need('(')
    const left=expression(depth+1)
    const right=parts[pos]===','?(take(),expression(depth+1)):null
    need(')')
    if((next==='ABS'&&right)||(!right&&['MIN','MAX'].includes(next)))throw Error('arity')
    return values=>{
      const a=left(values),b=right?right(values):0
      if(a===null||b===null)return null
      if(next==='ABS')return Math.abs(a)
      if(next==='MIN')return Math.min(a,b)
      if(next==='MAX')return Math.max(a,b)
      if(!Number.isInteger(b)||b<0||b>6)return null
      return checked(Math.round((a+Number.EPSILON)*10**b)/10**b)
    }
  }
  function pair(a:Getter,op:string,b:Getter):Getter{
    return values=>{
      const x=a(values),y=b(values)
      if(x===null||y===null||op==='/'&&y===0)return null
      return checked(op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:x/y)
    }
  }
  function product(depth:number):Getter{
    let left=factor(depth)
    while(parts[pos]==='*'||parts[pos]==='/')left=pair(left,take(),factor(depth))
    return left
  }
  function expression(depth:number):Getter{
    let left=product(depth)
    while(parts[pos]==='+'||parts[pos]==='-')left=pair(left,take(),product(depth))
    return left
  }
  try{
    const tree=expression(0)
    return hasInput&&pos===parts.length?tree:null
  }catch{return null}
}
export function evaluate(f:Formula,fields:Field[],today:string){
  const legal=bindings(fields)
  const tree=f.args.every(k=>legal.includes(k))?compile(f.expr,f.args.length):null
  if(!tree)return null
  return (r:Task)=>{
    const args=f.args.map(k=>{
      if(k==='steps'||k==='doneSteps')return r[k]
      if(k==='days')return 1+Math.round((Date.parse(r.endDate)-Date.parse(r.startDate))/86400000)
      if(k==='remaining')return Math.round((Date.parse(r.endDate)-Date.parse(today))/86400000)
      const n=value(r,k,today)
      return typeof n==='number'?n:null
    })
    const result=tree(args)
    return result===null?null:checked(result)
  }
}
export function compute(rows:Task[],defs:Field[],formulas:Formula[]|undefined,today:string){
  if(!formulas?.length)return {items:rows,fields:defs}
  const mapped=formulas.map(f=>({id:customId(formulaKey(f.id)),run:evaluate(f,defs,today),name:f.name,unit:f.unit}))
  const fields:Field[]=[...defs,...mapped.map(f=>({name:f.name,id:f.id,unit:f.unit,kind:'number' as const,
    archived:false,choices:[],revision:0}))]
  const items=rows.map(t=>{
    const computed:Record<string,number>={}
    for(const f of mapped){
      const result=f.run?.(t)
      if(result!=null)computed[f.id]=result
    }
    return {...t,computed}
  })
  return {items,fields}
}
// Remove dependent prompts as well as the column. A deleted metric must
// never silently change to a count or turn a filtered total into "all".
export function withoutFormula(cfg:Settings,id:string):Partial<Settings>{
  const key=formulaKey(id)
  return {
    formulas:cfg.formulas?.filter(f=>f.id!==id),columns:cfg.columns.filter(k=>k!==key),
    widths:Object.fromEntries(Object.entries(cfg.widths).filter(([k])=>k!==key)),
    sort:cfg.sort.filter(s=>s.key!==key),rules:cfg.rules.filter(r=>r.key!==key),
    cards:cfg.cards.filter(c=>c.metric!==key&&!c.rules.some(r=>r.key===key))
  }
}
