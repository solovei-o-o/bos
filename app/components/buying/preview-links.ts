import {aduFunnelLength,garageCampaignUrl,type GarageCampaign,type GarageVariant} from '../../lib/garage-campaigns'
import {isLocalPreview as localPreviews} from '../../lib/local-preview'
export {localPreviews}

export function previewImage(variant:GarageVariant) {
  const size=aduFunnelLength(variant)
  return size ? '/adu-funnel-previews/'+size+'.jpg' : '/garage-funnel-previews/'+variant+'.jpg'
}

// A local preview must never visit a public landing or count as traffic.
// Use a screenshot for the first variant, including for split tests.
export function linkForCampaign(campaign:GarageCampaign) {
  if(campaign.target)return campaign.target
  if(!localPreviews())return garageCampaignUrl(campaign)
  const preview=new URL(previewImage(campaign.landingVariants?.[0]??campaign.variant),window.location.origin)
  preview.searchParams.set('preview','1')
  preview.searchParams.set('cid',campaign.id)
  return preview.href
}
export const previewNotice='Demo links open a local screenshot of the first page. They do not collect leads or visits.'
