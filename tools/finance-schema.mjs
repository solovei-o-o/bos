// Only instantiate the release DDL in an empty database. No .env or runtime
// installation directory is opened. The target cannot overwrite an existing file.
import {readFileSync,writeFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {productSchema} from '../engine/dist/runtime/suite.mjs'
import {dictionary} from '../engine/dist/runtime/finance/structure.mjs'
import {schemaPage} from '../engine/dist/runtime/finance/structure-view.mjs'
const [, ,path,lang='uk']=process.argv
if(!path?.endsWith('.html'))throw Error('Use node tools/finance-schema.mjs path.html [uk|en|ru|he] after building the engine')
const db=new DatabaseSync(':memory:')
try{
 db.exec(readFileSync(new URL('../engine/dist/runtime/schema.sql',import.meta.url),'utf8'))
 productSchema(db)
 const groups=dictionary(db)
 writeFileSync(path,schemaPage(groups,lang,true),{mode:0o600,flag:'wx'})
 const tables=groups.flatMap(s=>s.tables)
 console.log(tables.length,'tables',tables.flatMap(t=>t.columns).length,'columns')
}finally{db.close()}
