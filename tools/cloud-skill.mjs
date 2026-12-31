// Generate outside the repository. Never bundle a site's invitation or a credential.
import {mkdirSync,writeFileSync,realpathSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {cloudSkill} from '../engine/managed/cloud-skill.mjs'
export {cloudSkill}

if(import.meta.main){
  const [brand,origin,out]=process.argv.slice(2)
  const skill=cloudSkill(brand,origin)
  const destination=join(realpathSync(out),'bos-workspace'),root=resolve(import.meta.dirname,'..')
  if(destination.startsWith(root+'/'))throw Error('Choose a directory outside the source tree')
  mkdirSync(destination,{mode:0o700})
  writeFileSync(join(destination,'SKILL.md'),skill,{mode:0o600,flag:'wx'})
  console.log('Created bos-workspace/SKILL.md')
}
