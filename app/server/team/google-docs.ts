import {z} from 'zod'
import {body,conflict,fail,forbidden,input,invalid,line,parse,sha,type Team,type TeamEnv} from './access.ts'
import {grant} from './google.ts'
import {RequestDenied} from '../identity.ts'
import {once} from './workspace.ts'

// Only files created with or explicitly granted to this app are visible.
// Reads are fresh. No private titles, file text, or revisions in the local DB.
const file=z.string().regex(/^[\w-]{6,190}$/),tab=z.string().regex(/^[\w.-]{1,160}$/)
const revision=z.string().min(1).max(1024)
const text=z.string().max(24000).refine(v=>!/[\p{Cc}\uE000-\uF8FF]/u.test(v.replace(/[\n\t]/g,'')))
const command=z.discriminatedUnion('action',[
  z.object({action:z.literal('list'),page:z.string().min(1).max(4096).optional(),query:line(90).optional()}).strict(),
  z.object({action:z.literal('create'),title:line(180),id:z.uuid(),text:text.optional()}).strict(),
  z.object({action:z.literal('open'),file}).strict(),
  z.object({action:z.literal('edit'),id:z.uuid(),file,tab,revision,text}).strict(),
  z.object({action:z.literal('append'),id:z.uuid(),file,tab,revision,text:body(12000)}).strict()
])
const mime='application/vnd.google-apps.document'
const meta=z.object({id:file,name:z.string(),modifiedTime:z.string().optional(),trashed:z.boolean().optional(),
  mimeType:z.literal(mime),capabilities:z.object({canEdit:z.boolean().optional(),canDownload:z.boolean().optional()}).optional()})
const fields='id,name,modifiedTime,trashed,mimeType,capabilities(canEdit,canDownload)'
const page=z.object({files:z.array(meta).default([]),nextPageToken:z.string().optional()})
type Tab={tabId:string;title:string;childTabs?:Tab[];documentTab?:{body?:{content?:Record<string,unknown>[]}}}
const docTab:z.ZodType<Tab>=z.lazy(()=>z.object({tabId:tab,title:z.string().default(''),childTabs:z.array(docTab).optional(),
  documentTab:z.object({body:z.object({content:z.array(z.record(z.string(),z.unknown())).optional()}).optional()}).optional()}))
const doc=z.object({documentId:file,title:z.string(),revisionId:revision.optional(),tabs:z.array(docTab)})
type Google=Awaited<ReturnType<typeof grant>>
const params=(q:string,cursor?:string)=>new URLSearchParams({q,fields:'nextPageToken,files('+fields+')',spaces:'drive',pageSize:'60',
  orderBy:'modifiedTime desc',supportsAllDrives:'true',includeItemsFromAllDrives:'true',...cursor?{pageToken:cursor}:{}})
