// Only for searching visible rows, never for matching calls, granting consent
// or picking a dial target. Chat apps can add nonbreaking hyphens and bidi marks.
export function phoneSearchDigits(value:string) {
  const cleaned=value.normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim()
  if(!/^\+?[\d().\s\u2010-\u2015\u2212-]+$/.test(cleaned))return ''
  const digits=cleaned.replace(/\D/g,'')
  return digits.length===11&&digits.startsWith('1')?digits.slice(1):digits
}
