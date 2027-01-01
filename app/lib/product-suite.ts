import {appModule,products,type Product} from './package-catalog.ts'
export {products,type Product}
import type {Page} from './team-navigation.ts'

// Keep one visible app per route, including nested work surfaces. The scene
// itself is the navigation shell. Inputs must always come from destinations().
export function uniqueApps(pages:Page[]){
  const seen=new Set<string>()
  return pages.filter(page=>{
    if(page.id==='space'||seen.has(page.href))return false
    seen.add(page.href)
    return true
  })
}


const standard:Record<Page['group'],Product>={
  personal:'Workspace',sales:'CRM',ads:'Tracker',delivery:'Operations',money:'Finance',people:'Team',tools:'Core',
}
const dedicated=new Map<string,Product>([
  ['trading','Trading'],['leads','CRM'],['intake','CRM'],['numbers','CRM'],['core-telephony','CRM'],
  ['core-goals','Workspace'],['core-planning','Workspace'],['calendar','Workspace'],['core-inbox','Workspace'],
  ['core-updates','Workspace'],['chat','Team'],['mail','Team'],['core-onboarding','Team'],['core-community','Team'],
  ['teams','Team'],['channels','Tracker'],['core-node-work','Operations'],['core-client-handoffs','CRM'],
])
const main:Record<Product,string[]>={
  Workspace:['overview','plan'],CRM:['performance','leads','service','crm'],Tracker:['traffic','insights'],
  Finance:['finance','wallets'],Team:['chat','staff','accessMap','agentHub'],Operations:['erp','processStudio','projects','jobs','review'],
  Trading:['trading'],Core:['tools','profile','resources'],
}
export function productCatalog(pages:Page[]){
  const apps=uniqueApps(pages)
  const groups=products.flatMap(name=>{
    const list=apps.filter(p=>(appModule.get(p.id)??dedicated.get(p.id)??standard[p.group])===name)
    if(!list.length)return []
    const to=main[name].find(id=>list.some(p=>p.id===id))??list[0].id
    return [{name,list,to}]
  })
  return {apps,groups}
}
