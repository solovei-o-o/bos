// Local profiles only. Does not read the bOS database, forward service
// credentials or run the model during installation. No shell substitution.
import {createHash} from 'node:crypto'
import {localProfile,localConfig,localMatches} from './local-profile.mjs'
import {spawnSync} from 'node:child_process'
import {homedir} from 'node:os'
import {join,resolve} from 'node:path'
import {existsSync,readFileSync,writeFileSync,mkdirSync,lstatSync,realpathSync} from 'node:fs'

const here=import.meta.dirname
const packaged=existsSync(join(here,'frontier-mcp.mjs'))
const adapter=packaged?join(here,'frontier-mcp.mjs'):resolve(here,'../../macOS/frontier-mcp.mjs')
const adapterBytes=packaged?()=>readFileSync(adapter):(await import('../company-connector.mjs')).standalone
const {destination,tools,dayTools}=await import(adapter)
const err=message=>{throw Object.assign(Error(message),{show:true})}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
export const clients={codex:'Codex',openclaw:'OpenClaw',hermes:'Hermes Agent',qwencode:'Qwen Code'}
const specs={
  codex: {bin:'codex',file:'.codex/config.toml',add:(cmd,a)=>['--',cmd,...a],check:['get','bos','--json'],
    ready:(v,c,a)=>{const t=JSON.parse(v);return t.name==='bos'&&t.enabled!==false&&t.transport?.command===c&&JSON.stringify(t.transport.args)===JSON.stringify(a)}},
  openclaw: {bin:'openclaw',start:['tui','--local'],file:'.openclaw/openclaw.json',add:(cmd,a)=>['--command',cmd,...a.flatMap(v=>['--arg',v])],check:['doctor','bos','--probe','--json'],
    ready:v=>JSON.parse(v).servers.some(s=>s.name==='bos'&&s.ok===true)},
  hermes: {bin:'hermes',file:'.hermes/config.yaml',add:(cmd,a)=>['--command',cmd,'--args',...a],check:['test','bos'],
    ready:v=>/Connected \(/.test(v)&&/Tools discovered:\s*[1-9]/.test(v)},
  qwencode: {bin:'qwen',file:'.qwen/settings.json',add:(cmd,a)=>[cmd,...a],check:['list'],
    ready:v=>v.split('\n').some(line=>/^\s*✓?\s*bos:.*\bConnected\b/.test(line))}
}
export function target(input){
  if(typeof input!=='string'||!input||input.startsWith('-'))err('Choose your HTTPS origin or the connection.json from your administrator.')
  let cfg
  if(input.startsWith('https://'))cfg={version:1,origin:input,pin:'public'}
  else{
    const s=lstatSync(input)
    if(!s.isFile()||s.size>1024)err('Expected a small connection.json file.')
    cfg=JSON.parse(readFileSync(input,'utf8'))
  }
  if(cfg?.version!==1||typeof cfg.origin!=='string'||typeof cfg.pin!=='string'||Object.keys(cfg).length!==3)
    err('Expected only version, origin and pin.')
  try{destination(cfg.origin,cfg.pin)}catch{err('Use an exact HTTPS company origin or a verified local connection file.')}
  return {version:1,origin:cfg.origin,pin:cfg.pin}
}
export function plan(agent,cfg,file=adapter){
  if(!Object.hasOwn(specs,agent))err('Use codex, openclaw, hermes or qwencode.')
  const spec=specs[agent],command=process.execPath,args=[file,agent,cfg.origin,cfg.pin]
  const before=agent==='qwencode'?['--scope','user','--transport','stdio']:[]
  return {command,args,cli:spec.bin,add:['mcp','add',...before,'bos',...spec.add(command,args)],check:['mcp',...spec.check]}
}
function cleanEnv(dir){
  const env={}
  for(const name of ['PATH','TERM','LC_ALL','LANG','TMPDIR','COLORTERM','USER','LOGNAME','SHELL','NODE_EXTRA_CA_CERTS'])
    if(process.env[name])env[name]=process.env[name]
  return {...env, HOME:dir,XDG_CONFIG_HOME:join(dir,'.config'),XDG_CACHE_HOME:join(dir,'.cache'),
    XDG_DATA_HOME:join(dir,'.local/share'),XDG_STATE_HOME:join(dir,'.local/state'),NO_COLOR:'1',
    OPENCLAW_HOME:dir,OPENCLAW_STATE_DIR:join(dir,'.openclaw'),OPENCLAW_CONFIG_PATH:join(dir,'.openclaw/openclaw.json'),
    HERMES_HOME:join(dir,'.hermes'),CODEX_HOME:join(dir,'.codex'),QWEN_CODE_HOME:dir}
}
// Verify the launcher's transport before a native probe can run it. Hermes
// emits plain, single or double quoted YAML scalars and can fold long paths.
// Only accept its generated bOS stanza. Do not interpret arbitrary YAML.
function hermesTransport(source){
  if(source.trimStart().startsWith('{'))return JSON.parse(source).mcp_servers?.bos
  const blocks=source.replace(/\r\n/g,'\n').split(/^mcp_servers:[ \t]*\n/m)
  if(blocks.length!==2)return
  const lines=blocks[1].split('\n'),at=lines.indexOf('  bos:')
  if(at<0||at!==lines.lastIndexOf('  bos:')||lines.slice(0,at).some(line=>/^\S/.test(line)))return
  const partial=[]
  for(const line of lines.slice(at+1)){
    if(!line.trim()||line.trimStart().startsWith('#'))continue
    if(!line.startsWith('    '))break
    if(/^ {8}\S/.test(line)&&partial.length&&/^(    command: |      - )/.test(partial.at(-1)))
      partial[partial.length-1]+=' '+line.trim()
    else partial.push(line)
  }
  const scalar=s=>{
    if(s.startsWith('"'))return JSON.parse(s)
    if(s.startsWith("'"))return s.endsWith("'")?s.slice(1,-1).replaceAll("''","'"):undefined
    return s
  }
  if(!partial[0]?.startsWith('    command: ')||partial[1]!=='    args:')return
  const t={command:scalar(partial[0].slice(13)),args:[]}
  for(let i=2;i<partial.length;i++){
    const line=partial[i]
    if(line.startsWith('      - ')&&i<6)t.args.push(scalar(line.slice(8)))
    else if(!/^(    enabled: true|    tools:|      (include|exclude):|        - bos_[a-z_]+)$/.test(line))return
  }
  return t
}
export function registered(agent,settings,{command,args}){
  try{
    if(agent==='codex'){
      // Codex exposes the decoded TOML transport via 'mcp get', without
      // executing the server. Its structured response is checked by ready().
      return [command,...args].every(v=>settings.includes(v)||settings.includes(JSON.stringify(v).slice(1,-1)))
    }
    const t=agent==='hermes'?hermesTransport(settings):agent==='openclaw'
      ?JSON.parse(settings).mcp?.servers?.bos:JSON.parse(settings).mcpServers?.bos
    return t?.command===command&&JSON.stringify(t.args)===JSON.stringify(args)&&
      !['env','url','httpUrl','cwd','envFile','headers'].some(key=>key in t)&&(!t.type||t.type==='stdio')
  }catch{return false}
}
function verifyLocal({command,args},options){
  const expected=args[4]==='day'?dayTools:tools
  const input=[{id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'bos-test',version:'1'}}},
    {method:'notifications/initialized'},{id:2,method:'tools/list'}].map(m=>JSON.stringify({jsonrpc:'2.0',...m})+'\n').join('')
  const result=spawnSync(command,args,{...options,input,timeout:15000})
  const [hello,list]=result.stdout?.trim().split('\n').map(l=>JSON.parse(l))??[]
  if(result.status!==0||hello?.result?.serverInfo?.name!=='bos-company'||
    JSON.stringify(list?.result?.tools)!==JSON.stringify(expected))err('The isolated MCP stdio check did not pass.')
  return {server:hello.result.serverInfo,tools:list.result.tools.map(tool=>tool.name)}
}
function privateDir(dir){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const s=lstatSync(dir)
  if(!s.isDirectory()||(s.mode&0o077)!==0||s.uid!==process.getuid())err('Use a personal directory with mode 0700.')
  return realpathSync(dir)
}
// A deliberately small, separate Qwen profile for the first local roll-out.
// The office still requires a human grant. CLI settings reduce tool clutter,
// they do not replace OS isolation or a network policy on the host.
function daily(agent,model,port,origin){
  return localProfile(agent,model,port,origin,dayTools.map(tool=>tool.name))
}
export const localQwen=(...values)=>daily('qwencode',...values)
export function main(argv){
  const [agent,action,connection,...rest]=argv
  if(!agent||agent==='--help'){
    console.log('node agents/run.mjs <codex|openclaw|hermes|qwencode> <up|plan|test|install|check|start> <connection.json|https://office.example>')
    console.log('node agents/run.mjs <openclaw|hermes|qwencode> <local|local-check> connection.json MODEL PORT')
    return
  }
  const offline=['openclaw','hermes','qwencode'].includes(agent)&&['local','local-check'].includes(action)
  if(offline?rest.length!==2:rest.length||!['up','plan','test','install','check','start'].includes(action))err('See --help for valid arguments.')
  const setup=offline||action==='up'||action==='install'
  const cfg=target(connection),preview=plan(agent,cfg)
  const local=offline?daily(agent,rest[0],rest[1],cfg.origin):null
  if(action==='plan')return console.log(JSON.stringify(preview,null,2))
  if(action==='test')return console.log(JSON.stringify(verifyLocal(preview,{encoding:'utf8',env:cleanEnv(here)})))
  if(['BOS_HOME','BOS_MASTER_FILE','BOS_DATA_DIR','BOS_RECOVERY_FILE','BOS_CARE_KEY_FILE','BOS_CHANNEL_SIGNING_FILE','BOS_NEXT_MASTER_FILE','BOS_LOCAL_KEY_FILE','BOS_TLS_KEY_FILE'].some(key=>process.env[key]))
    err('Run the agent as a separate user outside the server environment.')
  const src=adapterBytes()
  const skill=join(here,'skills','bos-office')
  const files=['SKILL.md',...(agent==='codex'?['agents/openai.yaml']:[])]
    .map(name=>[name,readFileSync(join(skill,name))])
  const base=privateDir(resolve(process.env.BOS_AGENT_HOME||join(homedir(),'.bos-agents')))
  const id=digest(JSON.stringify([cfg,digest(src),process.execPath,...(local?[local]:[]),...files.map(([name,bytes])=>[name,digest(bytes)])])).slice(0,20)
  const path=join(base,agent+'-'+id)
  const first=!existsSync(path)
  if(first&&!setup)err('This profile is not installed. Run install first.')
  const dir=privateDir(path),file=join(dir,'frontier-mcp.mjs')
  const spec=specs[agent],config=join(dir,spec.file)
  const profile=plan(agent,cfg,file)
  if(local)profile.args.push('day')
  const options={encoding:'utf8',env:cleanEnv(dir),cwd:dir}
  if(first)writeFileSync(file,src,{mode:0o600,flag:'wx'})
  if(!lstatSync(file).isFile()||!src.equals(readFileSync(file)))err('Unexpected MCP adapter. Review the isolated profile.')
  const root=privateDir(join(dir,spec.file.split('/')[0]))
  const rules=privateDir(join(privateDir(join(agent==='codex'?privateDir(join(dir,'.agents')):root,'skills')),'bos-office'))
  for(const [name,bytes] of files){
    if(name.includes('/'))privateDir(join(rules,name.split('/')[0]))
    const dest=join(rules,name)
    if(first)writeFileSync(dest,bytes,{mode:0o600,flag:'wx'})
    if(!lstatSync(dest).isFile()||!bytes.equals(readFileSync(dest)))err('The bOS office skill has changed. Check this profile before continuing.')
  }
  const info=verifyLocal(profile,options)
  const invoke=(args,interactive=false)=>{
    const call=spawnSync(spec.bin,args,{...options,stdio:interactive?'inherit':'pipe',timeout:interactive?undefined:60000})
    if(call.error?.code==='ENOENT')err('Install '+spec.bin+' from the official source for this account, then retry.')
    if(call.status!==0)err('The native CLI did not complete successfully. Check the client version and retry.')
    return call.stdout?.replace(/\x1b\[[\d;]*m/g,'')??''
  }
  // Existing bOS-specific client settings are never merged or replaced.
  const expected=local?localConfig(local,profile,dir):null
  if(first&&expected)writeFileSync(config,JSON.stringify(expected,null,2)+'\n',{mode:0o600,flag:'wx'})
  if(!local&&setup&&!existsSync(config))invoke(profile.add,true)
  if(!existsSync(config)||!lstatSync(config).isFile())err('No MCP configuration was saved. Finish the CLI setup when ready.')
  const settings=readFileSync(config,'utf8')
  if(!registered(agent,settings,profile)||expected&&!localMatches(local,settings,expected))
    err('This configuration has changed. Check the bOS entry before using it.')
  const native=invoke(profile.check)
  if(!spec.ready(native,profile.command,profile.args))err('Client has not confirmed the bOS MCP configuration.')
  console.log(JSON.stringify({agent,origin:cfg.origin,profile:dir,skill:rules,...info,...(local?{tools:local.includeTools,model:local.model,endpoint:local.endpoint}:{}),check:agent==='codex'?'cli-config+stdio':'cli-probe+stdio',authorization:'requires-human'}))
  if(action==='local')invoke(local.args,true)
  else if(action==='start'||action==='up')invoke(spec.start??[],true)
}
export async function launch(argv){
  process.umask(0o077)
  try{
    const root=resolve(here,'..')
    if(existsSync(join(root,'PROOF.json'))||process.env.BOS_RELEASE_PIN){
      const {inspect}=await import('../verify.mjs')
      inspect(process.env.BOS_RELEASE_PIN,root)
    }
    main(argv)
  }
  catch(e){console.error(e.show?e.message:'Could not verify this profile. Check the connection file, client and directory permissions.');process.exitCode=1}
}
if(import.meta.main)await launch(process.argv.slice(2))
