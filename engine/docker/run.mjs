import {inspect} from '../verify.mjs'
try{
  if(!/^[a-f0-9]{64}$/.test(process.env.BOS_RELEASE_PIN||''))throw Error()
  inspect(process.env.BOS_RELEASE_PIN)
}catch{
  process.stderr.write('bOS release signature or file verification failed\n')
  process.exit(1)
}
if(['cluster-snapshot','cluster-restore'].includes(process.argv[2]))await import('../runtime/cluster/volume.mjs')
else if(process.argv[2]==='cluster-models')await import('../runtime/cluster/ai-relay.mjs')
else if(process.argv[2]==='cluster-worker')await import('../runtime/cluster/worker.mjs')
else if(['cluster-init','cluster-office'].includes(process.argv[2]))await import('../runtime/cluster/start.mjs')
else await import('../runtime/cli.mjs')
