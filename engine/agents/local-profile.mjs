import {isDeepStrictEqual} from 'node:util'
import {modelAddress} from './model-address.mjs'
import {join} from 'node:path'

// Local inference is a separate, least-privilege profile. No pre-existing
// provider, untrusted URL, external key or user workspace is imported.
export function localProfile(agent,model,port,origin,includeTools){
  const {allowedModel,allowedPort}=modelAddress(model,port,new URL(origin).port)
  if(!allowedModel||!allowedPort)
    throw Object.assign(Error('Use a local model ID and its separate loopback HTTP port (1024 to 65535).'),{show:true})
  const endpoint='http://127.0.0.1:'+port+'/v1'
  if(agent==='openclaw'){
    const provider={baseUrl:endpoint,api:'openai-completions',auth:'none',
      models:[{id:model,name:'Local model',reasoning:false,input:['text'],contextWindow:32768,maxTokens:1024}]}
    const settings={
      models:{mode:'replace',providers:{lab:provider}},
      tools:{allow:includeTools.map(name=>'bos__'+name),toolSearch:{enabled:false}},
      update:{checkOnStart:false}
    }
    return {agent,endpoint,model,includeTools,settings,args:['tui','--local']}
  }
  if(agent==='hermes'){
    // JSON is a safe subset of the YAML this client reads. No custom tags or
    // interpolation. A fixed placeholder satisfies SDKs requiring a key field.
    const settings={
      model:{default:model,provider:'custom',base_url:endpoint,api_key:'local-placeholder'},
      memory:{memory_enabled:false,user_profile_enabled:false},toolsets:['bos']
    }
    return {agent,endpoint,model,includeTools,settings,args:['chat','--model',model,'--provider','custom','--toolsets','bos']}
  }
  if(agent!=='qwencode')throw Error('Unsupported local office client')
  const disabled=('list_directory read_file read_many_files glob grep search_file_content run_shell_command shell '+
    'write_file edit replace web_fetch web_search save_memory todo_write todo_read list_agents report_findings '+
    'record_artifact task_stop skill enter_worktree exit_worktree send_message prune_tool_result tool_search '+
    'get_goal update_goal tool_call agent get_context_remaining enter_plan_mode exit_plan_mode ask_user_question '+
    'cron_create cron_delete cron_list loop_wakeup read_mcp_resource').split(' ')
  const settings={privacy:{usageStatisticsEnabled:false},telemetry:{enabled:false},general:{disableAutoUpdate:true,disableUpdateNag:true},
    memory:{enableManagedAutoMemory:false,enableManagedAutoDream:false,enableAutoSkill:false},
    tools:{disabled,eager:['mcp__bos__bos_pair','mcp__bos__bos_my_day']},permissions:{deny:disabled}}
  const args=['--auth-type','openai','--openai-base-url',endpoint,'--openai-api-key','local-placeholder','--model',model,
    '--no-telemetry','--advisor','off','--allowed-mcp-server-names','bos','--approval-mode','default',
    '--system-prompt','You are a bOS task assistant. Call the requested tool once with {}. Pair to get a session code. For current tasks always call bos_my_day again. Use only that result. Never invent codes or counts.']
  return {agent,endpoint,model,includeTools,settings,args}
}

export function localConfig(local,{command,args},home){
  const {includeTools,settings,agent,model}=local
  if(agent==='openclaw')return {...settings,
    agents:{defaults:{model:{primary:'lab/'+model},workspace:join(home,'room'),skipBootstrap:true}},
    mcp:{servers:{bos:{command,args,toolFilter:{include:includeTools}}}}}
  if(agent==='hermes')return {...settings,mcp_servers:{bos:{command,args,tools:{include:includeTools}}}}
  return {...settings,mcpServers:{bos:{command,args,includeTools}}}
}
export function localMatches(local,text,expected){
  try{
    const saved=JSON.parse(text)
    // Only the specific Qwen client persists additional UI preferences.
    if(local.agent!=='qwencode')return isDeepStrictEqual(saved,expected)
    return Object.entries(expected).every(([name,rules])=>name==='mcpServers'?isDeepStrictEqual(saved[name],rules):
      Object.keys(rules).every(key=>isDeepStrictEqual(saved[name]?.[key],rules[key])))&&
      !saved.permissions?.allow?.length&&!saved.tools?.allowed?.length&&!saved.hooks&&!saved.modelProviders
  }catch{return false}
}
