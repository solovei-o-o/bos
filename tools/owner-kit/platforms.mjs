// One launch command for both editions. The archive itself pins the chosen
// model, so copying it to an offline computer keeps the original selection.
export const platforms=['darwin-arm64','linux-x64','linux-arm64']
export const editions=['4b','9b']
export function starterName(host,model){
  if(!platforms.includes(host)||!editions.includes(model))throw Error('Unknown local edition')
  return 'bOS-X-'+(model==='4b'?'':'9B-')+host
}
export const targets=editions.flatMap(model=>platforms.map(host=>({model,host})))
