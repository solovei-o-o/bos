// Shared by the signed operator guide, the web form, CLI adapters and server.
// Keep this pure. The guide embeds the exact function in a network-free file.
export function modelAddress(model,port,hostPort){
  const allowedModel=typeof model==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:/+-]{0,117}$/.test(model)&&!(/\.\.|\/\/|\/$/.test(model))
  const allowedPort=typeof port==='string'&&/^[1-9]\d{3,4}$/.test(port)&&Number(port)>=1024&&Number(port)<=65535&&port!==String(hostPort)
  return {allowedModel,allowedPort}
}
