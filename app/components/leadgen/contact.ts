import type { Lead } from './types'

type ContactRecord = Pick<Lead, 'facebookInbound' | 'consent' | 'consentWithdrawn' | 'qualityStatus' | 'isDuplicate' | 'isTest'>

/** Facebook form provenance is supplied by the authenticated CRM, never inferred from a campaign name. */
export function hasContactBasis(lead: ContactRecord): boolean {
  if (lead.consentWithdrawn) return false
  if (lead.consent?.allowed === true) return true
  return lead.consent === null && lead.facebookInbound === true && lead.qualityStatus === 'valid' && !lead.isDuplicate && !lead.isTest
}
