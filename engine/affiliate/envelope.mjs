import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'
import {Buffer} from 'node:buffer'
export function encrypt(secret,aad,plain){
  const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',Buffer.from(secret,'hex'),iv)
  c.setAAD(Buffer.from(aad))
  return Buffer.concat([iv,c.update(plain,'utf8'),c.final(),c.getAuthTag()]).toString('base64')
}
export function decrypt(secret,aad,box){
  const buf=Buffer.from(box,'base64'),d=createDecipheriv('aes-256-gcm',Buffer.from(secret,'hex'),buf.subarray(0,12))
  d.setAAD(Buffer.from(aad))
  d.setAuthTag(buf.subarray(-16))
  return Buffer.concat([d.update(buf.subarray(12,-16)),d.final()]).toString()
}
