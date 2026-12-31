// Deliberately small, exact desktop arithmetic. Never parse markup, programs,
// currency, rates or prose as expressions. No eval and no silent rounding.
const lead=/^(?:(?:порахуй(?:те)?|скільки буде|обчисли|посчитай|сколько будет|вычисли|what is|calculate|compute|כמה זה|חשב)(?: будь ласка)?[: ,]+|запиши одним числом результат )/u
const tail=/[?\s!,.:]*(?:напиши тільки відповідь цифрами|тільки число|відповідь цифрами|лише число|только число|ответ цифрами|reply with digits only|reply with only the result|return digits only|digits only|just the number|רק מספר)[?!. ]*$/u
const previous=/^(?:якою була твоя відповідь|яка була відповідь|какой был ответ|what was (?:your|the) (?:last )?answer)[?.! ]*(?:напиши тільки одне число|тільки число|только число|digits only)?[?.! ]*$/iu
const requireValue=condition=>{if(!condition)throw Error('Not a simple expression')}

function arithmetic(input){
  if(typeof input!=='string'||input.length>240||/[\r\n]/.test(input))return
  const txt=input.toLowerCase().trim().replace(/[ \t]+/g,' ')
  const expr=txt.replace(lead,'').replace(tail,'').replace(/[?! ]*$/u,'').replace(/=$/,'').trim()
    .replaceAll('−','-').replaceAll('×','*').replaceAll('÷','/')
  if(!/^[\d ()+*/.,-]+$/.test(expr)||expr.includes(',')&&expr.includes('.'))return
  if(!lead.test(txt)&&/^\+?\d+(?:[/-]\d+)+$/.test(expr)&&/[-/]/.test(expr))return
  // Even with a verb, avoid interpreting calendar dates or a phone number.
  if(/^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}$/.test(expr)||/^\+?\d{5,}[- ]\d{2,}/.test(expr))return
  const tokens=expr.match(/\d+(?:[.,]\d+)?|[^\s]/g)
  if(!tokens||tokens.length>64)return
  let i=0,ops=0
  function atom(depth){
    requireValue(depth<10)
    const sign=tokens[i]==='-'?-1n:1n
    if(tokens[i]==='+'||tokens[i]==='-')i++
    if(tokens[i]==='('){
      i++
      const [a,b]=sum(depth+1)
      requireValue(tokens[i++]===')')
      return [sign*a,b]
    }
    const token=tokens[i++]
    requireValue(/^\d{1,15}(?:[.,]\d{1,8})?$/.test(token)&&!/^[1-9]\d{0,2}[.,]\d{3}$/.test(token))
    return [sign*BigInt(token.replace(/[.,]/,'')),10n**BigInt(token.split(/[.,]/)[1]?.length||0)]
  }
  function product(depth){
    let [a,b]=atom(depth)
    while(tokens[i]==='*'||tokens[i]==='/'){
      const divide=tokens[i++]==='/'
      const [x,y]=atom(depth)
      requireValue(++ops<=20&&(!divide||x!==0n))
      a*=divide?y:x
      b*=divide?x:y
    }
    return [a,b]
  }
  function sum(depth){
    let [a,b]=product(depth)
    while(tokens[i]==='+'||tokens[i]==='-'){
      const sign=tokens[i++]==='-'?-1n:1n
      const [x,y]=product(depth)
      requireValue(++ops<=20)
      a=a*y+sign*x*b
      b*=y
    }
    return [a,b]
  }
  try{
    const [a,b]=sum(0)
    if(i!==tokens.length||!ops)return
    const scale=10n**16n
    if(a*scale%b!==0n)return
    const n=a*scale/b
    const text=(n<0n?-n:n).toString().padStart(17,'0')
    const fraction=text.slice(-16).replace(/0+$/,'')
    return (n<0n?'-':'')+text.slice(0,-16)+(fraction?(expr.includes(',')?',':'.')+fraction:'')
  }catch{return}
}
export function calculate(text,turn=[]){
  if(turn?.length===2&&previous.test(text.trim())){
    const recent=arithmetic(turn[0].content)
    return recent!==undefined&&recent===turn[1].content?recent:undefined
  }
  return arithmetic(text)
}
