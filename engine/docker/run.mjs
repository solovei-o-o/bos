import {inspect} from '../verify.mjs'
try{
  if(!/^[a-f0-9]{64}$/.test(process.env.BOS_RELEASE_PIN||''))throw Error()
  inspect(process.env.BOS_RELEASE_PIN)
}catch{
  process.stderr.write('bOS release signature or file verification failed\n')
  process.exit(1)
}
await import('../runtime/cli.mjs')