const compact=(x:z.infer<typeof meta>)=>({id:x.id,title:x.name,modified:x.modifiedTime,canEdit:x.capabilities?.canEdit===true})
async function list(g:Google,q:string,cursor?:string){
  const p=parse(page,await g.call('/files?'+params("trashed = false and mimeType = '"+mime+"'"+q,cursor)))
  return {rows:p.files.filter(r=>!r.trashed).map(compact),next:p.nextPageToken}
}
// Read text in order, including nested tables. A complex tab may be
// appended to but never replaced by a flattened text representation.
function view(t:Tab){
  let value='',simple=true,offset=1
  const read=(parts:Record<string,unknown>[],depth=0)=>{
    if(depth>8||parts.length>10000)throw invalid()
    for(const block of parts){
      if(block.sectionBreak&&block.endIndex===1)continue
      if(block.paragraph){
        const p=block.paragraph as {elements?:{textRun?:{content?:string};startIndex?:number;endIndex?:number;suggestedInsertionIds?:string[];suggestedDeletionIds?:string[]}[]}
        for(const e of p.elements??[]){
          const s=e.textRun?.content
          if(typeof s!=='string'||e.startIndex!==offset||e.endIndex!==offset+(s?.length??0)||e.suggestedDeletionIds?.length||e.suggestedInsertionIds?.length)simple=false
          if(typeof s==='string'){value+=s;offset+=s.length}
        }
      }else{
        simple=false
        const table=block.table as {tableRows?:{tableCells?:{content?:Record<string,unknown>[]}[]}[]}|undefined
        for(const row of table?.tableRows??[])for(const cell of row.tableCells??[])read(cell.content??[],depth+1)
      }
      if(value.length>240000)throw fail(413,'docs_limit','Виберіть коротший документ.')
    }
  }
  read(t.documentTab?.body?.content??[])
  const editable=simple&&value.endsWith('\n')&&value.length<=24001
  return {id:t.tabId,title:t.title,text:value.replace(/\n$/,''),editable}
}
async function open(g:Google,id:string){
  const record=parse(meta,await g.call('/files/'+id+'?'+new URLSearchParams({fields,supportsAllDrives:'true'})))
  if(record.trashed||record.id!==id)throw forbidden()
  let d:z.infer<typeof doc>
  try{
    d=parse(doc,await g.call('/documents/'+id+'?includeTabsContent=true'))
  }catch(err){
    if(!(err instanceof RequestDenied)||err.code!=='team_docs_api'||record.capabilities?.canDownload!==true)throw err
    // Only the file owner's authorized Drive preview is shown. Never upload
    // an export over the original. It can omit formatting and whole tabs.
    const raw=await g.call('/files/'+id+'/export?mimeType=text%2Fplain')
    if(typeof raw!=='string'||raw.length>240000)throw fail(413,'docs_limit','Виберіть коротший документ.')
    return {...compact(record),preview:true,canEdit:false,revision:undefined,
      tabs:[{id:'preview',title:record.name,text:raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n'),editable:false}]}
  }
  if(d.documentId!==id)throw forbidden()
  const tabs:ReturnType<typeof view>[]=[]
  function visit(items:Tab[],depth=0){
    if(depth>12)throw invalid()
    for(const t of items){tabs.push(view(t));visit(t.childTabs??[],depth+1)}
  }
  visit(d.tabs)
  return {...compact(record),preview:false,title:d.title,revision:d.revisionId,canEdit:!!d.revisionId&&!!record.capabilities?.canEdit,tabs}
}

// Docs indexes use UTF-16. Keep both ends on whole characters, and leave
// unrelated text/formatting, the final newline and sibling tabs untouched.
export function diffRequests(tabId:string,before:string,after:string){
  const a=Array.from(before),b=Array.from(after)
  let left=0,right=0
  while(left<a.length&&left<b.length&&a[left]===b[left])left++
  while(right<a.length-left&&right<b.length-left&&a[a.length-right-1]===b[b.length-right-1])right++
  const startIndex=a.slice(0,left).join('').length+1,endIndex=a.slice(0,a.length-right).join('').length+1
  const text=b.slice(left,b.length-right).join('')
  return [...endIndex>startIndex?[{deleteContentRange:{range:{tabId,startIndex,endIndex}}}]:[],
    ...text?[{insertText:{location:{tabId,index:startIndex},text}}]:[]]
}
// Create a native Google Doc with its initial text in one request. This
// keeps meeting notes writable even when only the Drive API is available.
function documentUpload(metadata:object,text:string){
  const boundary='bos-'+crypto.randomUUID()
  if(text.includes(boundary)||JSON.stringify(metadata).includes(boundary))throw invalid()
  return new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
    JSON.stringify(metadata),'\r\n--'+boundary+'\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n',
    text,'\r\n--'+boundary+'--\r\n'],{type:'multipart/related; boundary='+boundary})
}
export type DocPage=Awaited<ReturnType<typeof list>>
export type OpenDoc=Awaited<ReturnType<typeof open>>
export async function googleDocuments(req:Request,t:Team,env:TeamEnv){
  if(t.actor.mobileGrant||new URL(req.url).search)throw forbidden()
  const p=await input(req,command)
  const g=await grant(t,env,'docs')
  if(p.action==='list'){
    const name=p.query?.replaceAll('\\','\\\\').replaceAll("'","\\'")
    return list(g,name?" and name contains '"+name+"'":'',p.page)
  }
  if(p.action==='open')return open(g,p.file)
  if(p.action==='create'){
    const receipt=sha(JSON.stringify([t.workspace,t.key,g.subject,p.id]))
    const find=async()=>(await list(g," and appProperties has { key='bosRequest' and value='"+receipt+"' }")).rows[0]?.id
    let saved:string|undefined
    try{
      await once(t,p.id,'docs.create',p,async()=>{
        saved=await find()
        if(saved)return
        const metaData={name:p.title,mimeType:mime,appProperties:{bosRequest:receipt}}
        const upload=p.text?.trim()?documentUpload(metaData,p.text):null
        saved=parse(meta,await g.call('/files?'+(upload?'uploadType=multipart&':'')+
          'fields='+encodeURIComponent(fields),'POST',upload??metaData)).id
      })
    }catch(error){
      // A lost response may still have created the file. Reconcile by
      // the member-scoped operation key before offering any retry.
      if(error instanceof RequestDenied&&error.code!=='team_delivery')throw error
      saved=await find()
      if(!saved)throw error
    }
    saved??=await find()
    if(!saved)throw conflict()
    try{return await open(g,saved)}
    catch(error){
      // The Drive create was confirmed. A separate load can report an
      // editor error without encouraging a second creation or leaking text.
      if(error instanceof RequestDenied&&(error.status===401||error.status===404))throw error
      return {id:saved,created:true}
    }
  }
  const current=await open(g,p.file)
  const leaf=current.tabs.find(x=>x.id===p.tab)
  if(!current.canEdit||!leaf||p.action==='edit'&&!leaf.editable)throw forbidden()
  if(current.revision!==p.revision)throw conflict()
  const requests=p.action==='append'?[{insertText:{endOfSegmentLocation:{tabId:p.tab},
    text:(leaf.text?'\n':'')+p.text.replace(/\r\n?/g,'\n')}}]:diffRequests(p.tab,leaf.text,p.text)
  if(requests.length)await once(t,p.id,'docs.'+p.action,p,async()=>{
    await g.call('/documents/'+p.file+':batchUpdate','POST',{writeControl:{requiredRevisionId:p.revision},requests})
  })
  return open(g,p.file)
}
