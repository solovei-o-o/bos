import {conflicts,restricted,type Duty} from './graph.ts'

export type RoleNode={
  id:string;title:string;parent:string;inherits:string;unit:string
  grants:Duty[];members:string[];x:number;y:number
}
export type Organization={schema:1;cycle:'organization';title:string;summary:string;roles:RoleNode[]}
export type Seat={id:string;name:string;role:string}
export type RoleIssue={code:'empty'|'manager'|'manager_loop'|'inherits'|'grant_loop'|'sod'|'ceiling'|'member'|'unit'|'title'|'orphan';role?:string;member?:string;grants?:readonly Duty[]}
export type OrganizationReport={
  issues:RoleIssue[]
  access:{member:string;roles:string[];duties:Duty[]}[]
  effective:{role:string;duties:Duty[]}[]
}
// Reporting and permission inheritance are independent directed graphs.
// Owner rights and Finance seats come from IAM, outside this policy.
export function evaluateOrganization(org:Organization,seats:Seat[],units:string[]):OrganizationReport{
  const byId=new Map(org.roles.map(r=>[r.id,r]))
  const issues:RoleIssue[]=[]
  const access=new Map(seats.map(s=>[s.id,{member:s.id,roles:[] as string[],duties:[] as Duty[]}]))
  const effective:OrganizationReport['effective']=[]
  if(!org.roles.length)issues.push({code:'empty'})
  const names=new Set<string>()
  for(const node of org.roles){
    const role=node.id
    const name=node.title.normalize('NFKC').toLowerCase().trim()
    if(!name||names.has(name))issues.push({code:'title',role})
    names.add(name)
    if(node.unit&&!units.includes(node.unit))issues.push({code:'unit',role})
    const union=new Set(node.grants)
    for(const edge of ['parent','inherits'] as const){
      const seen=new Set<string>([node.id])
      let cursor=node[edge]
      while(cursor){
        const next=byId.get(cursor)
        if(!next){issues.push({code:edge==='parent'?'manager':'inherits',role});break}
        if(seen.has(cursor)){issues.push({code:edge==='parent'?'manager_loop':'grant_loop',role});break}
        if(edge==='inherits')for(const right of next.grants)union.add(right)
        seen.add(cursor);cursor=next[edge]
      }
    }
    const grants=[...union]
    effective.push({role,duties:grants})
    for(const pair of conflicts(grants))issues.push({code:'sod',role,grants:pair})
    for(const key of node.members){
      const a=access.get(key)
      if(!a){issues.push({code:'member',role,member:key});continue}
      a.roles.push(role)
      a.duties=[...new Set([...a.duties,...grants])]
    }
  }
  for(const a of access.values()){
    const employee=seats.find(s=>s.id===a.member)!
    for(const grants of conflicts(a.duties))issues.push({code:'sod',member:a.member,grants})
    // Never turn a diagram into an IAM or financial elevation.
    if(!['owner','finance'].includes(employee.role)&&a.duties.some(d=>restricted.some(r=>r===d)))
      issues.push({code:'ceiling',member:a.member})
  }
  return {issues,access:[...access.values()],effective}
}
export const organizationTemplate=(title:string,names:string[]):Organization=>({
  schema:1,cycle:'organization',title,summary:'',
  roles:names.map((name,i)=>({id:'role'+(i+1),title:name,parent:i?'role1':'',inherits:'',unit:'',
    grants:i===0?['approve']:i===1?['request','work']:['receive','work'],members:[],
    x:i===0?332:(i-1)*468+96,y:i?280:60}))
})
