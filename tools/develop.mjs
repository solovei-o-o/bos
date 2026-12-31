import {execFileSync} from 'node:child_process'
import {existsSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {prepare,check,install,root} from './locked-deps.mjs'

const [command,input,...extra]=process.argv.slice(2)
process.umask(0o077)
const modes=['chromium','webkit','both']
function run(program,args,env={}) {
  execFileSync(program,args,{cwd:root,stdio:'inherit',env:{...process.env,...env,npm_config_offline:'true',npm_config_update_notifier:'false'}})
}
function test(browser) {
  run('npm',['--prefix','app','run','typecheck'])
  run(process.execPath,['tools/check-x.mjs'])
  run(process.execPath,['engine/build.mjs'])
  const tests=['first-run','local-desk','transport','work','launcher','discovery','stage-events','thread-drafts','product-flows','product-readiness','market-services','market-install'].map(id=>'engine/test/'+id+'.test.mjs')
  // The duplication check needs a versioned tree to select source files.
  if(existsSync(resolve(root,'.git')))tests.push('tools/uniqueness.test.mjs')
  const integration='engine/test/enterprise'
  tests.push(...readdirSync(resolve(root,integration)).filter(f=>f.endsWith('.test.mjs')).sort().map(f=>integration+'/'+f))
  run(process.execPath,['--test','--test-concurrency=2',...tests,'tools/locked-deps.test.mjs','engine/test/cli.e2e.mjs','engine/test/market-cli.e2e.mjs','site/cloud/collection.test.mjs','site/install/test/links.test.mjs'])
  const targets=browser==='both'?modes.slice(0,2):browser?[browser]:[]
  const paths=['first-run','path','stage','search','mcp','agent','map','flows','apps','access','agents','core-stage','erp'].map(id=>'engine/test/desktop-'+id+'.e2e.mjs')
  paths.push('engine/test/market.e2e.mjs','engine/test/market-isolated.e2e.mjs','site/install/test/packages.e2e.mjs')
  for (const name of targets) run(process.execPath,['--test','--test-concurrency=1',...paths],{BOS_ALL_LENSES:'1',BOS_BROWSER:name})
  return {built:true,browsers:targets}
}

try {
  const operation=new Map([['prepare',prepare],['check',check],['install',install]])
  let value
  if (operation.has(command)&&input&&!extra.length) value=await operation.get(command)(resolve(input))
  else if (command==='test'&&!extra.length&&(!input||modes.includes(input))) value=test(input)
  else {
    console.error('node tools/develop.mjs prepare|check|install <dependency-directory>\nnode tools/develop.mjs test [chromium|webkit|both]')
    process.exit(command==='--help'?0:2)
  }
  console.log(JSON.stringify({ok:true,command,...value}))
} catch (error) {
  console.error(JSON.stringify({ok:false,command,problem:error.message.split('\n')[0]}))
  process.exitCode=1
}
