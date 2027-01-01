import {readFileSync,writeFileSync} from 'node:fs'
import {isAbsolute} from 'node:path'

// The distributed MCP entry is a single file, even for an isolated agent.
export function standalone(){
  const source=readFileSync(new URL('../macOS/frontier-mcp.mjs',import.meta.url),'utf8')
  const rule=readFileSync(new URL('./runtime/x/address.mjs',import.meta.url),'utf8').trimEnd()
  const anchor="import {publicIPv4} from '../engine/runtime/x/address.mjs'\nexport {publicIPv4}"
  if(!rule.startsWith('export function publicIPv4(')||source.split(anchor).length!==2)throw Error('Connector layout changed')
  return Buffer.from(source.replace(anchor,()=>rule))
}
if(import.meta.main){
  if(!isAbsolute(process.argv[2]||''))throw Error('Supply the absolute connector output path')
  writeFileSync(process.argv[2],standalone(),{flag:'wx',mode:0o700})
}
