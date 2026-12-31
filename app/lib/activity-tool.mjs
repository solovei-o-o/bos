// Wire contract shared by the private ChatGPT plugin, WebMCP and the office.
export const activityPath='/api/bos/workspace-activity'
const periods=[15,60,480,1440]
const areas={task:'plan',planning:'plan',calendar:'plan',finance:'finance',crm:'sales',customer:'sales',lead:'sales',
  agent:'dot',aio:'traffic',adspower:'traffic',tracker:'traffic',ads:'traffic',campaigns:'traffic'}
export const activityArea=e=>Object.hasOwn(areas,e.split('.')[0])?areas[e.split('.')[0]]:'workspace'
export const activityTool={
  name:'bos_workspace_activity',title:'bOS · Workspace activity',
  description:'Display recent work in bOS. The owner sees aggregate team activity, everyone else only their own. Requires an active signed-in bOS panel. Returns counts, categories and times, never names, chat or record contents. Recorded activity is not a productivity score. A verified Dot check is not a completed task.',
  inputSchema:{type:'object',properties:{minutes:{type:'integer',enum:periods,description:'Trailing interval in minutes. Defaults to 60.'}},additionalProperties:false},
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  securitySchemes:[{type:'oauth2',scopes:['focus:read']}]
}
export const activityInput=x=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>k==='minutes'&&periods.includes(x[k]))
