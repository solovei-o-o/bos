import {planningCatalog,visibleEntries} from '../core-planning.ts'
import type {Team} from './access.ts'

export async function taskScope(t:Team){
  const {nodes}=await planningCatalog(t.db,t.actor)
  const view=visibleEntries(t.actor)
  return {sql:`e.workspace_id=? AND e.kind='task' AND e.node_id IN (SELECT value FROM json_each(?))
      AND (${view.sql}) AND ${t.fence.sql}`,
    args:[t.workspace,JSON.stringify(nodes.map(n=>n.id)),...view.args,...t.fence.values]}
}
