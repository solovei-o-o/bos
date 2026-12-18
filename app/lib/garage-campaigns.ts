import { aduLandingPaths } from '../office-surface/gateway/adu-quiz-schema.js';

export const garageGoogleSource = '00000000-0000-4000-8000-e45aabe597bb';
export const garageGoogleAction = 'AW-000000000/template';
export const chatgptPixelIdPattern = /^[A-Za-z0-9_\-]{1,128}$/;
export const garageCampaignPath = '/api/leadgen/buying/campaigns';
export const aduHostname = 'workspace.invalid';
export const doorwayNotesPlatformHost = 'workspace.invalid';
export const doorwayNotesCustomHost = 'workspace.invalid';
export function isDoorwayNotesHostname(host: string) {
  return host === doorwayNotesPlatformHost || host === doorwayNotesCustomHost;
}

export const garageVariants = {
  repair: '/', replacement: '/tune-up/', service: '/service/', chat: '/chat/', consultation: '/',
  'adu-short': aduLandingPaths.short, adu: aduLandingPaths.medium, 'adu-long': aduLandingPaths.long,
} as const;
export const aduVariantLengths = { 'adu-short': 'short', adu: 'medium', 'adu-long': 'long' } as const;
export function aduFunnelLength(variant: string) {
  return Object.hasOwn(aduVariantLengths, variant)
    ? aduVariantLengths[variant as keyof typeof aduVariantLengths] : null;
}
export type GarageVariant = keyof typeof garageVariants;

export type GarageCampaign = {
  target?: string;
  id: string;
  sourceId: string;
  name: string;
  hostname: string;
  variant: GarageVariant;
  landingVariants?: GarageVariant[];
  googleAdsDestination: string | null;
  qualifiedValueCents?: number | null;
  metaPixelId: string | null;
  chatgptPixelId?: string | null;
  archivedAt?: string | null;
  hasGoogleCredentials?:boolean;
  hasMetaCredentials?:boolean;
  consultationDraft?:boolean;
  revision: number;
};

export type GarageCampaignCatalog = {
  domains: string[];
  aduDomain: string | null;
  consultationDomain: string | null;
  sources: {id: string; name: string; offer?:'garage'|'adu'}[];
  campaigns: GarageCampaign[];
};

export function garageCampaignUrl(campaign: GarageCampaign) {
  if (campaign.variant === 'consultation' && (campaign.consultationDraft || !isDoorwayNotesHostname(campaign.hostname))) return '';
  if ((campaign.landingVariants?.length ?? 0)>1) {
    const host=aduFunnelLength(campaign.variant) ? aduHostname : 'workspace.invalid';
    return 'https://'+host+'/r/'+campaign.id;
  }
  const url = new URL(garageVariants[campaign.variant], 'https://' + campaign.hostname);
  url.searchParams.set('cid', campaign.id);
  return url.href;
}

export const variantNames: Record<GarageCampaign['variant'], string> = {
  'adu-short': 'ADU Quick Start · Short',
  adu: 'ADU Lot Comparison · Medium',
  'adu-long': 'ADU Backyard Field Guide · Long',
  consultation: 'Doorway Notes · Free Garage Door Phone Consultation',
  repair: 'Full Form Filled - landing',
  replacement: 'Simple Form - landing',
  service: 'Garage Service Quiz - landing',
  chat: 'Garage service chat and on-page call',
};
