import SQLite from 'better-sqlite3-multiple-ciphers'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {guard} from './secure.mjs'
import {check} from './instance.mjs'

// No key, tenant identifier, PID or business data goes here. SQLite holds a
// kernel advisory lock on an empty file and releases it even on SIGKILL.
export function lock(dir){
  guard(dir,true)
  const file=join(dir,'run.lock')
  if(existsSync(file))guard(file)
  const h=new SQLite(file,{timeout:0})
  try{h.exec('BEGIN EXCLUSIVE');guard(file)}catch{h.close();check(false,'Stop this installation before running maintenance')}
  return ()=>h.close()
}
