// Match the reserved script to the workers.dev namespace returned by the
// selected account. No pasted path, query, credentials or other host is valid.
export function workerOrigin(name,namespace){
  const valid=s=>typeof s==='string'&&/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(s)
  if(!valid(name)||!valid(namespace))throw Error('Use two DNS labels for a Worker address')
  return 'https://'+[name,namespace,'workers.dev'].join('.')
}
