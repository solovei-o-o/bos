import {join,basename,extname} from 'node:path'

export function officeChunks(source){
  // A transient failure of a *child* module can poison its importer
  // for the lifetime of a WebKit tab. Ship the optional WebGL engine as
  // one retryable entry. Shared UI, permissions and data stay in the desk.
  const space=join(source,'components/team/space/').replaceAll('\\','/')
  // Keep the compact entry and customer symbols out of the larger desktop
  // icon sheet. A new icon still resolves normally through its own import.
  const entrance=new Set((
    'check circle-check circle-alert loader-circle info clock-3 shield-alert shield-check key-round fingerprint-pattern lock-keyhole '+
    'eye eye-off x settings chevron-left chevron-down arrow-right arrow-up-right languages box monitor sun moon clipboard-list '+
    'file-pen-line phone briefcase-business copy sparkles messages-square message-square-text calendar-days '+
    'star zap crown sailboat plane compass wind fish feather gem flame music-2'
  ).split(' '))
  let stageParts
  return {
    debugName:'standalone-scene',includeDependenciesRecursively:false,
    test:id=>id.startsWith(space)||id.includes('/node_modules/three/')||id.includes('/node_modules/lucide-react/dist/esm/icons/'),
    name(id,ctx){
      if(id.includes('/lucide-react/'))return entrance.has(basename(id,extname(id)))?'common-symbols':'office-symbols'
      if(!stageParts){
        const walk=(path,skip=new Set())=>{
          const seen=new Set(),pending=[space+path]
          while(pending.length){
            const key=pending.pop()
            if(!key||seen.has(key)||skip.has(key))continue
            seen.add(key)
            for(const item of ctx.getModuleInfo(key)?.importedIds??[])pending.push(item)
          }
          return seen
        }
        stageParts=walk('mount-campus.ts',walk('CloudSpace.tsx'))
      }
      return stageParts.has(id)?'stage':null
    }
  }
}
