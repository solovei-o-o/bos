import {aduFunnelLength,type GarageVariant} from './garage-campaigns.ts'

type Funnel = {variant: GarageVariant; title: string; description: string};
export const collections: {offer: 'adu' | 'garage'; title: string; funnels: Funnel[]}[] = [
  { offer: 'adu', title: 'ADU construction', funnels: [
    {variant:'adu-short', title:'Quick Start · Short', description:'An image-led introduction with the project planner on the first screen.'},
    {variant:'adu', title:'Lot Comparison · Medium', description:'Compare detached, attached and garage conversion layouts before requesting a consultation.'},
    {variant:'adu-long', title:'Backyard Field Guide · Long', description:'An illustrated planning guide for homeowners who want to explore their site and layout in depth.'},
  ]},
  { offer: 'garage', title: 'Garage landing pages', funnels: [
    {variant:'consultation', title:'Doorway Notes · Free Garage Door Phone Consultation', description:'A free phone consultation about garage door movement, noise or routine maintenance.'},
    {variant:'repair', title:'Full Form Filled - landing', description:'Service request with a preferred date and arrival window.'},
    {variant:'replacement', title:'Simple Form - landing', description:'A short service request with name, phone and ZIP code.'},
    {variant:'service', title:'Garage Service Quiz - landing', description:'Guided questions and service information before the contact form.'},
    {variant:'chat', title:'Garage Service Chat', description:'A chat-led service page with an on-page call option.'},
  ]},
];

export function projectFor(variant:GarageVariant){return aduFunnelLength(variant)?'adu' as const:'garage' as const}
// Intrinsic pixel sizes of the bundled previews keep scroll positions stable
// as the studio and campaign library lazy-load the same thumbnails.
export function previewSize(variant:GarageVariant){
  if(aduFunnelLength(variant))return {width:1120,height:700}
  if(variant==='consultation')return {width:720,height:475}
  if(variant==='chat'||variant==='repair')return {width:800,height:531}
  return {width:1280,height:800}
}
export function previewFor(variant:GarageVariant){
  const length=aduFunnelLength(variant)
  return length?'/adu-funnel-previews/'+length+'.jpg':'/garage-funnel-previews/'+variant+'.jpg'
}
export function sourceTitle(variant:GarageVariant){
  return collections.flatMap(set=>set.funnels).find(row=>row.variant===variant)!.title
}
