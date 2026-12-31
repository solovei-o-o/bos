import { RequestDenied } from './identity.ts';

export const buyerIngressPath = '/api/leadgen/ingress';
export const eventDrainPath = '/api/leadgen/ingress/events';

const relayCredential = /^[a-f0-9]{64}$/;

export function authorizeRelayedIngress(request: Request, secret: string | undefined) {
  const supplied = request.headers.get('X-Leadgen-Relay-Secret') ?? '';
  let mismatch = 0;
  if (secret && relayCredential.test(secret) && relayCredential.test(supplied)) {
    for (let index = 0; index < 64; index++) mismatch |= secret.charCodeAt(index) ^ supplied.charCodeAt(index);
    if (mismatch === 0) return;
  }
  throw new RequestDenied(401, 'ingress_relay_denied', 'Relay authentication required.');
}
