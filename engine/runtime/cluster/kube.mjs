// Portable Kubernetes resources. No operator, CRD or cluster-wide RBAC.
// A namespace = one independent installation. All stateful volumes Retain on
// StatefulSet deletion. Removal of a namespace is never part of an upgrade.
import {readFileSync} from 'node:fs'
import {allowed,endpoints,internal} from './models.mjs'
import {createHash} from 'node:crypto'
export const images={
  pg:'docker.io/library/postgres:17-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325',
  redis:'docker.io/library/redis:8-alpine@sha256:7c001f908c1ff6b7cb87fabf75dce17abea4de0f4a4a1e26d94a43a7c2a4ddb2'
}
export function ensure(ok,explanation){
  if(!ok)throw Object.assign(Error(explanation),{operator:true})
}
const encode=v=>Buffer.from(v).toString('base64')
const sha=v=>createHash('sha256').update(v).digest('hex')
const component=role=>({'app.kubernetes.io/name':'bos','app.kubernetes.io/component':role})
const files=keys=>Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,encode(v)]))
const mnt=(name,mountPath,readOnly=true)=>({name,mountPath,readOnly})
const secret=(name,secretName,optional=false)=>({name,secret:{secretName,defaultMode:0o440,optional}})
const tmp=(name,sizeLimit='48Mi')=>({name,emptyDir:{medium:'Memory',sizeLimit}})
const resources=(cpu,memory,limitCpu,limitMemory)=>({requests:{cpu,memory},limits:{cpu:limitCpu,memory:limitMemory}})
const env=obj=>Object.entries(obj).map(([name,value])=>({name,value}))
const detector=(command,periodSeconds=12,failureThreshold=3)=>({
  exec:{command},periodSeconds,timeoutSeconds:7,failureThreshold,successThreshold:1
})
function harden(uid,gid=uid){
  return {
    runAsUser:uid,runAsGroup:gid,fsGroup:gid,fsGroupChangePolicy:'OnRootMismatch',
    runAsNonRoot:true,seccompProfile:{type:'RuntimeDefault'}
  }
}
function common(image,name){
  return {image,name,imagePullPolicy:'IfNotPresent',
    securityContext:{readOnlyRootFilesystem:true,privileged:false,allowPrivilegeEscalation:false,capabilities:{drop:['ALL']}}}
}
export const validate=o=>{
  ensure(o&&o.version===1&&/^bos-[a-z][a-z0-9-]{0,40}[a-z0-9]$/.test(o.namespace),'Choose a dedicated namespace such as bos-acme')
  ensure(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(o.tenant),'Invalid company ID')
  ensure(/^https:\/\/(?:[a-z0-9][a-z0-9-]{0,60}\.)+[a-z]{2,61}$/.test(o.origin),'Use the exact HTTPS origin of the company')
  ensure(/^[a-f0-9]{64}$/.test(o.pin),'Missing release fingerprint')
  ensure(/^[a-z0-9.-]+(?::\d{1,5})?(?:\/[a-z\d][a-z\d._-]*)+@sha256:[a-f0-9]{64}$/.test(o.image),'Pin the bOS image by registry digest')
  ensure(o.certId===undefined||typeof o.certId==='string'&&/^[a-f0-9]{16}$/.test(o.certId),'Invalid certificate edition')
  ensure(Number.isInteger(o.workers)&&o.workers>=1&&o.workers<=32,'Set workers between 1 and 32')
  ensure(allowed(o.providers===undefined?[]:o.providers),'Specify unique supported model providers')
  for(const s of [o.storageClass,o.pullSecret])ensure(!s||typeof s==='string'&&/^[a-z0-9][a-z0-9.-]{0,62}$/.test(s),'Invalid resource name')
  if(o.pullSecret)ensure(!/^bos-(?:api|runner|office|pg|redis|first-use|recovery)(?:-|$)/.test(o.pullSecret),
    'Choose a distinct name for your registry secret')
  return o
}
export function namespace(o){
  validate(o)
  return {apiVersion:'v1',kind:'Namespace',metadata:{name:o.namespace,
    annotations:{'bos.workspace/tenant':o.tenant},
    labels:{'app.kubernetes.io/name':'bos','pod-security.kubernetes.io/enforce':'restricted'}}}
}
// Changing a generated secret name changes the Pod template. Existing Pods
// never receive a partially updated key or a CA from a different edition.
export const tlsNames=['bos-api','bos-runner','bos-office','bos-pg','bos-redis']
export const keyName=(o,name)=>o.certId&&tlsNames.includes(name)?name+'-'+o.certId:name
export function credentials(o,keys,bootstrap,withBackup=false){
  validate(o)
  const shared={tenant:o.tenant,'ca.crt':keys.ca,jobs:keys.jobs}
  const create=(name,data)=>({apiVersion:'v1',kind:'Secret',metadata:{
    namespace:o.namespace,name:keyName(o,name),labels:component('installation')},type:'Opaque',immutable:true,data:files(data)})
  const tag='~bos:'+o.tenant+':'
  const access=[
    'user default off resetpass -@all',
    'user office on #'+sha(keys.redisApi)+' '+tag+'queue '+tag+'events -@all +ping +rpush +xadd +client|setinfo',
    'user runner on #'+sha(keys.redisRunner)+' '+tag+'queue -@all +ping +blpop +client|setinfo'
  ].join('\n')+'\n'
  const items=[
    create('bos-api',{...shared,postgres:keys.pgApi,redis:keys.redisApi,storage:keys.storage}),
    create('bos-runner',{...shared,postgres:keys.pgRunner,redis:keys.redisRunner}),
    create('bos-office',{master:Buffer.from(keys.master,'hex'),'site.crt':keys.cert,'site.key':keys.key}),
    ...(withBackup?[create('bos-recovery',{master:Buffer.from(keys.master,'hex'),archive:Buffer.from(keys.archive,'hex')})]:[]),
    create('bos-pg',{administrator:keys.admin,api:keys.pgApi,runner:keys.pgRunner,tenant:o.tenant,
      'server.crt':keys.pgCert,'server.key':keys.pgKey}),
    create('bos-redis',{'acl':access,'ca.crt':keys.ca,'server.crt':keys.redisCert,'server.key':keys.redisKey})]
  if(bootstrap)items.push(create('bos-first-use',{input:JSON.stringify(bootstrap)}))
  return items
}
export function plan(o){
  validate(o)
  const items=[]
  const add=(kind,name,role,body,apiVersion='v1')=>{
    items.push({apiVersion,kind,metadata:{name,namespace:o.namespace,labels:component(role)},...body})
  }
  const database=readFileSync(new URL('./postgres.sql',import.meta.url),'utf8')
  const bootstrap=readFileSync(new URL('./bootstrap.sh',import.meta.url),'utf8')
  const hba=['local all all trust','hostssl bos bos_api,bos_runner all scram-sha-256',''].join('\n')
  // Only postgres can reach its in-pod socket; external cleartext connections
  // are not matched by any rule. Initialization runs once on a fresh PVC.
  add('ConfigMap','bos-postgres-init','pg',{data:{'01-roles.sh':bootstrap,'02-schema.sql.in':database,'pg_hba.conf':hba}})
  const services=(role,port,stateful=false)=>{
    for(const headless of stateful?[false,true]:[false]){
      add('Service','bos-'+role+(headless?'-peers':''),role,{spec:{
        ...(headless?{clusterIP:'None'}:{}),type:'ClusterIP',selector:component(role),ports:[{name:'tls',port,targetPort:port}]}})
    }
  }
  const deploy=(role,spec,disk,replicas=1)=>{
    const selector={matchLabels:component(role)},name='bos-'+role
    const template={metadata:{labels:component(role)},spec:{
      automountServiceAccountToken:false,enableServiceLinks:false,terminationGracePeriodSeconds:60,
      ...(o.pullSecret&&!['pg','redis'].includes(role)?{imagePullSecrets:[{name:o.pullSecret}]}:{}),
      ...spec
    }}
    add(disk?'StatefulSet':'Deployment',name,role,{spec:{
      replicas,selector,template,...(disk?{
        serviceName:name+'-peers',
        persistentVolumeClaimRetentionPolicy:{whenDeleted:'Retain',whenScaled:'Retain'},
        volumeClaimTemplates:[{metadata:{name:'data'},spec:{accessModes:['ReadWriteOnce'],
          ...(o.storageClass?{storageClassName:o.storageClass}:{}),resources:{requests:{storage:disk}}}}]
      }:{strategy:role==='redis'?{type:'Recreate'}:{type:'RollingUpdate',rollingUpdate:{maxUnavailable:0,maxSurge:1}}})
    }},'apps/v1')
  }
  const port=containerPort=>[{containerPort,name:'tls'}]
  const pgMount='/docker-entrypoint-initdb.d'
  const pgProbe=detector(['pg_isready','-h','/var/run/postgresql','-U','postgres','-d','bos'])
  services('pg',5432,true)
  deploy('pg',{
    securityContext:harden(70),volumes:[tmp('tmp'),tmp('socket','12Mi'),secret('keys',keyName(o,'bos-pg')),
      {name:'init',configMap:{name:'bos-postgres-init',defaultMode:0o444}}],
    containers:[{...common(images.pg,'postgres'),ports:port(5432),
      env:env({POSTGRES_DB:'bos',POSTGRES_PASSWORD_FILE:'/keys/administrator',
        PGDATA:'/data/postgres',POSTGRES_INITDB_ARGS:'--data-checksums --auth-host=scram-sha-256'}),
      args:['postgres','-c','ssl=on','-c','ssl_min_protocol_version=TLSv1.3','-c','ssl_cert_file=/keys/server.crt',
        '-c','ssl_key_file=/keys/server.key','-c','hba_file='+pgMount+'/pg_hba.conf',
        '-c','password_encryption=scram-sha-256','-c','max_connections=108','-c','log_min_error_statement=panic'],
      volumeMounts:[mnt('keys','/keys'),mnt('init',pgMount),mnt('tmp','/tmp',false),mnt('socket','/var/run/postgresql',false),mnt('data','/data',false)],
      resources:resources('90m','192Mi','2','768Mi'),
      startupProbe:{...pgProbe,periodSeconds:4,failureThreshold:90},
      readinessProbe:detector(['psql','-U','postgres','-d','bos','-c','SELECT 1 FROM bos.installation']),
      livenessProbe:{...pgProbe,periodSeconds:30,failureThreshold:6}
    }]
  },'16Gi')
  const redisCheck=['sh','-ec','redis-cli --tls --sni bos-redis --cacert /keys/ca.crt -h 127.0.0.1 ping | grep -q NOAUTH']
  services('redis',6379)
  deploy('redis',{securityContext:harden(999,1000),volumes:[tmp('tmp'),tmp('cache'),secret('keys',keyName(o,'bos-redis'))],
    containers:[{...common(images.redis,'redis'),ports:port(6379),
      args:['redis-server','--port','0','--tls-port','6379','--tls-auth-clients','no','--tls-protocols','TLSv1.3',
        '--tls-cert-file','/keys/server.crt','--tls-key-file','/keys/server.key','--tls-ca-cert-file','/keys/ca.crt',
        '--aclfile','/keys/acl','--save','','--appendonly','no','--maxmemory','48mb','--maxmemory-policy','allkeys-lru'],
      resources:resources('20m','40Mi','1','160Mi'),volumeMounts:[mnt('tmp','/tmp',false),mnt('cache','/data',false),mnt('keys','/keys')],
      readinessProbe:detector(redisCheck,9),livenessProbe:detector(redisCheck,30,4)
    }]})
  const base={BOS_RELEASE_PIN:o.pin,BOS_CLUSTER_DIR:'/run/bos/session'}
  const targets=endpoints(o.providers??[])
  const modelEnv={BOS_CLUSTER_MODELS:targets.map(r=>r.kind).join(',')}
  const officeEnv=env({...base,...modelEnv,BOS_ORIGIN:o.origin,BOS_DATA_DIR:'/srv/bos/company',BOS_BIND:'0.0.0.0',BOS_PORT:'8443'})
  const companyMounts=[mnt('data','/srv/bos',false),mnt('keys','/run/bos/web'),mnt('tmp','/tmp',false)]
  const health=['node','docker/health.mjs']
  services('office',8443,true)
  deploy('office',{securityContext:harden(1000),volumes:[tmp('tmp','128Mi'),secret('keys',keyName(o,'bos-office')),
      secret('session',keyName(o,'bos-api')),secret('first','bos-first-use',true)],
    initContainers:[{...common(o.image,'initialize'),args:['cluster-init'],env:officeEnv,
      resources:resources('80m','160Mi','2','1Gi'),volumeMounts:[...companyMounts,mnt('first','/run/bos/first')]}],
    containers:[{...common(o.image,'office'),ports:port(8443),args:['cluster-office'],
      env:[...officeEnv,...env({BOS_TLS_CERT_FILE:'/run/bos/web/site.crt'})],
      resources:resources('125m','272Mi','3','2Gi'),
      volumeMounts:[...companyMounts,mnt('session',base.BOS_CLUSTER_DIR)],
      startupProbe:detector(health,4,50),readinessProbe:detector(health),
      livenessProbe:detector(health,40,5)
    }]
  },'16Gi')
  const ready=['node','-e',"require('node:fs').accessSync('/tmp/bos-runner-ready')"]
  deploy('worker',{securityContext:harden(1000),volumes:[tmp('tmp'),secret('runner',keyName(o,'bos-runner'))],
    containers:[{...common(o.image,'worker'),args:['cluster-worker'],env:env(base),
      resources:resources('30m','76Mi','1','384Mi'),volumeMounts:[mnt('tmp','/tmp',false),mnt('runner',base.BOS_CLUSTER_DIR)],
      startupProbe:detector(ready,3,80),readinessProbe:detector(ready)
    }]},null,o.workers)
  if(targets.length){
    const ports=targets.map(({kind,port})=>({name:kind,port,targetPort:port}))
    add('Service','bos-models','models',{spec:{type:'ClusterIP',selector:component('models'),ports}})
    const online=['node','-e',"require('node:fs').accessSync('/tmp/bos-models-ready')"]
    deploy('models',{securityContext:harden(1000),volumes:[tmp('tmp','4Mi')],
      containers:[{...common(o.image,'models'),args:['cluster-models'],
        env:env({BOS_RELEASE_PIN:o.pin,...modelEnv}),resources:resources('20m','84Mi','1','280Mi'),
        ports:ports.map(p=>({name:p.name,containerPort:p.port})),volumeMounts:[mnt('tmp','/tmp',false)],
        startupProbe:detector(online,3,40),readinessProbe:detector(online)
      }]})
  }
  const policy=(name,matchLabels,spec)=>add('NetworkPolicy',name,'firewall',{spec:{podSelector:{matchLabels},...spec}},'networking.k8s.io/v1')
  const workers=['office','worker'].map(r=>({podSelector:{matchLabels:component(r)}}))
  policy('bos-default-deny',{}, {policyTypes:['Ingress','Egress']})
  for(const [role,p] of [['pg',5432],['redis',6379]]){
    const ports=[{protocol:'TCP',port:p}]
    policy('bos-'+role,component(role),{policyTypes:['Ingress'],ingress:[{from:workers,ports}]})
  }
  // The installed workspace is private. A gateway must explicitly receive
  // this namespace-local label and pass TLS through to the verified hostname.
  policy('bos-web',component('office'),{policyTypes:['Ingress'],ingress:[{
    from:[{podSelector:{matchLabels:component('gateway')}}],ports:[{protocol:'TCP',port:8443}]}]})
  const dns={to:[{namespaceSelector:{matchLabels:{'kubernetes.io/metadata.name':'kube-system'}},podSelector:{matchLabels:{'k8s-app':'kube-dns'}}}],
    ports:[{protocol:'TCP',port:53},{protocol:'UDP',port:53}]}
  const modelPorts=targets.map(t=>({protocol:'TCP',port:t.port}))
  if(targets.length)policy('bos-models',component('models'),{
    policyTypes:['Ingress','Egress'],ingress:[{from:[workers[0]],ports:modelPorts}],
    egress:[dns,{to:[{ipBlock:{cidr:'0.0.0.0/0',except:internal}}],ports:[{protocol:'TCP',port:443}]}]})
  for(const role of ['office','worker']){
    policy('bos-client-'+role,component(role),{policyTypes:['Egress'],egress:[
      dns,
      ...(targets.length&&role==='office'?[{to:[{podSelector:{matchLabels:component('models')}}],ports:modelPorts}]:[]),
      ...['pg','redis'].map((key,i)=>({to:[{podSelector:{matchLabels:component(key)}}],
        ports:[{protocol:'TCP',port:i===0?5432:6379}]}))
    ]})
  }
  return items.sort((a,b)=>Number(b.kind==='NetworkPolicy')-Number(a.kind==='NetworkPolicy'))
}

export function maintenance(o){
  validate(o)
  const {namespace,image,pin}=o
  return {apiVersion:'v1',kind:'Pod',metadata:{name:'bos-maintenance',namespace,labels:component('maintenance')},
    spec:{...o.pullSecret?{imagePullSecrets:[{name:o.pullSecret}]}:{},
      automountServiceAccountToken:false,enableServiceLinks:false,securityContext:harden(1000),
      activeDeadlineSeconds:3600,terminationGracePeriodSeconds:5,restartPolicy:'Never',
      containers:[{...common(image,'snapshot'),command:['node','-e','setInterval(()=>{},60000)'],
        env:env({BOS_RELEASE_PIN:pin}),resources:resources('40m','160Mi','2','1250Mi'),
        volumeMounts:[mnt('data','/srv/bos',false),mnt('keys','/run/backup'),mnt('tmp','/tmp',false)]}],
      volumes:[tmp('tmp'),secret('keys','bos-recovery'),{name:'data',persistentVolumeClaim:{claimName:'data-bos-office-0'}}]
  }}
}
