import {catalogRoute} from './links.mjs'
import {PickOffice} from './package.jsx'
import {encodeChoice} from '../../../app/components/team/store/files'
import {useEffect,useRef,useState} from 'react'
import {Laptop,Cpu,Server,MonitorDown,LockKeyhole,ChevronLeft,LoaderCircle,CircleCheck,RefreshCw} from 'lucide-react'
import {mount,Jump,Warning,Secret,Primary,CopyText,Rates,Terms} from './frame.jsx'
import {prefix,planTypes,isToken,validSHA,issuer} from '../logic.mjs'
import {publicIPv4} from '../../../engine/runtime/x/address.mjs'
import {Local} from './local.jsx'
import {CostLink,CostView} from './cost.jsx'
import {maintenanceLabels} from './maintenance.mjs'
import {priceRoute,useCosts} from './cost-state.mjs'
import {pending,restore,begin,clearOrder,canActivate} from './session.mjs'

const release=BOS_INSTALL_DIGEST,starters=BOS_STARTERS
// An explicit deep link opens the customer's server tab. A pending
// reservation always takes precedence so a reload can recover it.
const packagePage=catalogRoute(location.hash)
if(packagePage)history.replaceState(null,'',location.pathname+'#'+packagePage.lang)
const route=location.hash.match(/^#(own|local|cpu|cloud|update)\/(uk|en|he|ru)(?:\/((?:gpu-)?(?:35b|9b|4b)|web))?$/)
const wanted=route?.[3]
const initialGpu=priceRoute?.[4]||(wanted?.startsWith('gpu-')?wanted.slice(4):'35b')
const initialCpu=['4b','9b','web'].includes(wanted)?wanted:null
if(priceRoute)history.replaceState(null,'',location.pathname+'#'+priceRoute[1])
if(route)history.replaceState(null,'',location.pathname+'#'+route[2])
const preferred=route&&!(route[1]==='local'&&!starters.length)?route[1]:'cloud'
const provider='https://app.bitlaunch.io/'
async function send(action,token,data={}){
  const r=await fetch(prefix+'api/'+action,{method:'POST',cache:'no-store',credentials:'omit',
    redirect:'error',headers:{'content-type':'application/json','x-bos-setup':'1'},
    body:JSON.stringify({token,...data}),signal:AbortSignal.timeout(action==='order'?65000:32000)})
  const body=await r.json()
  if(!r.ok||body?.error)throw Object.assign(Error('setup'),{code:body?.error})
  return body
}

function verifiedCommand(option){
  const archive=issuer+prefix+'bin/'+release+'.sh'
  return "sudo /bin/bash -ec 'umask 077; d=$(mktemp -d /root/.bos-XXXXXXXX); cd \"$d\"; curl -fsS --proto =https --retry 4 --max-time 120 -o launch.sh "+
    archive+'; echo "'+release+'  launch.sh" | sha256sum --check --status; exec /bin/bash launch.sh '+option+"'"
}

function Maintenance({t,lang,n,close}){
  const label=maintenanceLabels(n)
  const refresh=verifiedCommand('refresh-updater')
  return <section className="panel stack maintenance">
    <button type="button" className="back" onClick={close}><ChevronLeft className="arrow"/>{label('backInstall')}</button>
    <h1>{label('upTitle')}</h1>
    <p className="lede">{label('upLead')}</p>
    <h2>{label('upFirst')}</h2>
    <p className="note">{label('upCheck')}</p>
    <code className="command" dir="ltr">sudo bos-x-update verify</code>
    <h2>{label('upPatch')}</h2>
    <p className="note">{label('upNoSwitch')}</p>
    <code className="command refresh" dir="ltr">{refresh}</code>
    <CopyText t={t} value={refresh} label={t('copyLaunch')}/>
    <h2>{label('upLast')}</h2>
    <code className="command" dir="ltr">sudo bos-x-update check</code>
    <p className="note">{label('upLastLine')}</p>
    <Jump href={(lang==='uk'?'/':'/'+lang+'/')+'guide/care/'}>{label('upGuide')}</Jump>
  </section>
}

function Self({t,lang,model,choose,gpu}){
  const [accept,set]=useState(false)
  const plan=planTypes[model]
  const command=verifiedCommand((model==='vast'&&gpu!=='35b'?'vast-'+gpu:model)+' self')
  return <section className="stack">
    <strong>{t('ownTitle')}</strong>
    <Rates t={t} available={['9b','4b','35b','vast','web']} value={model} onChange={v=>{choose(v);set(false)}}/>
    <p className="note">{plan.cpu} vCPU · {plan.ram} GB {t('memory')} · {plan.disk} GB {t('disk')}. {t('ports')} {model==='vast'?t('aiLater')+' · Qwen '+gpu.toUpperCase():model==='web'?t('webHelp'):''}</p>
    <Terms t={t} checked={accept} set={set}/>
    {accept&&<><p>{t('run')}</p><code className="command" dir="ltr">{command}</code><CopyText value={command} t={t}/></>}
    <Jump href={(lang==='uk'?'/':'/'+lang+'/')+'cloud/#local'}>{t('offline')}</Jump>
  </section>
}

function Intro({packages,select,choose,t,lang,n,costs,err,onOptions,onResume,error,problem,mode,toggle}){
  const [busy,running]=useState(false)
  const guided=mode==='cloud'
  const own=mode==='own',local=mode==='local'
  const [server,changeServer]=useState(preferred==='own'&&wanted?(wanted.startsWith('gpu-')?'vast':wanted):'9b')
  const [device,changeDevice]=useState(preferred==='local'&&wanted==='9b'?'9b':'4b')
  const cpu=mode==='cpu'
  const noModel=cpu&&initialCpu==='web'||own&&server==='web'
  const selected=own?(server==='vast'?'gpu-'+costs.model:server):local?device:initialCpu
  const destination=local?'local/cpu/'+device:own?'server/'+(server==='vast'?'gpu/'+costs.model:(noModel?'web/':'cpu/')+server):
    guided?'cloud/gpu/'+costs.model:'cloud/'+(noModel?'web':'cpu')+'/'+(initialCpu||'9b')
  const switchTab=target=>{change('');problem(null);toggle(target)}
  useEffect(()=>{
    if(costs.visible)return
    const tag=mode==='cloud'?costs.model==='35b'?(lang==='uk'?'':'#'+lang):'#cloud/'+lang+'/gpu-'+costs.model:
      '#'+mode+'/'+lang+(selected?'/'+selected:'')
    history.replaceState(null,'',location.pathname+tag)
  },[mode,lang,costs.visible,costs.model,selected])
  const [key,change]=useState('')
  const resume=pending()
  const enter=async e=>{
    e.preventDefault()
    if(busy)return
    const token=key.trim()
    if(!isToken(token))return problem('key')
    running(true)
    problem(null)
    try{
      if(resume){
        try{onResume(token,await restore(token))}catch{problem('key')}
      }else onOptions(token,await send('options',token))
    }catch(error){problem(error.code||'provider')}
    finally{running(false)}
  }
  if(costs.visible&&!busy)return <CostView {...{n,costs}}/>
  if(mode==='update'&&!resume)return <Maintenance t={t} lang={lang} n={n} close={()=>switchTab('cloud')}/>
  return <section className={'panel'+(own?' own':local?' local':'')}>
    <div className="xpk-entry">{!resume&&<a className="back all-paths" href={(lang==='uk'?'/':'/'+lang+'/')+'install/#'+destination}><ChevronLeft className="arrow"/>{t('setupModes')}</a>}
      {!resume&&<PickOffice lang={lang} t={t} value={packages} select={select} disabled={busy} initial={choose}/>}
    </div>
    <h1>{noModel?t('web'):<>{t('title')} <span>{t('ai')}</span></>}</h1>
    <p className="lede">{guided?t('team'):local?<>{t('localAI')}<br/>{t('noAccount')}</>:<>{t(noModel?'webHelp':cpu?'noGPU':'intro')}{mode==='cpu'&&initialCpu&&initialCpu!=='web'?' · Qwen '+initialCpu.toUpperCase():''}<br/>{t('team')}</>}</p>
    {guided?<div className="office-route" aria-label={t('location')} role="group">
      <div><Server aria-hidden="true"/><div><b dir="ltr">BitLaunch</b><span>{t('officeData')}</span></div></div>
      <span aria-hidden="true">+</span>
      <div><Cpu aria-hidden="true"/><div><b dir="ltr">Vast.ai</b><span dir="ltr">GPU · Qwen {costs.model.toUpperCase()}</span></div></div>
    </div>:mode==='cpu'?<button className="back cpu-back" type="button" disabled={busy} onClick={()=>switchTab('cloud')}>
      <ChevronLeft className="arrow"/>BitLaunch + Vast.ai</button>:<div className={starters.length?'tabs paths':'tabs'} role="group" aria-label={t('location')}>
      <button disabled={busy} aria-pressed={mode==='cloud'} onClick={()=>switchTab('cloud')}><Server/>BitLaunch</button>
      <button disabled={busy} aria-pressed={own} onClick={()=>switchTab('own')}><Laptop/>{t('own')}</button>
      {starters.length>0&&<button disabled={busy} aria-pressed={local} onClick={()=>switchTab('local')}><MonitorDown/>{t('onDevice')}</button>}
    </div>}
    {guided&&!resume&&<CostLink {...{n,costs,busy}}/>}
    {own?<Self t={t} lang={lang} model={server} choose={changeServer} gpu={costs.model}/>:local?<Local kits={starters} t={t} model={device} choose={changeDevice}/>:<form onSubmit={enter} autoComplete="off">
      <Secret id="token" t={t} placeholder={t('paste')} maxLength={3072} value={key}
        disabled={busy} aria-describedby="privacy" onChange={e=>{change(e.target.value);problem(null)}}>
        <span><label htmlFor="token">{t('token')}</label>
          <Jump href="https://developers.bitlaunch.io/docs/getting-started">{t('where')}</Jump></span>
      </Secret>
      <p className="privacy" id="privacy"><LockKeyhole/>{t('privacy')}</p>
      {resume&&<p className="note">{t('resume')}</p>}
      <Warning message={error&&err(error)}/>
      <Primary busy={busy}>{t(busy?'wait':resume?'retry':'next')}</Primary>
      {!resume&&<p className="caption">{t(guided?'twoBills':'later')}</p>}
    </form>}
    {guided&&!resume&&<details className="advanced">
      <summary>{t('otherWays')}</summary>
      <div>
        <button type="button" disabled={busy} onClick={()=>switchTab('own')}><Laptop/>{t('own')}</button>
        {starters.length>0&&<button type="button" disabled={busy} onClick={()=>switchTab('local')}><MonitorDown/>{t('onDevice')}</button>}
        <button type="button" disabled={busy} onClick={()=>switchTab('cpu')}><Cpu/>{t('onlyCPU')}</button>
        <button type="button" disabled={busy} onClick={()=>switchTab('update')}><RefreshCw/>{maintenanceLabels(n)('upTitle')}</button>
      </div>
    </details>}
  </section>
}

function Quote({packages,t,n,costs,err,catalogue,token,exit,start,flag}){
  const {choices,keys}=catalogue
  const [plan,select]=useState(choices[0])
  const [ssh,setKey]=useState(keys.length===1?keys[0].id:'')
  const [checked,accept]=useState(false)
  const [busy,wait]=useState(false)
  const [error,setError]=useState(null)
  const change=p=>{select(p);accept(false);setError(null)}
  const submit=async e=>{
    e.preventDefault()
    if(!checked||busy||keys.length&&!ssh)return
    if(release!==catalogue.release)return location.reload()
    wait(true)
    setError(null)
    let session
    try{session=await begin(token,!keys.length,catalogue.guided?costs.model:undefined,packages)}catch{setError('storage');wait(false);return}
    const input={quote:plan.id,challenge:session.challenge,accept:true,...(ssh?{ssh}:{secret:session.password})}
    let first
    try{first=await send('order',token,input)}
    catch(e){
      if(['key','capacity','confirm','format','price','ssh','busy','rejected'].includes(e?.code)){
        clearOrder()
        accept(false)
        if(['price','key','capacity','confirm','ssh'].includes(e.code))flag(e.code)
        else setError(e.code)
        wait(false)
        return
      }
    }
    start(token,{...session,first})
  }
  useEffect(()=>{if(costs.visible)accept(false)},[costs.visible])
  if(costs.visible&&!busy)return <CostView {...{n,costs,plan}}/>
  return <form className="panel stack" onSubmit={submit}>
    <button className="back" type="button" disabled={busy} onClick={exit}><ChevronLeft className="arrow"/>{t('back')}</button>
    <h1>{t(catalogue.guided?'officeVps':'choose')}</h1>
    <fieldset className="stack" disabled={busy}>
      {!catalogue.guided&&<Rates t={t} available={[...new Set(choices.map(c=>c.model))]} value={plan.model} onChange={id=>change(choices.find(p=>p.model===id&&p.location===plan.location)??choices.find(p=>p.model===id))}/>}
      {plan.model==='vast'&&<small>{t('aiLater')}</small>}
      <label className="field">{t('server')}
        <select dir="ltr" value={plan.id} onChange={e=>change(choices.find(p=>p.id===e.target.value))}>
          {choices.filter(p=>p.model===plan.model).map(p=><option key={p.id} value={p.id}>{p.location}, {p.iso} · {p.provider} · $ {p.monthly}</option>)}
        </select>
      </label>
      <small dir="ltr">Ubuntu 24.04 · {plan.cpu} vCPU · {plan.ram/1024} GB RAM · {plan.disk} GB {t('disk')}{plan.traffic?' · '+plan.traffic+' GB traffic':''}</small>
      {keys.length?<label className="field">{t('adminKey')}
        <select dir="ltr" required value={ssh} onChange={e=>{setKey(e.target.value);accept(false)}}>
          <option value="">{t('chooseKey')}</option>
          {keys.map(k=><option key={k.id} value={k.id}>{k.name} · {k.hint||k.id.slice(-8)}</option>)}
        </select>
      </label>:<p className="note">{t('generated')}</p>}
      <p className="bill">{t('charge')}<strong dir="ltr">$ {plan.monthly} / {t('month')} · $ {plan.hourly/1000} / {t('hour')}</strong>
        <small>{t('billing')}</small></p>
      {catalogue.guided&&<CostLink {...{n,costs,plan,busy}}/>}
      <Terms t={t} checked={checked} set={accept}/>
    </fieldset>
    <Warning message={error&&err(error)}/>
    <Primary disabled={!checked||!!keys.length&&!ssh} busy={busy}>{t(busy?'paid':'go')}</Primary>
  </form>
}

function Monitor({packages,t,lang,err,token,session,exit,quote}){
  const [ip,address]=useState(session.first?.ip)
  const [stage,set]=useState(session.first?.status==='unknown'?'pending':'ip')
  const [halt,error]=useState(null)
  const [canRetry,retry]=useState(false),[busy,wait]=useState(false)
  const [watch,again]=useState(0)
  async function recheck(){
    if(busy)return
    error(null);wait(true)
    try{
      const data=await send('recheck',token,{challenge:session.challenge})
      if(data.release&&data.choices?.length){
        clearOrder()
        quote(data)
      }else{
        retry(false);again(i=>i+1)
      }
    }catch(e){error(e.code||'provider')}
    finally{wait(false)}
  }
  const [saved,mark]=useState(!session.password)
  const jump=()=>{
    if(!canActivate(session.at)){error('expired');return}
    location.replace('https://'+ip+'/#'+session.code+'/'+lang+(['4b','9b'].includes(session.gpu)?'/'+session.gpu:'')+encodeChoice(packages))
  }
  useEffect(()=>{
    let quit=false,timer,attempt=0,target=session.first?.ip
    const check=async()=>{
      if(!canActivate(session.at)){error('expired');return}
      try{
        if(!publicIPv4(target)){
          const record=await send('state',token,{challenge:session.challenge})
          if(quit)return
          if(record.name!==session.name)throw Error('mismatch')
          if(record.status==='unsubmitted'){retry(true);return}
          if(record.status==='address'&&publicIPv4(record.ip))target=record.ip
          else set(record.status==='unknown'?'pending':'ip')
        }
        if(publicIPv4(target)){
          address(target);set('cert')
          const response=await fetch('https://'+target+'/.well-known/bos-setup',{mode:'cors',credentials:'omit',cache:'no-store',
            signal:AbortSignal.timeout(6000),redirect:'error',referrerPolicy:'no-referrer'})
          if(response.ok){
            const result=await response.json()
            if(result?.challenge===session.challenge&&result?.v===1){
              if(!quit)set('ready')
              return
            }
          }
        }
      }catch(e){
        if(!quit&&e.code==='key'){error('key');return}
      }
      if(!quit)timer=setTimeout(check,Math.min(12000,3000+(attempt++)*1000))
    }
    void check()
    return ()=>{quit=true;clearTimeout(timer)}
  },[session,token,watch])
  useEffect(()=>{
    if(halt||stage!=='ready'||!saved||!publicIPv4(ip)||!validSHA(session.code))return
    const timer=setTimeout(jump,1400)
    return ()=>clearTimeout(timer)
  },[halt,saved,stage,ip,session,lang])
  return <section className="panel stack progress">
    <h1>{t(canRetry?'choose':stage==='ready'?'ready':stage==='pending'?'paid':stage)}</h1>
    <strong dir="ltr">{session.name}{publicIPv4(ip)?' · '+ip:''}</strong>
    {canRetry&&<><p className="note">{t('notSent')}</p><Primary onClick={recheck} busy={busy}>{t('recheck')}</Primary></>}
    {!canRetry&&!halt&&<div className="status" role="status">{stage==='ready'?<CircleCheck/>:<LoaderCircle className="spin"/>}{t(stage==='ready'?'ready':stage==='pending'?'pending':'hold')}</div>}
    {!canRetry&&!saved&&<><CopyText t={t} label={t('remember')} value={session.password}/><button type="button" className="back" onClick={()=>mark(true)}><CircleCheck/>{t('saved')}</button></>}
    {!halt&&stage==='ready'&&saved&&<Primary onClick={jump}>{t('jump')}</Primary>}
    <Warning message={halt&&(halt==='expired'?t('expired'):err(halt))}/>
    {halt==='key'&&<button className="copy" type="button" onClick={exit}>{t('back')}</button>}
    {halt==='expired'&&<p>{t('recover')} <code>sudo bos-x-link</code></p>}
    <Jump href={provider}>{t('paidNote')}</Jump>
  </section>
}

function Installer(locale){
  const [packages,select]=useState(null)
  const choose=useRef(!pending()&&packagePage)
  useEffect(()=>{choose.current=false},[])
  const token=useRef('')
  const [mode,toggle]=useState(()=>pending()&&preferred!=='cpu'?'cloud':preferred)
  const [offer,options]=useState(null)
  const [gpu,setGpu]=useState(initialGpu)
  const [session,active]=useState(null)
  const [error,problem]=useState(null)
  const exit=()=>{token.current='';active(null);options(null);problem(null)}
  const flag=error=>{exit();problem(error)}
  const start=(key,s)=>{token.current=key;select(s.packages??null);active(s);options(null)}
  // A new cloud order always selects a CPU office and a separate GPU.
  // Never substitute a different processor if that route is unavailable.
  const offerFor=(key,data)=>{
    const guided=mode==='cloud'
    const choices=data.choices.filter(c=>guided?c.model==='vast':mode==='cpu'&&initialCpu?c.model===initialCpu:['4b','9b'].includes(c.model))
    if(!choices.length)return flag('capacity')
    token.current=key
    active(null)
    options({...data,choices,guided})
  }
  const costs=useCosts(locale.lang,mode==='cloud'&&!session&&!pending(),!!offer?.guided,gpu,setGpu)
  if(session)return <Monitor {...locale} packages={packages} exit={exit} quote={data=>offerFor(token.current,data)} token={token.current} session={session}/>
  if(offer)return <Quote {...locale} {...{packages,costs,catalogue:offer,token:token.current,exit,start,flag}}/>
  return <Intro {...locale} packages={packages} select={select} choose={choose.current} {...{costs,error,problem,mode,toggle}} onOptions={offerFor} onResume={start}/>
}
mount(Installer,{source:BOS_TEMPLATE})
