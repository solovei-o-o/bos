import {garageNotes, garageWindows, isGarageProject, visitWorkType, type GarageVisit} from './garage-visit.ts';

export type FieldOrder = {
  garage?: GarageVisit;
  company: string; pdl: string; workType: string; notes: string;
  startsAt: string | null; endsAt: string | null; timeZone: string;
};
export type WorkerTicket = {
  customerNumber?:number;
  company: string; pdl: string; name: string; phone: string; address: string;
  description: string; workType: string; appointment: string; notes: string;
};

// Match wall time in the dispatch zone. A gap or repeated clock time requires a different time.
export function fieldTimeUtc(value: string, timeZone: string): string | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  const wall = Date.parse(value + ':00Z');
  if (!Number.isFinite(wall)) return null;
  try {
    const fmt = new Intl.DateTimeFormat('sv-SE', {timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    const wallAt = (t:number) => fmt.format(t).replace(' ', 'T');
    const offsets = new Set([-1,0,1].map(day => {
      const at = wall + day * 86400000;
      return Date.parse(wallAt(at) + ':00Z') - at;
    }));
    const matches = [...offsets].map(delta => wall - delta).filter(at => wallAt(at) === value);
    return matches.length === 1 ? new Date(matches[0]).toISOString() : null;
  } catch { return null; }
}

export function appointmentText(order: Pick<FieldOrder, 'startsAt' | 'endsAt' | 'timeZone'>): string {
  if (!order.startsAt) return '';
  const date = new Intl.DateTimeFormat('en-US', {timeZone:order.timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
  const time = new Intl.DateTimeFormat('en-US', {timeZone:order.timeZone,hour:'2-digit',minute:'2-digit',hour12:true,timeZoneName:'short'});
  const start = new Date(order.startsAt), startDay = date.format(start), startClock = time.format(start);
  if (!order.endsAt) return startDay+' at '+startClock;
  const end = new Date(order.endsAt), endDay = date.format(end), endClock = time.format(end);
  const zone = (when:Date) => time.formatToParts(when).find(part=>part.type==='timeZoneName')?.value;
  const startZone = zone(start);
  if(startDay===endDay && startZone && startZone===zone(end))
    return startDay+' at '+startClock.slice(0,-startZone.length).trimEnd()+' to '+endClock;
  return startDay+' at '+startClock+' to '+endDay+' at '+endClock;
}
export const ticketFields = [['Co','company'],['PDL','pdl'],['N','name'],['Ph','phone'],['Addr','address'],['Desc','description'],['Occu','workType'],['Appt','appointment'],['Notes','notes']] as const;
export function ticketText(ticket: WorkerTicket, workerComments:readonly { body:string }[] = []) {
  const notes = [ticket.notes, ...workerComments.map(comment => comment.body)].filter(Boolean).join('\n');
  // The approved automatic WhatsApp template still uses the legacy PDL slot.
  const prefix=ticket.customerNumber?`ID: ${ticket.customerNumber}\nDesk: ADU\n`:''
  return prefix+ticketFields.filter(([,key]) => key !== 'pdl').map(([label,key]) => label + ': ' + ((key === 'notes' ? notes : ticket[key]) || '—')).join('\n');
}
export function normalizeWorkerPhone(raw:string) {
  const value=raw.trim().replace(/[\s().-]/g,'');
  return /^\+[1-9]\d{7,14}$/.test(value)?value:null;
}

export type VisitDetails = Pick<FieldOrder, 'company'|'pdl'|'workType'|'notes'|'timeZone'> & {
  address: string; description: string; start: string; end: string; garage?: GarageVisit;
};

export function visitDefaults(project: string, street: string, zip: string, raw: Record<string, unknown>, defaultCompany = ''): VisitDetails {
  // Only fields expressly collected for the visit belong on a worker's ticket.
  const field = (...keys: string[]) => {
    for (const key of keys) {
      const item = raw[key];
      if (typeof item === 'string' && item.trim()) return item.trim();
    }
    return '';
  };
  const description = field('visit_description', 'service_description', 'issue_description', 'description', 'purpose');
  const workType = field('work_type', 'service_type', 'occupation', 'occu', 'service');
  const candidateZone = field('visit_timezone', 'appointment_timezone', 'time_zone') || 'America/Los_Angeles';
  let timeZone = candidateZone;
  try { new Intl.DateTimeFormat('en-US', {timeZone}); } catch { timeZone = 'America/Los_Angeles'; }
  function wall(key: string, alias: string) {
    const value = field(key, alias);
    if (fieldTimeUtc(value, timeZone)) return value;
    if (!/T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value))) return '';
    return new Intl.DateTimeFormat('sv-SE', {timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value)).replace(' ', 'T');
  }
  return {
    company: field('dispatch_company','service_company') || defaultCompany,
    pdl: field('pdl','dispatch_code'), address: [street, zip && !street.includes(zip) ? zip : ''].filter(Boolean).join(', '),
    description: description || (isGarageProject(project) ? project : workType || project),
    workType: visitWorkType(project, workType || project),
    timeZone, start: wall('visit_start','appointment_start'), end: wall('visit_end','appointment_end'),
    notes: field('worker_notes','visit_notes','dispatch_notes'),
  };
}

export function hasVisitAddress(value:string):boolean {
  return Boolean(value.trim())&&!/^\d{5}(?:-\d{4})?$/.test(value.trim());
}

export function garageVisitDefaults(name:string, phone:string, details:VisitDetails):GarageVisit {
  if(details.garage)return details.garage;
  const local=(wall:string)=>{
    const iso=fieldTimeUtc(wall,details.timeZone);
    if(!iso)return '';
    return new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso)).replace(' ','T');
  };
  const start=local(details.start),end=local(details.end);
  const window=garageWindows.find(w=>start.slice(0,10)===end.slice(0,10)&&w.start===start.slice(11)&&w.end===end.slice(11));
  return {name, phone, date:start.slice(0,10), window:window?.start||'', issues:[]};
}

export function assembledTicket(name:string, phone:string, details:VisitDetails):WorkerTicket {
  const startsAt=fieldTimeUtc(details.start,details.timeZone), endsAt=fieldTimeUtc(details.end,details.timeZone);
  return {company:details.company,pdl:details.pdl,name:details.garage?.name??name,phone:details.garage?.phone??phone,address:details.address,description:details.description,
    workType:details.workType,notes:details.garage?garageNotes(details.garage,details.notes):details.notes,appointment:startsAt&&endsAt&&startsAt<endsAt?appointmentText({...details,startsAt,endsAt}):''};
}
