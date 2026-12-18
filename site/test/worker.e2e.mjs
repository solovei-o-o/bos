// Use the actual isolated workerd asset binding, never a remote preview.
import {unstable_dev} from 'wrangler'
import assert from 'node:assert/strict'
import test from 'node:test'
import {download} from '../src/worker.mjs'
test('Local workerd serves the site and refuses an unpublished artifact', {timeout:45000},async t=>{
  const local=await unstable_dev('src/index.mjs',{config:'wrangler.jsonc',ip:'127.0.0.1',port:0,local:true,
    logLevel:'error',experimental:{disableExperimentalWarning:true,remoteBindings:false}})
  t.after(()=>local.stop())
  const index=await local.fetch('/')
  assert.equal(index.status,200)
  assert.ok((await index.text()).includes('Workspace bOS'))
  assert.equal((await local.fetch('/images/suite.png')).headers.get('content-type'),'image/png')
  assert.equal((await (await local.fetch('/api/release')).json()).mac,null)
  assert.equal((await local.fetch(download)).status,404)
  assert.equal((await local.fetch('/.git/config')).status,404)
  assert.equal((await local.fetch('/api/bos/core')).status,404)
})
