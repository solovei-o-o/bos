import {zlibSync,unzlibSync} from 'fflate'
export const deflateSync=bytes=>Buffer.from(zlibSync(bytes))
export const inflateSync=(bytes,opts)=>{
  if(!opts?.maxOutputLength||opts.maxOutputLength>32*1024*1024)throw Error('Unsupported page')
  const out=unzlibSync(bytes,{out:new Uint8Array(opts.maxOutputLength+1)})
  if(out.length>opts.maxOutputLength)throw Error('Page too large')
  return Buffer.from(out)
}
export const crc32=bytes=>{
  let v=-1
  for(let b of bytes){
    v^=b
    for(let i=0;i<8;i++)v=v&1?0xedb88320^(v>>>1):v>>>1
  }
  return (v^-1)>>>0
}
