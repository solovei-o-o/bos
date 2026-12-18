import {fail} from './access.ts';

// Workers supports "manual" and "follow". Never forward an access token
// across a redirect. Bound the decoded response even for chunked gzip bodies.
export const providerOptions={redirect:'manual',cache:'no-store'} as const;
export async function providerText(response:Response,limit=1_000_000):Promise<string>{
  const large=()=>fail(413,'provider_size','Завелика відповідь. Відкрийте запис у сервісі.');
  const invalid=()=>fail(502,'provider_response','Сервіс надіслав неповну відповідь. Спробуйте ще раз.');
  if(!response.ok||!response.body)throw invalid();
  const reader=response.body.getReader();
  if(Number(response.headers.get('content-length'))>limit){
    await reader.cancel();
    throw large();
  }
  const parts:Uint8Array[]=[];
  let size=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>limit){await reader.cancel();throw large();}
    parts.push(value);
  }
  return Buffer.concat(parts,size).toString('utf8');
}
export async function providerJson(response:Response,limit=1_000_000):Promise<unknown>{
  const text=await providerText(response,limit);
  try{return JSON.parse(text);}
  catch{throw fail(502,'provider_response','Сервіс надіслав неповну відповідь. Спробуйте ще раз.');}
}
