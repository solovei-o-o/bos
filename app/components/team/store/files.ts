import {combine,resolveSelection,selection,type Installed,type Selection} from '../../../lib/package-catalog.ts'

// The browser only reads a strict list of known identifiers. External URLs,
// executable content, passwords, ACLs and tenant data have no representation.
const max=8192
export async function readFiles(files:File[]):Promise<Installed>{
  if(!files.length||files.length>128)throw Error('invalid_package')
  let result=resolveSelection(selection())
  for(const file of files){
    if(file.size>max||!file.name.toLowerCase().endsWith('.bos.json'))throw Error('invalid_package')
    result=combine(result,resolveSelection(JSON.parse(await file.text())))
  }
  return result
}
export function download(data:Selection,label:string){
  resolveSelection(data)
  const link=document.createElement('a')
  link.download='bOS-'+label+'.bos.json'
  const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'})
  link.href=URL.createObjectURL(blob)
  link.rel='noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
// Short-lived transfer within the manual setup flow. The fragment is cleared
// before activation, never sent to the public site, provider or access log.
export function encodeChoice(value:Installed|null){
  if(!value)return ''
  const data=selection([],value.apps,value.connectors)
  resolveSelection(data)
  return '/p.'+btoa(JSON.stringify(data)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
}
export function decodeChoice(fragment:string){
  if(!fragment)return null
  if(!/^[A-Za-z0-9_-]{1,4096}$/.test(fragment))throw Error('invalid_package')
  return resolveSelection(JSON.parse(atob(fragment.replaceAll('-','+').replaceAll('_','/'))))
}
