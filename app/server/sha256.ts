import {createHash} from 'node:crypto'

// Synchronous Node/Worker paths accept either UTF-8 text or raw bytes.
// Callers retain the exact field order and purpose-specific prefixes.
export const sha256Hex = (input: string | Uint8Array) =>
  createHash('sha256').update(input).digest('hex')
