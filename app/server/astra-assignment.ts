// Tenants only inherit the role grants explicitly made in their instance.
export type AstraAssignment={ASTRA_TEAM_GATEWAY?:string;ASTRA_OFFICE_SOURCE?:boolean}
export const danMetaMember='@unassigned',assignmentSQL='SELECT 1 WHERE ? IS NULL AND ? IS NULL AND 0'
export async function assignedBuyingLead(_db:D1Database,_env:AstraAssignment,_workspace:string):Promise<string|null>{return null}
