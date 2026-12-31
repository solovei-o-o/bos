import {inlineCspHash} from '../../tools/file-digest.mjs'
import {readFileSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {deskRoutes} from '../../app/lib/workspace-entry.mjs'
import {modelAddress} from '../agents/model-address.mjs'
import {copy,help,languages} from './strings.mjs'
import {makePlan} from './commands.mjs'
import {bind} from './page.mjs'
import {collection} from '../package-files.mjs'

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8').replace(/\r\n/g,'\n').trim()
export function guide(version,pin){
  assert.match(version,/^\d+\.\d+\.\d+$/)
  assert.match(pin,/^[a-f0-9]{64}$/)
  const phrases={...copy,...help}
  for(const entry of Object.values(phrases))assert.ok(entry.length===languages.length&&entry.every(s=>typeof s==='string'&&s.trim()))
  const model=JSON.stringify({phrases,languages,records:collection().rows,links:{connectors:deskRoutes.connectors},pin}).replaceAll('<','\\u003c')
  const script="'use strict';("+bind.toString()+')('+model+','+modelAddress.toString()+','+makePlan.toString()+')'
  const style=read('page.css')
  assert.doesNotMatch(script,/<\/script/i)
  const csp=["default-src 'none'",'script-src '+inlineCspHash(script),'style-src '+inlineCspHash(style),"form-action 'none'","base-uri 'none'"].join('; ')
  const tokens={DIAGRAM:read('diagram.svg'),STYLE:style,SCRIPT:script,PIN:pin,CSP:csp,VERSION:version}
  const page=read('page.html').replace(/@([A-Z]+)@/g,(_,name)=>{assert.ok(tokens[name]);return tokens[name]})
  for(const [,key] of page.matchAll(/data-t="([^"]+)"/g))assert.ok(Object.hasOwn(phrases,key),key)
  return page+'\n'
}
