export const phoneProviderKinds = ['sip', 'voicemom', 'twilio'] as const;
export type PhoneProviderKind = (typeof phoneProviderKinds)[number];

type PhoneProviderProfile = {
  label: string;
  fixedDomain: string | null;
  domainPlaceholder: string;
  domainPattern?: RegExp;
  supportsWss: boolean;
};

export const phoneProviderProfiles: Record<PhoneProviderKind, PhoneProviderProfile> = {
  sip: {
    label: 'SIP',
    fixedDomain: null,
    domainPlaceholder: 'sip.example.com',
    supportsWss: true,
  },
  voicemom: {
    label: 'VoiceMOM',
    fixedDomain: '192.0.2.83',
    domainPlaceholder: '192.0.2.83',
    supportsWss: true,
  },
  twilio: {
    label: 'Twilio',
    fixedDomain: null,
    domainPlaceholder: 'company.sip.twilio.com',
    domainPattern: /^[a-z0-9-]+\.sip\.twilio\.com$/,
    supportsWss: false,
  },
};

const sipHostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function matchesProviderDomain(kind: PhoneProviderKind, rawDomain: string): boolean {
  const domain = rawDomain.trim().toLowerCase();
  const profile = phoneProviderProfiles[kind];
  if (domain.length > 253 || !sipHostname.test(domain)) return false;
  if (profile.fixedDomain && domain !== profile.fixedDomain) return false;
  if (profile.domainPattern && !profile.domainPattern.test(domain)) return false;
  try {
    return new URL('https://' + domain).hostname === domain;
  } catch {
    return false;
  }
}
