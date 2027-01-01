import {enabled,relay} from './models.mjs'
import {once} from 'node:events'
import {writeFileSync} from 'node:fs'

const routes=enabled(process.env)
if(!routes.length)throw Error('At least one provider must be allowed')
const listeners=routes.map(route=>relay(route).listen(route.port,'0.0.0.0'))
await Promise.all(listeners.map(item=>once(item,'listening')))
writeFileSync('/tmp/bos-models-ready','ok')
process.once('SIGTERM',()=>{
  for(const listener of listeners)listener.close()
  setTimeout(()=>process.exit(0),45000).unref()
})
