// The same data-only manifests ship in the signed server and the public ZIP.
import {createRequire} from 'node:module'
import {workspaceVersion} from '../../app/lib/workspace-version.mjs'
import {collection} from '../../engine/package-files.mjs'
const {zipSync}=createRequire(new URL('../../app/package.json',import.meta.url))('fflate')
export const collectionName='bOS-'+workspaceVersion+'-packages.zip'
export function makeCollection(){
  return zipSync(collection().files,{level:6,mtime:new Date(2020,0,1)})
}
