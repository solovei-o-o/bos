// Identity roles are assigned only by signed Sites invitations. Keep this table
// shared with the bridge, the office provisioner and the invitation UI.
// An owner's assistant coordinates the plan. This is deliberately separate
// from the legacy founder_assistant administrator, with no inherited approvals.
export const seatRoles=Object.freeze({owner:'owner',buyer:'affiliate',finance:'finance',assistant:'project_manager'})
export const roles=Object.freeze(Object.keys(seatRoles).filter(r=>r!=='owner'))
export const handlesTraffic=role=>role==='owner'||role==='buyer'
export {release as version} from '../../app/lib/astra.ts'
// Versioning the bridge separately keeps a private company working while
// a verified build rolls across the two providers.
export const officeProtocol='1'
export function supportsOffice(headers,current){
  const revision=headers.get('X-bOS-Protocol')
  if(revision!==null)return revision===officeProtocol
  return [current,'7.7.7','8.0.0'].includes(headers.get('X-bOS-Version'))
}
