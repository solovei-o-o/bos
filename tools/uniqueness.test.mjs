// A review guard, not a semantic clone detector. Keep the two runtime
// adapters pointed at a single schema. Never report source text or SQL.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import {readFileSync,existsSync} from 'node:fs'
import {resolve} from 'node:path'
const root=resolve(import.meta.dirname,'..')
const ts=createRequire(new URL('../app/package.json',import.meta.url))('typescript')
const inputs=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:root,encoding:'utf8'})
 .split('\0').filter(f=>/\.(ts|tsx|js|jsx|mjs|sql)$/.test(f)&&!/(^|\/)(test|fixtures|node_modules|third_party|vendor|generated)\//.test(f)
  &&!/\.(test|e2e)\./.test(f)&&existsSync(resolve(root,f)))
function record(map,key,source){
 const group=map.get(key)??[]
 group.push(source)
 map.set(key,group)
}
const repeated=map=>Array.from(map.values()).filter(v=>v.length>1)

test('Each application table has one creation site across local, managed and edge code',()=>{
 const tables=new Map()
 for(const file of inputs){
  const source=readFileSync(resolve(root,file),'utf8')
  for(const m of source.matchAll(/\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?[`"[]?([a-z0-9_]+)/ig)){
   const name=m[1].toLowerCase()
   record(tables,name,name+' in '+file)
  }
 }
 for(const t of ['bos_documents','bos_instance','bos_fin_events','bos_fin_legs','bos_fin_feed'])
  assert.deepEqual(tables.get(t),[t+' in engine/runtime/'+(t.startsWith('bos_fin_')?'finance/schema.mjs':'schema.sql')])
 assert.deepEqual(repeated(tables),[])
})

test('No repeated nontrivial named function bodies in the application sources',()=>{
 const functions=new Map()
 const printer=ts.createPrinter({removeComments:true})
 for(const file of inputs){
  if(file.endsWith('.sql'))continue
  const source=ts.createSourceFile(file,readFileSync(resolve(root,file),'utf8'),ts.ScriptTarget.Latest,true)
  function visit(n){
   if(n.body&&(ts.isFunctionDeclaration(n)||ts.isMethodDeclaration(n)||ts.isFunctionExpression(n)||ts.isArrowFunction(n))){
    const name=n.name??n.parent.name
    if(name&&ts.isIdentifier(name)&&n.body.end-n.body.pos>64){
     const body=printer.printNode(ts.EmitHint.Unspecified,n.body,source)
     record(functions,body,file+':'+(source.getLineAndCharacterOfPosition(n.getStart(source)).line+1)+' '+name.text)
    }
   }
   ts.forEachChild(n,visit)
  }
  visit(source)
 }
 assert.ok(functions.size>0)
 assert.deepEqual(repeated(functions),[])
})

test('Malformed recovery, valid false values and permission lists keep their original semantics',async()=>{
 const {storedJson,storedStrings,storedRecord}=await import('../app/server/stored-json.ts')
 const fallback={missing:true}
 assert.equal(storedJson('invalid',fallback),fallback)
 for(const value of [false,0,null,''])assert.equal(storedJson(JSON.stringify(value),fallback),value)
 for(const value of [null,'[]','42','true','{','null','"x"'])assert.deepEqual(storedRecord(value),{})
 assert.deepEqual(storedRecord('{"seq":4}'),{seq:4})
 for(const value of [null,'{}','{"role":"owner"}','"admin"','not-json'])assert.deepEqual(storedStrings(value),[])
 assert.deepEqual(storedStrings('[1,{"role":"owner"},"a",false,"b",null,"a"]'),['a','b','a'])
})
