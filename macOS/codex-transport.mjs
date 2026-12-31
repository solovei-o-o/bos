// Shared lifecycle for signed Codex CLI children. A private prompt always
// gets a new directory and a smaller method set than a Work conversation.
import {openChannel} from '../plugins/app-server.mjs'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,realpathSync,rmSync} from 'node:fs'
import {homedir,tmpdir} from 'node:os'
import {dirname,join} from 'node:path'
import {cli,requireValue as check} from './core-session.mjs'
const win=process.platform==='win32'
const fail=code=>{throw Error(code)}
const apiMethods=new Set(['initialize','account/read','model/list','threadSection/list','thread/list','thread/read','thread/turns/list','thread/resume','thread/start','thread/name/set','thread/section/move','thread/unsubscribe','turn/start','turn/interrupt','mcpServerStatus/list'])
function verify(binary) {
  if(win) {
    // The Windows host re-resolves the Microsoft Store package for each launch.
    const parent=join(process.env.ProgramFiles,'WindowsApps')
    const cli=realpathSync(binary)
    check(dirname(dirname(dirname(dirname(cli)))).toLowerCase()===parent.toLowerCase()&&
      /\\OpenAI\.Codex_[A-Za-z0-9_.-]+\\app\\resources\\codex\.exe$/i.test(cli),'unverified')
  } else {
    const location='Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'
    check(process.platform==='darwin'&&['/'+location,join(homedir(),location)].includes(binary),'unverified')
    try {execFileSync('/usr/bin/codesign',['--verify','--strict','-R','=anchor apple generic and certificate leaf[subject.OU] = "2DC432GLL2" and identifier "codex"',binary],{stdio:'ignore',timeout:6000})}
    catch {fail('unverified')}
  }
}
const disabled=['chronicle','code_mode','code_mode_only','shell_tool','unified_exec','apps','computer_use','plugins','multi_agent','hooks','js_repl','code_mode_host','sleep_tool','shell_snapshot','memories']
const settings=['web_search="disabled"','mcp_servers={}','allow_login_shell=false','approval_policy="never"','sandbox_mode="read-only"','skills.bundled.enabled=false','skills.include_instructions=false','features.request_permissions_tool=false','check_for_update_on_startup=false','project_doc_max_bytes=0','analytics.enabled=false']
export function options(binary,cwd) {
  // Disabling the parent table alone would merge enabled per-server settings.
  // Keep just the validated names and disable every local server for this process.
  const opt={cwd,encoding:'utf8',timeout:8000,maxBuffer:2**21,windowsHide:true,stdio:['ignore','pipe','ignore']}
  let servers
  try{servers=JSON.parse(execFileSync(binary,['mcp','list','--json'],opt)).map(s=>s.name)}
  catch{fail('policy')}
  check(servers.length<128&&servers.every(k=>typeof k==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(k)),'policy')
  const command=win?'C:/Windows/System32/bos-disabled.invalid':'/usr/bin/false'
  const config=Object.fromEntries([...new Set([...servers,'node_repl'])].map(name=>['mcp_servers.'+name,{command,enabled:false}]))
  return {config,flags:[...disabled.flatMap(f=>['--disable',f]),...[...settings,...Object.keys(config).map(name=>name+'={command="'+command+'",enabled=false}')].flatMap(v=>['-c',v])]}
}

const searchMethods=new Set(['initialize','account/read','mcpServerStatus/list','thread/start','turn/start','turn/interrupt'])
const promptMethods=new Set([...searchMethods,'model/list'])
const version='8.0.0'
const workInfo={name:'bos_desktop',title:'bOS Work',version}
const privateInfo={name:'bos_macos',title:'Workspace bOS',version}
function failure(method,error,work){
  if(!work){
    if(/active writer|already (?:open|locked|active|in use)|thread is busy/i.test(error.message||''))return 'busy'
    return method==='turn/start'?'turn':'protocol'
  }
  // Never retry a generation. Only a refused resume may select another writer.
  return method==='thread/resume'&&error.code===-32600&&String(error.message).includes('already has an active writer')?'writer':'failed'
}
function session(binary,cwd,methods,notify,closed,env,signal){
  const {config,flags}=options(binary,cwd)
  const work=methods===apiMethods
  if(methods===searchMethods){
    // Only explicit public research can use search. The private API below
    // cannot select arbitrary flags, enable tools or resume a Work thread.
    const web=flags.indexOf('web_search="disabled"'),host=flags.indexOf('code_mode_host')
    check(web>0&&host>0&&flags[host-1]==='--disable','policy')
    flags[web]='web_search="live"';flags[host-1]='--enable';flags.push('--search')
  }
  const channel=openChannel(binary,cwd,{
    flags,env,signal,notify,methods,onClose:closed,clientInfo:work?workInfo:privateInfo,
    disconnected:work?'closed':'disconnected',
    failure:(method,error)=>Error(failure(method,error,work))
  })
  return {...channel,config,cwd}
}

export function privateSession(notify=()=>{},search=false,signal){
  check(process.platform==='darwin','mac')
  verify(cli)
  const cwd=mkdtempSync(join(tmpdir(),'workspace-bos-'))
  const clean=()=>rmSync(cwd,{recursive:true,force:true})
  try{
    return session(cli,cwd,search?searchMethods:promptMethods,notify,clean,{
      HOME:homedir(),TMPDIR:tmpdir(),PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8',USER:process.env.USER||''
    },signal)
  }catch(e){clean();throw e}
}

export async function workSession(binary,cwd,notify,closed,signal){
  verify(binary)
  const api=session(binary,cwd,apiMethods,notify,closed,undefined,signal)
  try{
    await api.ready()
    return {call:api.call,close:api.close,config:api.config}
  }catch(e){await api.close();throw e}
}

export async function safe(call,config) {
  const s=await call('mcpServerStatus/list',{limit:100})
  check(!s.nextCursor&&Array.isArray(s.data)&&s.data.every(r=>Object.hasOwn(config,'mcp_servers.'+r.name)&&config['mcp_servers.'+r.name]?.enabled===false&&r.tools&&!Object.keys(r.tools).length&&!r.resources?.length&&!r.resourceTemplates?.length),'policy')
}

// A missing interrupt acknowledgement must not leave a helper alive. The
// controller also closes a child that is still waiting to initialize.
export async function stopSession(controller,interrupt,api){
  let timer
  try{
    if(interrupt)await Promise.race([interrupt(),new Promise(resolve=>{timer=setTimeout(resolve,650)})])
  }catch{ /* Disconnected during shutdown. */ }
  finally{
    clearTimeout(timer)
    controller.abort()
    await api?.close()
  }
}
