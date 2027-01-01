import {network,pause} from './network.mjs'
const net=network()
try{
  const {rows:[result]}=await net.transaction(c=>c.query(`SELECT EXISTS(SELECT 1 FROM bos.offices WHERE head>0) AS postgres,
    EXISTS(SELECT 1 FROM pg_stat_activity WHERE usename='bos_runner' AND datname='bos') AS worker`))
  for(let n=0;n<40&&!net.redis.isReady;n++)await pause(100)
  console.log(JSON.stringify({...result,redis:await net.signal('PING')==='PONG'}))
}finally{await net.close()}
