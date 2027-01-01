// Public, inert links may propose a package set. They do not submit a form,
// start a server, set an account or carry an authorization for an office.
import {languages,products,selectable,serviceIds,selection,resolveSelection} from '../../../app/lib/package-catalog.ts'
import {encodeChoice,decodeChoice} from '../../../app/components/team/store/files.ts'
import {workflowCatalog} from '../../../app/lib/product-flows.ts'
const all=[...products,...selectable,...serviceIds]
function single(id){
  if(products.includes(id))return resolveSelection(selection([id]))
  if(selectable.includes(id))return resolveSelection(selection([],[id]))
  if(serviceIds.includes(id))return resolveSelection(selection([],[],[id]))
}
export function catalogRoute(hash){
  const route=/^#apps\/(uk|en|he|ru)(?:\/(flow|add|set)\/([^/]*))?$/.exec(hash)
  if(!route)return null
  const [,lang,format,key]=route
  if(!format)return {lang}
  if(format==='flow'&&workflowCatalog(lang).some(flow=>flow.id===key))return {lang,flow:key}
  if(format==='add'){
    const proposed=single(key)
    if(proposed)return {lang,proposed}
  }
  if(format==='set'&&key){
    try{return {lang,proposed:decodeChoice(key)}}catch{}
  }
  return {lang,invalid:true}
}
export function catalogHref(lang,items){
  if(!languages.includes(lang))throw Error('invalid_language')
  // Only public catalog IDs, never the incoming fragment, URL or order state.
  const sorted=resolveSelection(selection([],items.apps,items.connectors))
  const route='#apps/'+lang
  const id=all.find(name=>{
    const row=single(name)
    return row.apps.join()===sorted.apps.join()&&row.connectors.join()===sorted.connectors.join()
  })
  return id?route+'/add/'+id:route+'/set/'+encodeChoice(sorted).slice(3)
}
