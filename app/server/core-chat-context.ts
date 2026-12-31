import type { ResolvedSiteActor } from './accounts.ts';
import { RequestDenied } from './identity.ts';

export function chatScope(a: ResolvedSiteActor) {
  return a.appRole === 'owner' ? 'owner' : a.membershipId + ':' + a.membershipRevision;
}

// Only the current owner can retain their own legacy messages lacking a staff grant.
export function chatScopePredicate(a: ResolvedSiteActor) {
  return a.appRole === 'owner' ? '(access_scope=? OR access_scope IS NULL)' : 'access_scope=?';
}

export function chatContext(raw: string | undefined, a: ResolvedSiteActor) {
  if (!raw) return null;
  const match=/^\/(core|owner|admin|manager|operations|tech|access)?(?:\?tab=([a-z][a-z0-9_-]{0,32}))?$/.exec(raw);
  if (!match) throw new RequestDenied(422,'chat_context_invalid','Choose an existing workspace section.');
  const [,path='core',tab]=match, role=a.appRole;
  const executive=['owner','admin','buying_head'].includes(role);
  const financial=['owner','admin','finance'].includes(role);
  const buying=['affiliate_manager','affiliate','buying_head'].includes(role);
  let tabs: string[]|undefined;
  switch(path) {
    case 'core':
      tabs=['today','goals','planning','updates','onboarding','audit','handoffs','chat','inbox','modules','messenger','mail'];
      if(role==='owner'||role==='admin')tabs.push('publishing','telephony');
      if(role!=='affiliate')tabs.push('community','node-work');
      if(financial) tabs.push('finance','budget','growth');
      if(['owner','admin','manager','sales_head'].includes(role))tabs.push('client-handoffs');
      if(executive||buying) tabs.push('materials');
      break;
    case 'access': if(role==='owner'||role==='admin')tabs=[];break;
    case 'owner': if(role==='owner')tabs=['overview','members','dot'];break;
    case 'admin':
      if(executive) {
        tabs=['dashboard','leads','sources','clients','routing','integrations','projects'];
        if(role==='owner'||role==='admin') tabs.push('telephony');
      }
      break;
    case 'tech': if(executive||role==='tech')tabs=['projects','teams','sources','tools'];break;
    case 'manager': if(executive||role==='manager')tabs=['work','leads','callbacks','pipeline','calls'];break;
    case 'operations':
      if(['tech','finance'].includes(role))break;
      tabs=['dot'];
      if(role!=='worker')tabs.push('leads');
      if(!['affiliate','affiliate_manager'].includes(role))tabs.push('jobs');
      if(executive||['affiliate','affiliate_manager'].includes(role))tabs.push('partners');
      if(role==='affiliate')tabs.push('intake');
      if(role==='buying_head')tabs.push('buying');
      break;
  }
  if (!tabs || tab && !tabs.includes(tab)) throw new RequestDenied(403,'chat_context_forbidden','This section is unavailable to your current role.');
  return '/'+path+(tab?'?tab='+tab:'');
}
