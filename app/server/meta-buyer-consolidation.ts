// No privileged cross-account merge for a new organisation.
export const metaConsolidationAction='disabled'
export function inHouseSources(_project:string):{prior:string;meta:string}|null{return null}
export function pendingMetaConsolidationBuyer(_members:string[]):string|null{return null}
export async function consolidateMetaBuyerAsOwner(_db:D1Database,_context:unknown,_id:string,_member:unknown):Promise<never>{throw new Error('Disabled')}
