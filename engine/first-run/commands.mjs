// Self-contained. Changes here apply to the offline page in both signed kits.
// Only validated choices can become a shell word. No executable config files.
export function makePlan(data,pin,modelAddress){
  const first=data.action==='new',team=data.scope==='lan'
  if(!['local','lan'].includes(data.scope)||!['new','start','check-web','doctor'].includes(data.action)||
    !['node','portable'].includes(data.runner)||!/^[a-f0-9]{64}$/.test(pin))throw Error('Unknown install option')
  const fallback=team?'.bos-company':'.bos-local'
  const choice=first||!data.home?fallback:data.home
  if(!['.bos-company','.bos-local','.bos-office','custom'].includes(choice))throw Error('Unknown office directory')
  const invalid=[]
  const name=String(data.host||'').trim().toLowerCase()
  if(team&&(name.length>253||name.endsWith('.localhost')||name.endsWith('.invalid')||
    /(?:^|\.)example\.(?:org|net|com)$/.test(name)||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name)))invalid.push('host')
  const direct=team&&data.link==='direct'
  const ip=String(data.ip||'').trim()
  if(direct){
    const digits=ip.split('.')
    const [a,b]=digits.map(Number)
    if(digits.length!==4||!digits.every(p=>/^(?:0|[1-9]\d{0,2})$/.test(p)&&Number(p)<256)||
      !(a===10||a===172&&b>=16&&b<=31||a===192&&b===168))invalid.push('ip')
  }
  const port=team?direct?'443':'8443':'8864'
  const model=data.withModel&&(first||data.action==='start')
  if(model){
    const valid=modelAddress(data.model,data.port,port)
    if(!valid.allowedModel)invalid.push('model')
    if(!valid.allowedPort)invalid.push('port')
  }
  const display=choice==='custom'?'$BOS_HOME':'~/'+choice
  if(invalid.length)return {invalid,display}
  const origin=team?'https://'+name:'https://localhost:8864'
  const exe=data.runner==='portable'?'bash ./bos':'node launch.mjs'
  const lines=[
    '(',
    'set -eu',
    'umask 077',
    'unset NODE_OPTIONS NODE_PATH NODE_TLS_REJECT_UNAUTHORIZED',
    'test -n "${HOME:-}" || exit 1',
    'if test -n "${BOS_MASTER_FILE:-}${BOS_DATA_DIR:-}"; then echo "Custom data or key paths detected. See local-company.md"; exit 1; fi',
  ]
  if(choice==='custom'){
    lines.push('case "${BOS_HOME:-}" in /*) export BOS_HOME ;; *) echo "Export an absolute BOS_HOME"; exit 1 ;; esac')
  }else{
    const path='$HOME/'+choice
    lines.push('if test "${BOS_HOME:-'+path+'}" != "'+path+'"; then echo "Different BOS_HOME. Use a clean terminal"; exit 1; fi',
      'export BOS_HOME="'+path+'"')
  }
  if(first)lines.push('if test -e "$BOS_HOME" || test -L "$BOS_HOME"; then echo "Office directory already exists. Check before starting"; exit 1; fi')
  else lines.push('if ! test -d "$BOS_HOME/office"; then echo "Office not found. Check BOS_HOME"; exit 1; fi')
  lines.push('release='+pin,
    'if test "${BOS_RELEASE_PIN:-$release}" != "$release"; then echo "Check release fingerprint"; exit 1; fi',
    'export BOS_RELEASE_PIN="$release"',
    data.runner==='portable'?'bash ./bos verify':'node verify.mjs --pin "$BOS_RELEASE_PIN"',
    'export BOS_ORIGIN='+origin,
    'export BOS_BIND='+(direct?ip:'127.0.0.1')+' BOS_PORT='+port)
  if(team){
    lines.push('export BOS_TLS_CERT_FILE="$HOME/.bos-tls/fullchain.pem"',
      'export BOS_TLS_KEY_FILE="$HOME/.bos-tls/privkey.pem"',
      'test -r "$BOS_TLS_CERT_FILE" && test -r "$BOS_TLS_KEY_FILE" || { echo "Check TLS files"; exit 1; }')
    if(data.privateCA)lines.push('export NODE_EXTRA_CA_CERTS="$HOME/.bos-tls/ca.pem"','test -r "$NODE_EXTRA_CA_CERTS" || { echo "Check private CA"; exit 1; }')
  }else lines.push('unset BOS_TLS_CERT_FILE BOS_TLS_KEY_FILE')
  if(model)lines.push('export BOS_LOCAL_MODEL='+data.model+' BOS_LOCAL_PORT='+data.port)
  else lines.push('unset BOS_LOCAL_MODEL BOS_LOCAL_PORT BOS_LOCAL_KEY_FILE')
  if(first){
    const files=data.packages??[]
    // Paths from the offline picker must be plain, fixed words in the signed kit.
    if(!Array.isArray(files)||files.length>128||!files.every(path=>typeof path==='string'&&
      /^(?:Modules|Apps|Connectors|Presets|Workflows)\/bOS-[a-zA-Z0-9-]{1,80}\.bos\.json$/.test(path)&&!/[\r\n]/.test(path)))
      throw Error('Invalid package')
    const prefix=(data.runner==='portable'?'workspace/':'')+'instructions/Packages/'
    const args=files.length?' --packages '+files.map(p=>prefix+p).join(' '):''
    lines.push(exe+' setup'+args,exe+' doctor')
  }
  lines.push(exe+' '+(first?'start':data.action),')')
  return {invalid,origin,display,command:lines.join('\n')}
}
