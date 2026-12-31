// Wire contract shared by the private ChatGPT plugin, WebMCP and the office.
export const activityPath='/api/bos/workspace-activity'
const periods=[15,60,480,1440]
const areas={task:'plan',planning:'plan',calendar:'plan',finance:'finance',crm:'sales',customer:'sales',lead:'sales',
  agent:'dot',aio:'traffic',adspower:'traffic',tracker:'traffic',ads:'traffic',campaigns:'traffic'}
// Fixed verbs only. Never encode a request, name, model, number or record ID.
export const operations=/** @type {const} */ ({
  'agent.queued':{area:'dot',object:'agentHub',cue:'hold'},
  'agent.collect':{area:'dot',object:'agentHub',cue:'scan'},
  'agent.observe.tasks':{area:'plan',object:'plan',cue:'scan'},
  'agent.observe.processes':{area:'plan',object:'erp',cue:'scan'},
  'agent.observe.leads':{area:'sales',object:'leads',cue:'scan'},
  'agent.observe.registry':{area:'plan',object:'erp',cue:'scan'},
  'agent.observe.studio':{area:'dot',object:'processStudio',cue:'scan'},
  'agent.observe.people':{area:'workspace',object:'team',cue:'scan'},
  'agent.model':{area:'dot',object:'agentHub',cue:'ponder'},
  'agent.synthesize':{area:'dot',object:'agentHub',cue:'weave'},
  'agent.ready':{area:'dot',object:'agentHub',cue:'answer'},
  'agent.failed':{area:'dot',object:'agentHub',cue:'error'},
  'agent.cancelled':{area:'dot',object:'agentHub',cue:'hold'},
  'agent.delegated':{area:'workspace',object:'agentHub',cue:'offer'},
  'agent.assignment.review':{area:'workspace',object:'agentHub',cue:'offer'},
  'agent.assignment.shared':{area:'workspace',object:'agentHub',cue:'arrival'},
  'agent.assignment.declined':{area:'workspace',object:'agentHub',cue:'hold'},
  'agent.assignment.cancelled':{area:'workspace',object:'agentHub',cue:'hold'},
  'task.revised':{area:'plan',object:'plan',cue:'weave'},
  'erp.studio':{area:'dot',object:'processStudio',cue:'weave'},
  'erp.studio.save':{area:'dot',object:'processStudio',cue:'weave'},
  'erp.studio.test':{area:'dot',object:'processStudio',cue:'scan'},
  'erp.studio.publish':{area:'dot',object:'processStudio',cue:'answer'},
  'erp.studio.submit':{area:'dot',object:'processStudio',cue:'offer'},
  'erp.master':{area:'plan',object:'erp',cue:'weave'},
  'erp.ledger':{area:'finance',object:'',cue:''},
  'erp.run':{area:'plan',object:'erp',cue:'weave'},
  'erp.run.start':{area:'plan',object:'erp',cue:'arrival'},
  'erp.run.advance':{area:'plan',object:'erp',cue:'weave'},
  'erp.run.completed':{area:'plan',object:'erp',cue:'answer'},
  'erp.run.paused':{area:'plan',object:'erp',cue:'hold'},
  'erp.run.stopped':{area:'plan',object:'erp',cue:'hold'}
})
export const activityArea=e=>Object.hasOwn(operations,e)?operations[e].area:
  Object.hasOwn(areas,e.split('.')[0])?areas[e.split('.')[0]]:'workspace'
export const activityTool={
  name:'bos_workspace_activity',title:'bOS · Workspace activity',
  description:'Display recent work in bOS. The owner sees aggregate team activity, everyone else only their own. Requires an active signed-in bOS panel. Returns counts, categories and times, never names, chat or record contents. Recorded activity is not a productivity score. A verified Dot check is not a completed task.',
  inputSchema:{type:'object',properties:{minutes:{type:'integer',enum:periods,description:'Trailing interval in minutes. Defaults to 60.'}},additionalProperties:false},
  annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  securitySchemes:[{type:'oauth2',scopes:['focus:read']}]
}
export const activityInput=x=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>k==='minutes'&&periods.includes(x[k]))
