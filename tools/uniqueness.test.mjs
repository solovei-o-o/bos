// Compare schema declarations and function bodies without printing source or SQL.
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
  for(const m of source.matchAll(/\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?[`"[]?([a-z0-9_]+)[`"\]]?(?:\s*\.\s*[`"[]?([a-z0-9_]+))?/ig)){
   const name=m.slice(1).filter(Boolean).join('.').toLowerCase()
   record(tables,name,name+' in '+file)
  }
 }
 for(const t of ['bos_documents','bos_instance','bos_fin_events','bos_fin_legs','bos_fin_feed'])
  assert.deepEqual(tables.get(t),[t+' in engine/runtime/'+(t.startsWith('bos_fin_')?'finance/schema.mjs':'schema.sql')])
 for(const t of ['installation','offices','commands','changes','records','jobs'])
  assert.deepEqual(tables.get('bos.'+t),['bos.'+t+' in engine/runtime/cluster/postgres.sql'])
 assert.deepEqual(repeated(tables),[])
})

// Catch copy/paste even when a second name, parameters or locals differ.
// Preserve calls, public property keys, literal values, regular expressions
// and operators. Short adapters and expressions are reviewed separately.
function normalizedBody(fn,source){
 const locals=new Map()
 function bind(name){
  if(ts.isIdentifier(name)){
   if(!locals.has(name.text))locals.set(name.text,locals.size)
  }else if(ts.isBindingPattern(name)){
   for(const e of name.elements)if(e.name)bind(e.name)
  }
 }
 for(const parameter of fn.parameters)bind(parameter.name)
 function local(n){
  if(ts.isTypeNode(n))return
  if((ts.isParameter(n)||ts.isVariableDeclaration(n))&&n.name)bind(n.name)
  ts.forEachChild(n,local)
 }
 local(fn.body)
 let count=0
 function visit(n){
  if(ts.isTypeNode(n))return
  count++
  if(ts.isIdentifier(n)){
   const p=n.parent
   const key=(ts.isPropertyAccessExpression(p)||ts.isPropertyAssignment(p)||ts.isMethodDeclaration(p))&&p.name===n||
     ts.isShorthandPropertyAssignment(p)||ts.isBindingElement(p)&&(p.propertyName===n||!p.propertyName)
   return key||!locals.has(n.text)?['name',n.text]:['local',locals.get(n.text)]
  }
  if(ts.isLiteralExpression(n)||ts.isTemplateLiteralToken(n))return [n.kind,n.text]
  const children=[]
  ts.forEachChild(n,child=>{const part=visit(child);if(part)children.push(part)})
  if(!children.length)return [n.kind,n.getText(source)]
  const operator=ts.isPrefixUnaryExpression(n)||ts.isPostfixUnaryExpression(n)?n.operator:
    ts.isVariableDeclarationList(n)?n.flags&ts.NodeFlags.BlockScoped:undefined
  return [n.kind,operator,children]
 }
 const tree=visit(fn.body)
 return count>=22?JSON.stringify(tree):null
}

test('No repeated nontrivial named function bodies including renamed locals',()=>{
 const functions=new Map(),renamed=new Map()
 const printer=ts.createPrinter({removeComments:true})
 for(const file of inputs){
  if(file.endsWith('.sql'))continue
  const source=ts.createSourceFile(file,readFileSync(resolve(root,file),'utf8'),ts.ScriptTarget.Latest,true)
  function visit(n){
   if(n.body&&(ts.isFunctionDeclaration(n)||ts.isMethodDeclaration(n)||ts.isFunctionExpression(n)||ts.isArrowFunction(n))){
    const name=n.name??n.parent.name
    if(name&&ts.isIdentifier(name)&&n.body.end-n.body.pos>=48){
     const body=printer.printNode(ts.EmitHint.Unspecified,n.body,source)
     const location=file+':'+(source.getLineAndCharacterOfPosition(n.getStart(source)).line+1)+' '+name.text
     if(n.body.end-n.body.pos>64)record(functions,body,location)
     const normalized=normalizedBody(n,source)
     if(normalized)record(renamed,normalized,location)
    }
   }
   ts.forEachChild(n,visit)
  }
  visit(source)
 }
 assert.ok(functions.size>0)
 assert.deepEqual(repeated(functions),[])
 assert.deepEqual(repeated(renamed),[])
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

test('Rename detection keeps different calls, output keys, operators and validation rules separate',()=>{
 const key=(param,local,callee='accept',op='!',pattern='/^a/',field='ready')=>{
  const snippet=`function sample(${param}){
    const ${local}=${callee}(${param}.message.trim())
    if(${op}${pattern}.test(${local}))throw Error('missing')
    return {${field}:${local}}
  }`
  const source=ts.createSourceFile('example.ts',snippet,ts.ScriptTarget.Latest,true)
  return normalizedBody(source.statements[0],source)
 }
 const sample=key('first','text')
 assert.ok(sample)
 assert.equal(sample,key('other','value'))
 assert.notEqual(sample,key('other','value','deny'))
 assert.notEqual(sample,key('other','value','accept','~'))
 assert.notEqual(sample,key('other','value','accept','!','/^b/'))
 assert.notEqual(sample,key('other','value','accept','!','/^a/','done'))
})
