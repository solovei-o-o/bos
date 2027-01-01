import test from 'node:test'
import assert from 'node:assert/strict'
import {catalogRoute,catalogHref} from '../ui/links.mjs'
import {languages,products,selectable,serviceIds,selection,resolveSelection} from '../../../app/lib/package-catalog.ts'
import {workflowCatalog} from '../../../app/lib/product-flows.ts'
test('Every app, module, connector and workflow has an inert installation link in each language',()=>{
  const keys=[...products,...selectable,...serviceIds]
  assert.equal(new Set(keys).size,keys.length)
  for(const lang of languages){
    const base='#apps/'+lang
    assert.deepEqual(catalogRoute(base),{lang})
    for(const id of keys){
      const item=products.includes(id)?selection([id]):selectable.includes(id)?selection([],[id]):selection([],[],[id])
      const definition=resolveSelection(item)
      assert.deepEqual(catalogRoute(base+'/add/'+id),{lang,proposed:definition})
      assert.deepEqual(catalogRoute(catalogHref(lang,definition)),{lang,proposed:definition})
    }
    for(const {id} of workflowCatalog(lang))assert.deepEqual(catalogRoute(base+'/flow/'+id),{lang,flow:id})
    const max={apps:selectable,connectors:serviceIds}
    for(const proposed of [{apps:[],connectors:[]},max]){
      const href=catalogHref(lang,{...proposed,token:'TEST_PRIVATE',session:'TEST_PRIVATE'})
      assert.ok(href.length<2048&&href.startsWith(base+'/set/'))
      const raw=Buffer.from(href.split('/').pop(),'base64url').toString('utf8')
      assert.equal(raw.includes('TEST_PRIVATE'),false)
      assert.deepEqual(catalogRoute(href),{lang,proposed})
    }
  }
})
test('Unsupported catalog routes cannot introduce a host, credentials or execute an install',()=>{
  assert.equal(catalogRoute('#activate'),null)
  assert.equal(catalogRoute('#apps/en/add/arbitrary/url'),null)
  const payload=Buffer.from(JSON.stringify({...selection(),address:'https://example.test/'})).toString('base64url')
  for(const bad of ['add/unknown','add/__proto__','add/constructor','flow/nonsense','set/','set/invalid','set/'+payload,'set/'+'x'.repeat(9000)]){
    assert.deepEqual(catalogRoute('#apps/uk/'+bad),{lang:'uk',invalid:true})
  }
})
