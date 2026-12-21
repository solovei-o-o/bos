// Stop accepting connections first. HTTPS can have accepted a browser's
// speculative TCP connection before it knows about any HTTP requests.
export function serveRequests(server,handler){
  const sockets=new Set(),requests=new Set()
  let closing=false,stopped
  server.on('connection',socket=>{
    if(closing){socket.destroy();return}
    sockets.add(socket)
    socket.once('close',()=>sockets.delete(socket))
  })
  server.on('request',(req,res)=>{
    if(closing){res.destroy();return}
    const done=handler(req,res)
    requests.add(done)
    done.then(()=>requests.delete(done),()=>{requests.delete(done);res.destroy()})
  })
  // A handler may still be committing or rolling back after its socket
  // closed. The caller retains ownership of the DB until stop resolves.
  const drain=()=>Promise.allSettled(requests)
  async function close(end){
    closing=true
    const closed=new Promise(ok=>server.close(ok))
    try{await end?.()}
    finally{
      server.closeAllConnections()
      for(const socket of sockets)if(!socket.destroyed)socket.destroy()
      await closed
      await drain()
    }
  }
  return {server,drain,stop:end=>stopped??=close(end)}
}
