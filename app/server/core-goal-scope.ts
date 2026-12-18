/** A published goal applies to the selected node and the teams working beneath it. */
export const visibleGoalNodes = `goal_nodes(task_node,goal_node) AS (
  SELECT id,id FROM lg_core_nodes WHERE workspace_id=? AND id IN (SELECT value FROM json_each(?))
  UNION
  SELECT branch.task_node,n.parent_id FROM goal_nodes branch JOIN lg_core_nodes n
    ON n.workspace_id=? AND n.id=branch.goal_node WHERE n.parent_id IS NOT NULL
)`;
/** Correlated against lg_core_goals AS g, with the task node as its single parameter. */
export const appliesToTaskNode = `g.node_id IN (WITH RECURSIVE ancestors(id) AS (
  SELECT ? UNION SELECT n.parent_id FROM ancestors a JOIN lg_core_nodes n ON n.id=a.id
    WHERE n.workspace_id=g.workspace_id AND n.parent_id IS NOT NULL
) SELECT id FROM ancestors)`;
