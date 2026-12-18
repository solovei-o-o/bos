import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';

export function sealValue(key:string,context:Buffer,data:unknown){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv);
  cipher.setAAD(context);
  const bytes=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);
  return [iv,cipher.getAuthTag(),bytes].map(b=>b.toString('base64url')).join('.');
}
export function unsealValue(key:string,context:Buffer,sealed:string):unknown{
  const parts=sealed.split('.').map(value=>Buffer.from(value,'base64url'));
  if(parts.length!==3||parts[0].length!==12||parts[1].length!==16)throw new Error('Invalid stored grant.');
  const [iv,tag,blob]=parts;
  const cipher=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv);
  cipher.setAAD(context);cipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([cipher.update(blob),cipher.final()]).toString('utf8'));
}
