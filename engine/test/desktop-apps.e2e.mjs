import test from 'node:test'
import {desktop} from './desktop-fixture.mjs'
import {checkCatalog,checkObjects} from './desktop-checks.mjs'

const roles=['owner','buyer','finance','assistant']
for(const role of roles)if(!process.env.BOS_ROLE||process.env.BOS_ROLE===role){
 test('Web applications and dashboards · '+role,{timeout:process.env.BOS_ALL_LENSES?620000:270000},async t=>{
  const {p,issues,a}=await desktop(t,role,'apps',{width:parseInt(process.env.BOS_WIDTH||'1376'),height:904})
  await checkCatalog({p,issues,role,origin:a.origin})
 })
}

for(const role of roles)if((!process.env.BOS_ROLE||process.env.BOS_ROLE===role)&&(role==='owner'||process.env.BOS_ALL_LENSES)){
  test('Every app has a reachable 3D object and a separate caption · '+role,{timeout:160000},async t=>{
    const {p,base,issues}=await desktop(t,role,'apps')
    await checkObjects(t,{p,base,issues,role})
  })
}
