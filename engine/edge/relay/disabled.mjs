// The standard Worker ships without the optional fixed-IP TLS transport.
// A configured route must never silently fall back to another source IP.
export const pinned=false
export async function exchange(){throw Error('Build the managed IP relay first')}
