// Last confirmed deployment, also available if the working site is offline.
export type ProductionRelease = {version:number; verifiedOn:string; maintenanceNotice?:boolean}
export const productionRelease:ProductionRelease = {version:167,verifiedOn:'2026-12-16'}
export const releasePath = '/api/leadgen/production-release'
