// Standalone commands are also used by air-gapped installations. Nothing
// starts an asset download unless the operator explicitly chooses prepare.
import {join,resolve} from 'node:path'
import {homedir} from 'node:os'
import {machine,describe,models,profile} from './catalog.mjs'
import {prepareFiles,verifyFiles} from './files.mjs'
import {alias,question,runModel} from './runner.mjs'
import {outside} from '../secure.mjs'

const usage='node launch.mjs ai list | ai prepare|verify|check 4b|9b|35b [darwin-arm64|linux-arm64|linux-x64|cuda]'
const fail=message=>{throw Object.assign(Error(message),{show:true,safe:true})}
export function location(env,root=resolve(import.meta.dirname,'../..')){
  const home=resolve(env.BOS_HOME||join(homedir(),'.bos-office'))
  const path=resolve(env.BOS_X_HOME||join(home,'ai'))
  for(const p of [root,env.BOS_DATA_DIR||join(home,'office'),resolve(env.BOS_MASTER_FILE||join(home,'keys','master'),'..')]){
    if(!outside(p,path)||!outside(path,p))fail('Keep AI files separate from the program, database and keys.')
  }
  return path
}
export async function ai(argv,env,root){
  const [action,model,device=machine()]=argv
  const print=data=>console.log(JSON.stringify(data))
  if(action==='list'&&argv.length===1)return print(Object.entries(models).map(([id,m])=>({id,...m})))
  if(!['prepare','verify','check'].includes(action)||!Object.hasOwn(models,model)||argv.length>3)fail(usage)
  const path=location(env,root)
  let info
  try{info=describe(model,device)}catch{fail(usage)}
  const ac=new AbortController(),signal=ac.signal,cancel=()=>ac.abort()
  process.once('SIGINT',cancel)
  process.once('SIGTERM',cancel)
  try{
    if(action==='prepare'){
      let last=-1
      await prepareFiles(path,model,device,{signal,progress(file,done,total){
        const pct=Math.floor(done*100/total)
        if(last!==pct&&(last<0||last>pct||pct>=last+5||pct===100)){
          process.stderr.write(file+'  '+pct+'%\n')
          last=pct
        }
      }})
    }else if(action==='verify')await verifyFiles(path,model,device,signal)
    else{
      const runner=await runModel({path,model,device,signal})
      try{
        const reply=await runner.exchange(question(model),AbortSignal.any([signal,AbortSignal.timeout(90000)]))
        const choice=reply?.choices?.[0]
        if(choice?.finish_reason!=='stop'||choice.message?.role!=='assistant'||!/^ok[.!]?$/i.test(choice.message.content?.trim()))
          fail('The Qwen readiness test returned an unexpected answer.')
      }finally{await runner.stop()}
    }
    print({ok:true,action,...info})
  }catch(e){
    if(signal.aborted)fail('Cancelled. Run prepare again to resume the download.')
    if(e.safe||/^(?:Check |Asset |Another preparation|Not enough GPU|Download interrupted|More disk|Use an x86|Model startup|Existing file)/.test(e.message)&&!e.message.includes('/'))
      fail(e.message)
    fail('Check the model files, private folder and processor, then run ai verify or ai check again.')
  }finally{
    process.off('SIGINT',cancel)
    process.off('SIGTERM',cancel)
  }
}
export async function managed(env,legacy,signal,office,dependencies){
  if(!env.BOS_X_MODEL&&!env.BOS_X_COMPUTE)return {config:legacy}
  if(legacy)fail('Choose one AI processor. Clear BOS_LOCAL_* before running bOS X.')
  const device=env.BOS_X_COMPUTE||'server',model=env.BOS_X_MODEL
  if(device==='none'&&model==='web')return {config:null}
  if(!Object.hasOwn(models,model)||!['server','cuda','vast'].includes(device))fail('Choose a supported bOS X model and processor.')
  const path=location(env)
  const processor={type:device==='vast'?'vast':'server',model}
  let service,power
  if(device==='vast'){
    const {broker}=await import('./relay.mjs')
    service=broker(path,model)
    if(office&&env.BOS_HOME){
      const {existsSync}=await import('node:fs')
      const {read}=await import('../secure.mjs')
      const file=join(env.BOS_HOME,'service.json')
      if(existsSync(file)){
        const record=JSON.parse(read(file,4096))
        if(record.id===office.id&&record.compute==='vast'&&record.model===model&&record.gpu?.receipt==='accepted'){
          const {powerStore}=await import('./power-store.mjs')
          const {powerControl}=await import('./power.mjs')
          power=powerControl(powerStore(path,office,record),service,dependencies)
        }
      }
    }
  }else{
    try{service=await runModel({path,model,device:device==='cuda'?'cuda':machine(),signal})}
    catch{fail('Could not start Qwen. Check model files and hardware with node launch.mjs ai check '+model+(device==='cuda'?' cuda':'')+'.')}
  }
  let ready=true
  service.done?.then(()=>{ready=false},()=>{ready=false})
  const availability=service.availability??(()=>ready?'ready':'offline')
  const stop=async()=>{try{await service.stop()}finally{await power?.close({pauseOnExit:true})}}
  return {config:{model:alias(model),processor,availability:power?.state??availability,exchange:service.exchange,power},relay:service.handle,stop,done:service.done}
}
