import {createServer} from 'node:http'
import {readFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
const mime={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',png:'image/png',webp:'image/webp',svg:'image/svg+xml',json:'application/json',woff2:'font/woff2',txt:'text/plain'}
createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(path==='/test-worker')return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><meta charset=utf-8><title>Worker test</title>')
  if(!/^\/demo\/[a-z0-9_/.@-]*$/i.test(path)||path.includes('..'))return res.writeHead(404).end()
  let file=join(import.meta.dirname,'dist',path.slice(6))
  try{
    if(statSync(file).isDirectory())file=join(file,'index.html')
    res.writeHead(200,{'Content-Type':(mime[file.split('.').pop()]??'application/octet-stream'),'Cache-Control':'no-store'})
    res.end(readFileSync(file))
  }catch{res.writeHead(404).end()}
}).listen(4618,'127.0.0.1',()=>console.log('Ready'))
