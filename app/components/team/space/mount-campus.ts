import {mount,type Stage} from './stage'
import {orbit} from './orbit/world'
import {instrument} from './orbit/projector'
import {taskTable} from './orbit/task-table'
import {agentTable} from './orbit/agent-table'

// This is the boundary between the 2D office and GPU resources. Keep all
// factories on the scene that owns the single WebGL context. Dialogs pass
// only their typed data and work with the same renderer after recovery.
export function campus(props:Parameters<typeof mount>[0],immersive:boolean):Stage{
  const stage=mount({...props,edition:immersive?orbit:undefined})
  stage.projectModel=(model,standalone)=>model.kind==='steps'?taskTable(model):
    model.kind==='agents'?agentTable(model):instrument(model,standalone)
  return stage
}
