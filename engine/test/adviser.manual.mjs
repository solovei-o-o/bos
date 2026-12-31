// Explicit integration smoke. Uses one ephemeral, text-only Codex request with
// a synthetic prompt, lists no history and never writes an account identifier.
import {resolve,join} from 'node:path'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {homedir,tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
const base=resolve(process.argv[2]??'node_modules/mac-test/Workspace bOS.app','Contents')
function ask(input){
  const p=spawnSync(join(base,'Helpers/node'),[join(base,'Resources/paired.mjs'),'--paired'],{
    input:JSON.stringify(input)+'\n',timeout:120000,encoding:'utf8',cwd:tmpdir(),
    env:{HOME:homedir(),LANG:'en_US.UTF-8',USER:process.env.USER,PATH:'/usr/bin:/bin:/usr/sbin:/sbin',TMPDIR:tmpdir()}
  })
  assert.ok(p.stdout?.trim()&&p.stderr.length<500)
  return JSON.parse(p.stdout)
}
const status=ask({kind:'status'})
assert.ok(status.connected&&/^[a-f\d]{64}$/.test(status.fingerprint))
console.log('Authenticated device')
assert.equal(ask({kind:'list'}).error,'invalid')
const job={kind:'codex',id:randomUUID(),prompt:'Return just the string BOS_VERIFIED. Synthetic installation test.',context:''}
assert.equal(ask({...job,fingerprint:'0'.repeat(64)}).error,'account')
console.log('Rejected conversation list and mismatched device ID')
const reply=ask({...job,fingerprint:status.fingerprint})
assert.equal(reply.error,undefined)
assert.ok(reply.answer?.trim()==='BOS_VERIFIED')
assert.ok(reply.input>0&&reply.output>0)
console.log('PASS: isolated reply from',reply.model,reply.input,'input,',reply.output,'output,',reply.cached,'cached')
