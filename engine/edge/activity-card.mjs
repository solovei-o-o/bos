// A network-free ChatGPT Apps SDK resource shared by all installations.
import {activityMarkup} from './activity-view.mjs'
import {activityTool} from './workspace-activity.mjs'
const uri='ui://bos/work-pulse-v2.html',mimeType='text/html;profile=mcp-app'
const ui={prefersBorder:true,csp:{connectDomains:[],resourceDomains:[],frameDomains:[]}}
export const activityCard={
  resource:{name:'bos-work-pulse',title:'bOS · Activity',uri,mimeType,_meta:{ui}},
  content:{uri,mimeType,text:activityMarkup,_meta:{ui,'openai/widgetPrefersBorder':true,
    'openai/widgetDescription':'Recent verified work in bOS, with a live view while visible, exact totals and replay.'}}
}
export const activityDescriptor={...activityTool,_meta:{
  ui:{resourceUri:uri,visibility:['model','app']},
  'openai/ui':{preferredModelDisplayMode:'inline'},
  'openai/outputTemplate':uri,'openai/widgetAccessible':true,
  'openai/toolInvocation/invoking':'bOS · зчитую журнал',
  'openai/toolInvocation/invoked':'bOS · активність за період'}}
