// Local, read-only evidence. Never return the raw response, IDs or free text to the UI.
export type Review={
  http:number
  code?:string
  outcome:'unconfirmed'|'reported'|'rejected'
  reason?:'country'|'brand'|'access'
}
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const decimal=(v:unknown)=>typeof v==='string'||Number.isSafeInteger(v)?String(v):''
const invalid=():never=>{throw Error('unmatched_receipt')}

function archive(raw:string){
  const lines=raw.split(/\r?\n/).map(x=>x.trim())
  const field=(pattern:RegExp,optional=false)=>{
    const values=lines.map(l=>l.match(pattern)?.[1]).filter((v):v is string=>v!==undefined)
    if(!values.length&&optional)return undefined
    if(new Set(values).size!==1)invalid()
    return values[0]
  }
  const campaign=field(/^CampaignID\s*=\s*(\d+)$/i)
  const heading=field(/^Dr Tracker campaign (\d+)\s*\|/i)
  if(heading!==campaign)invalid()
  const clickid=field(/^ClickID\s+(?:=\s*)?(\S+)$/i)
  const http=Number(field(/^HTTP (\d{3})$/))
  const ret_code=field(/^ret_code\s*=\s*["']?(\d{3})["']?$/)
  const ret_valid=field(/^ret_valid\s*=\s*(true|false)$/)==='true'
  const ret_message=field(/^ret_message\s*=\s*(.*)$/,true)
  const leadid=field(/^leadid\s*=\s*(\S+)$/i,true)
  if(leadid&&lines.some(l=>/^No leadid was returned/i.test(l)))invalid()
  const source=field(/^P1\s*=\s*(\S+)$/i,true)
  return {campaign,clickid,source,http,body:{clickid,ret_code,ret_valid,ret_message,leadid}}
}
export function reviewReceipt(raw:string,click:string,partner:string,source?:string):Review{
  if(!raw||raw.length>65536||!uuid.test(click))invalid()
  const campaign=/^Dr Tracker\s+([1-9]\d{0,11})$/i.exec(partner)?.[1]
  if(!campaign)invalid()
  const data=raw.trimStart().startsWith('{')?JSON.parse(raw):archive(raw)
  if(!data||decimal(data.campaign)!==campaign||typeof data.clickid!=='string'||
    data.clickid.toLowerCase()!==click.toLowerCase())invalid()
  if(data.source!=null&&(!source||typeof data.source!=='string'||data.source.toLowerCase()!==source.toLowerCase()))invalid()
  const {http,body}=data
  if(!Number.isInteger(http)||http<100||http>599||!body||typeof body!=='object'||Array.isArray(body))invalid()
  if(body.clickid!=null&&String(body.clickid).toLowerCase()!==click.toLowerCase())invalid()
  const result=decimal(body.ret_code)
  const code=/^\d{3}$/.test(result)?result:undefined
  const base={http,code}
  if(http===401||http===403)return {...base,outcome:'unconfirmed',reason:'access'}
  if(http>=200&&http<300){
    if(code?.startsWith('4')){
      const msg=typeof body.ret_message==='string'?body.ret_message.trim():''
      const reason=/^(?:ERROR!\s*)?NO BRANDS? FOUND(?: IN THE CAMPAIGN)?[.!]?$/i.test(msg)?'brand':
        /^Default Blocked Country - [A-Z]{2}$/i.test(msg)?'country':undefined
      return {...base,outcome:'rejected',reason}
    }
    const lead=decimal(body.leadid)
    if((code==='200'||code==='201')&&body.ret_valid===true&&lead.length<=256&&
       !!lead&&!/[\s\x00-\x1f]/.test(lead)&&!/^(?:0|null|false|undefined|-)$/i.test(lead))
      return {...base,outcome:'reported'}
  }
  return {...base,outcome:'unconfirmed'}
}
