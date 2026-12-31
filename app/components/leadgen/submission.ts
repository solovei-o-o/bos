type DraftInput = Record<string, unknown> & { contactAllowed: boolean }
/** A network retry must reuse the exact canonical request, including consent timestamps. */
export function createLeadgenFormDraft(uuid = () => crypto.randomUUID(), now = () => new Date().toISOString()) {
 let previous: { fingerprint: string; payload: Record<string, unknown> } | null = null
 return {
  prepare(input: DraftInput, context: () => Record<string, unknown>) {
   const fingerprint = JSON.stringify(input)
   if (previous?.fingerprint === fingerprint) return previous.payload
   const { contactAllowed, ...fields } = input
   const payload = { ...fields, ...context(), externalId: uuid(), consent: { allowed: contactAllowed, capturedAt: now(), textVersion: 'leadgen-v1' } }
   previous = { fingerprint, payload }
   return payload
  },
 }
}
