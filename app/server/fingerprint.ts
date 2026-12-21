// Keep encoded text distinct from JSON. Receipts, retries and existing
// external IDs rely on the original field order and byte representation.
const utf8 = new TextEncoder()
export const hexBytes = (bytes: Uint8Array) =>
  Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')

export async function textDigest(value: string) {
  return hexBytes(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(value))))
}

export const receiptDigest = (value: unknown) => textDigest(JSON.stringify(value))
