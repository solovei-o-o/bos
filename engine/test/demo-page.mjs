import {crc32,deflateSync} from 'node:zlib'

export function page(size=35){
  const piece=(type,body)=>{
    const b=Buffer.alloc(body.length+12)
    b.writeUInt32BE(body.length);b.write(type,4);body.copy(b,8)
    b.writeUInt32BE(crc32(b.subarray(4,-4)),b.length-4)
    return b
  }
  const head=Buffer.alloc(13)
  head.writeUInt32BE(size);head.writeUInt32BE(35,4);head[8]=8;head[9]=2
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),piece('IHDR',head),piece('tEXt',Buffer.from('EXIF TEST SECRET')),
    piece('IDAT',deflateSync(Buffer.alloc(35*(35*3+1)))),piece('IEND',Buffer.alloc(0))]).toString('base64')
}
