import {garageIssues, garageWindows, garageZone} from '../office-surface/gateway/garage-emergency.js'
export {garageIssues, garageWindows, garageZone}

export const garageDesk = '00000000-0000-4000-8000-5783cbb445c4'
export const garageServiceCompany = 'Service A Services'
export const garageQualificationKey = 'garage_service_visit'
export type GarageIssue = typeof garageIssues[number]
export type GarageVisit = { name: string; phone: string; date: string; window: string; issues: GarageIssue[] }
export type GarageQualification = { name: string; address: string; date: string; window: string }

export type GarageEmergencyRequest = Pick<GarageQualification, 'address'|'date'|'window'> & {
  company: string; issues: GarageIssue[]; notes: string
}

// Intake validates the calendar horizon at submission. Historical requests remain readable.
export function savedGarageRequest(answers?: Record<string, unknown>): GarageEmergencyRequest | undefined {
  const stored = answers?.[garageQualificationKey] as {request?: GarageEmergencyRequest} | undefined
  const request = stored?.request
  if (!request || typeof request.address !== 'string' || typeof request.date !== 'string' ||
    typeof request.window !== 'string' || typeof request.company !== 'string' ||
    typeof request.notes !== 'string' || !Array.isArray(request.issues) || !request.issues.every(v => garageIssues.includes(v))) return
  return request
}

export function isGarageProject(name: string) {
  return /\bgarage\b/i.test(name)
}

export const garageWorkTypes = [
  {value: 'Repair', label: 'Ремонт'},
  {value: 'Door + installation', label: 'Дверь + установка'},
  {value: 'Installation only', label: 'Только установка'},
] as const

export function visitWorkType(project: string, value: string) {
  // Older Garage drafts used the project name as a placeholder for the type.
  return isGarageProject(project) && value.trim().toLowerCase() === project.trim().toLowerCase() ? '' : value
}

export function garageWallTimes(visit: Pick<GarageVisit, 'date' | 'window'>) {
  const window = garageWindows.find(item => item.start === visit.window)
  const day = new Date(visit.date + 'T12:00:00Z')
  if (!window || !/^\d{4}-\d{2}-\d{2}$/.test(visit.date) || !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== visit.date) return {start: '', end: ''}
  return {start: visit.date + 'T' + window.start, end: visit.date + 'T' + window.end}
}

export function garageZipAddress(address: string) {
  const zip = /\b\d{5}(?:-\d{4})?(?:[\s,]+(?:U\.?S\.?(?:A\.?)?|United States(?: of America)?))?\s*$/i.exec(address)
  return Boolean(zip && /\p{L}/u.test(address.slice(0, zip.index)))
}

export function garageQualificationIsComplete(visit: GarageQualification) {
  return visit.name.trim() !== '' && garageZipAddress(visit.address) && garageWallTimes(visit).start !== ''
}

export function savedGarageQualification(answers?: Record<string, unknown>): GarageQualification | null {
  const value = answers?.[garageQualificationKey]
  if (!value || typeof value !== 'object') return null
  const {name, address, date, window} = value as Partial<GarageQualification>
  if (typeof name !== 'string' || typeof address !== 'string' || typeof date !== 'string' || typeof window !== 'string') return null
  const visit = {name, address, date, window}
  return garageQualificationIsComplete(visit) ? visit : null
}

export function garageQualificationText(visit: GarageQualification, phone: string, request?: GarageEmergencyRequest): string | null {
  const window = garageWindows.find(item => item.start === visit.window)
  if (!phone.trim() || !window || !garageQualificationIsComplete(visit)) return null
  return [
    'Name: ' + visit.name.trim(),
    'Phone: ' + phone,
    'Address: ' + visit.address.trim(),
    'Date: ' + visit.date,
    'Time window: ' + window.start + '–' + window.end + ' PT',
    'Company name: ' + (request?.company ?? garageServiceCompany),
    ...(request ? ['Notes: ' + [request.issues.join(', '), request.notes].filter(Boolean).join('\n')] : []),
  ].join('\n')
}

export function garageNotes(visit: GarageVisit, notes: string) {
  return [visit.issues.join(', '), notes.trim()].filter(Boolean).join('\n')
}

export function missingGarageFields(visit: GarageVisit, address: string, company: string, notes: string) {
  const missing: string[] = []
  if (!visit.name.trim()) missing.push('Name')
  if (!/^(?:\+?1)?[2-9]\d{2}[2-9]\d{6}$/.test(visit.phone.replace(/[ ().-]/g, ''))) missing.push('Phone')
  if (!garageZipAddress(address)) missing.push('Address with ZIP')
  if (!visit.date || !garageWallTimes({...visit, window: '08:00'}).start) missing.push('Date')
  if (!garageWindows.some(item => item.start === visit.window)) missing.push('Time window')
  if (!company.trim()) missing.push('Company name')
  if (!garageNotes(visit, notes) || (visit.issues.includes('Other') && !notes.trim())) missing.push('Notes')
  return missing
}
