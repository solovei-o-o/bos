import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {makeCollection,collectionName} from './collection.mjs'
import {products,selectable,serviceIds,packagePresets,resolveSelection,selection,combine} from '../../app/lib/package-catalog.ts'
import {workflowCatalog} from '../../app/lib/product-flows.ts'
import {readFiles} from '../../app/components/team/store/files.ts'
const {unzipSync}=createRequire(new URL('../../app/package.json',import.meta.url))('fflate')
test('Offline app library matches the native installer and contains only data',async()=>{
  const bytes=makeCollection()
  assert.deepEqual(makeCollection(),bytes)
  assert.ok(collectionName.endsWith('-packages.zip'))
  const files=unzipSync(bytes)
  const list=Object.keys(files).filter(f=>f.endsWith('.bos.json'))
  const checksum=Buffer.from(files.SHA256SUMS).toString().trim().split('\n')
  assert.equal(checksum.length,Object.keys(files).length-1)
  for(const line of checksum){
    const [sha,file]=line.split('  ')
    assert.equal(createHash('sha256').update(files[file]).digest('hex'),sha)
  }
  assert.equal(list.length,products.length+selectable.length+serviceIds.length+workflowCatalog('uk').length+Object.keys(packagePresets()).length)
  let set=resolveSelection(selection())
  for(const path of list){
    const file=new File([files[path]],path.split('/').pop())
    const item=await readFiles([file])
    if(path.startsWith('Apps/')||path.startsWith('Connectors/'))set=combine(set,item)
    if(path.startsWith('Connectors/'))assert.equal(item.apps.length,0)
    else assert.deepEqual(item.connectors,[])
  }
  assert.deepEqual(set,{apps:selectable,connectors:serviceIds})
})
